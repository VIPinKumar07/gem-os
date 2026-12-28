import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import { YoutubeTranscript } from 'youtube-transcript';

const parser = new Parser({
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DailyEditionBot/1.0)' }
});
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const NOISE_REGEX = /\b(top \d+|stocks to buy|you won't believe|horoscope|sponsored|webinar|giveaway|watch live)\b/i;

function extractYouTubeId(url) {
  const match = url.match(/(?:v=|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

async function refreshMarketTicker() {
  const quotes = [
    { symbol: 'SENSEX', yahoo: '^BSESN', label: 'SENSEX', sort: 1, prefix: '' },
    { symbol: 'NIFTY', yahoo: '^NSEI', label: 'NIFTY 50', sort: 2, prefix: '' },
    { symbol: 'USDINR', yahoo: 'INR=X', label: 'INR / USD', sort: 3, prefix: '₹' },
    { symbol: 'EURINR', yahoo: 'EURINR=X', label: 'INR / EUR', sort: 4, prefix: '₹' },
    { symbol: 'GBPINR', yahoo: 'GBPINR=X', label: 'INR / GBP', sort: 5, prefix: '₹' },
    { symbol: 'GOLD', yahoo: 'GC=F', label: 'GOLD (USD)', sort: 6, prefix: '$' },
    { symbol: 'SILVER', yahoo: 'SI=F', label: 'SILVER (USD)', sort: 7, prefix: '$' },
  ];

  for (const q of quotes) {
    try {
      const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(q.yahoo)}?interval=1d&range=2d`, {
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      if (!res.ok) continue;
      const json = await res.json();
      const meta = json?.chart?.result?.[0]?.meta;
      if (!meta?.regularMarketPrice) continue;

      const price = meta.regularMarketPrice;
      const prev = meta.chartPreviousClose || price;
      const pct = prev ? ((price - prev) / prev) * 100 : 0;

      await supabase.from('market_ticker').upsert({
        symbol: q.symbol,
        label: q.label,
        value: `${q.prefix}${price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
        change: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
        is_up: pct >= 0,
        sort_order: q.sort,
        updated_at: new Date().toISOString()
      });
    } catch {
      // Keep previous cached ticker value on transient failure
    }
  }
}

async function fetchNewItems() {
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  const collected = [];

  const { data: sources } = await supabase
    .from('sources')
    .select('*')
    .eq('active', true)
    .in('source_type', ['rss', 'youtube']);

  for (const src of sources || []) {
    if (!src.feed_url) continue;
    try {
      const feed = await parser.parseURL(src.feed_url);
      for (const item of feed.items.slice(0, 10)) {
        const pubTime = item.pubDate ? new Date(item.pubDate).getTime() : Date.now();
        const title = item.title?.trim() || '';
        if (pubTime < cutoff || !item.link || NOISE_REGEX.test(title)) continue;

        let snippet = (item.contentSnippet || '').replace(/\s+/g, ' ').slice(0, 500);
        if (src.source_type === 'youtube') {
          const vidId = extractYouTubeId(item.link);
          if (vidId) {
            try {
              const transcript = await YoutubeTranscript.fetchTranscript(vidId);
              snippet = transcript.map(t => t.text).join(' ').slice(0, 2000);
            } catch {}
          }
        }

        collected.push({
          source_id: src.id,
          source_name: src.name,
          trust_tier: src.trust_tier,
          domain_hint: src.domain,
          title,
          url: item.link.trim(),
          snippet,
          published_at: new Date(pubTime).toISOString(),
          is_existing_row: false
        });
      }
    } catch (err) {
      console.error(`Feed failed (${src.name}):`, err.message);
    }
  }

  const urls = collected.map(a => a.url);
  const { data: existing } = urls.length
    ? await supabase.from('articles').select('url').in('url', urls)
    : { data: [] };
  const seen = new Set((existing || []).map(e => e.url));
  const freshWebItems = collected.filter(a => !seen.has(a.url));

  const { data: newsletters } = await supabase
    .from('articles')
    .select('*')
    .eq('processed', false)
    .limit(15);

  const formattedNewsletters = (newsletters || []).map(n => ({
    id: n.id,
    source_id: n.source_id,
    source_name: n.source_name,
    trust_tier: 2,
    domain_hint: 'General',
    title: n.title,
    url: n.url,
    snippet: (n.raw_content || '').slice(0, 2000),
    published_at: n.published_at,
    is_existing_row: true
  }));

  return [...formattedNewsletters, ...freshWebItems].slice(0, 55);
}

async function runPipeline() {
  await refreshMarketTicker();

  const items = await fetchNewItems();
  if (items.length === 0) {
    console.log('No new items to process.');
    return;
  }

  const { data: activeStorylines } = await supabase
    .from('storylines')
    .select('id, title, domain, summary')
    .order('last_updated_at', { ascending: false })
    .limit(30);

  const prompt = `
You are an elite intelligence editor. Group incoming items into high-signal "Living Storylines" and generate 1 Daily 3-Minute Concept.
RULES:
1. Trust Tiers: Tier 1 (Primary/Institutional) overrides Tier 2/3 if facts conflict.
2. Aim for rich coverage across Finance, Macro, Tech, Startups, Security, and Business (target 6+ distinct storylines per active domain when material warrants it).
3. Assign each cluster an internal "impact_rank" integer (1-100) based on urgency, systemic scale, and market/strategic consequence so the most important stories sort first.
4. Attach to an EXISTING storyline_id if it advances that story; otherwise set storyline_id to null.
5. Strictly separate VERIFIED DELTA (facts stated by sources) from IMPLICATIONS (second-order analytical impact).
6. Link sources strictly using the numeric "item_id" from INCOMING ITEMS.

Return ONLY valid JSON:
{
  "daily_concept": {
    "domain": "Finance | Macro | Tech | Strategy",
    "title": "Crisp concept title",
    "summary": "2-3 sentences explaining the concept clearly",
    "mental_model": "1-sentence intuitive framing",
    "example": "1-2 sentences tying it to real markets or business"
  },
  "clusters": [
    {
      "storyline_id": "uuid-or-null",
      "impact_rank": 85,
      "title": "Crisp 4-8 word title",
      "domain": "Finance | Macro | Tech | Startups | Security | Business",
      "tags": ["Entity1", "Topic2"],
      "rolling_summary": "2-sentence big-picture context",
      "verified_delta": "2-3 crisp bullet points of strictly verified facts",
      "implications": "1-2 sentences on second-order impact or what to watch next",
      "signal_type": "Breaking | Data Release | Deep Analysis | Opinion",
      "item_ids": [0, 2]
    }
  ]
}

EXISTING STORYLINES:
${JSON.stringify(activeStorylines || [])}

INCOMING ITEMS:
${JSON.stringify(items.map((item, idx) => ({
  item_id: idx,
  source_name: item.source_name,
  trust_tier: item.trust_tier,
  domain_hint: item.domain_hint,
  title: item.title,
  content: item.snippet
})))}
`;

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: prompt,
    config: { responseMimeType: 'application/json' }
  });

  const parsed = JSON.parse(response.text);
  const clusters = parsed.clusters || [];
  const acceptedUrls = new Set();

  if (parsed.daily_concept?.title) {
    await supabase.from('daily_concepts').upsert(
      {
        concept_date: new Date().toISOString().slice(0, 10),
        ...parsed.daily_concept
      },
      { onConflict: 'concept_date' }
    );
  }

  for (const cluster of clusters) {
    let storylineId = cluster.storyline_id;
    const rank = Number(cluster.impact_rank) || 50;

    if (storylineId) {
      await supabase
        .from('storylines')
        .update({
          summary: cluster.rolling_summary,
          tags: cluster.tags,
          impact_rank: rank,
          last_updated_at: new Date().toISOString()
        })
        .eq('id', storylineId);
    } else {
      const { data: created } = await supabase
        .from('storylines')
        .insert({
          title: cluster.title,
          domain: cluster.domain,
          tags: cluster.tags,
          summary: cluster.rolling_summary,
          impact_rank: rank
        })
        .select('id')
        .single();
      storylineId = created?.id;
    }

    if (!storylineId) continue;

    const { data: updateRow } = await supabase
      .from('storyline_updates')
      .insert({
        storyline_id: storylineId,
        verified_delta: cluster.verified_delta,
        implications: cluster.implications,
        signal_type: cluster.signal_type
      })
      .select('id')
      .single();

    for (const idx of cluster.item_ids || []) {
      const item = items[idx];
      if (!item) continue;
      acceptedUrls.add(item.url);

      if (item.is_existing_row) {
        await supabase
          .from('articles')
          .update({ storyline_id: storylineId, update_id: updateRow?.id, processed: true })
          .eq('id', item.id);
      } else {
        await supabase.from('articles').upsert(
          {
            source_id: item.source_id,
            storyline_id: storylineId,
            update_id: updateRow?.id,
            title: item.title,
            url: item.url,
            source_name: item.source_name,
            processed: true,
            published_at: item.published_at
          },
          { onConflict: 'url' }
        );
      }
    }
  }

  const discardedNewsletterIds = items
    .filter(i => i.is_existing_row && !acceptedUrls.has(i.url))
    .map(i => i.id);
  if (discardedNewsletterIds.length > 0) {
    await supabase.from('articles').update({ processed: true }).in('id', discardedNewsletterIds);
  }

  console.log(`Done. Processed ${clusters.length} storylines from ${items.length} items.`);
}

runPipeline().catch(err => {
  console.error(err);
  process.exit(1);
});
