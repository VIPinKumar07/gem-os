import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import { YoutubeTranscript } from 'youtube-transcript';

const parser = new Parser({
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GEMBot/1.0)' }
});

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Pre-LLM clickbait & low-signal filter
const NOISE_REGEX = /\b(top \d+|stocks to buy|you won't believe|horoscope|sponsored|webinar|giveaway|watch live)\b/i;

function extractYouTubeId(url) {
  const match = url.match(/(?:v=|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

async function fetchNewItems() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const collected = [];

  // 1. Fetch active RSS & YouTube sources from Supabase
  const { data: sources } = await supabase
    .from('sources')
    .select('*')
    .eq('active', true)
    .in('source_type', ['rss', 'youtube']);

  for (const src of sources || []) {
    if (!src.feed_url) continue;
    try {
      const feed = await parser.parseURL(src.feed_url);
      for (const item of feed.items.slice(0, 6)) {
        const pubTime = item.pubDate ? new Date(item.pubDate).getTime() : Date.now();
        const title = item.title?.trim() || '';
        if (pubTime < cutoff || !item.link || NOISE_REGEX.test(title)) continue;

        let snippet = (item.contentSnippet || '').replace(/\s+/g, ' ').slice(0, 600);

        // If YouTube, attempt free transcript extraction
        if (src.source_type === 'youtube') {
          const vidId = extractYouTubeId(item.link);
          if (vidId) {
            try {
              const transcript = await YoutubeTranscript.fetchTranscript(vidId);
              snippet = transcript.map(t => t.text).join(' ').slice(0, 2500);
            } catch {
              // Fallback to title/description if captions are disabled
            }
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

  // Deduplicate RSS/YouTube items against already stored URLs
  const urls = collected.map(a => a.url);
  const { data: existing } = urls.length
    ? await supabase.from('articles').select('url').in('url', urls)
    : { data: [] };
  const seen = new Set((existing || []).map(e => e.url));
  const freshWebItems = collected.filter(a => !seen.has(a.url));

  // 2. Pull unprocessed Gmail newsletters already synced by Step 2
  const { data: newsletters } = await supabase
    .from('articles')
    .select('*')
    .eq('processed', false)
    .limit(10);

  const formattedNewsletters = (newsletters || []).map(n => ({
    id: n.id,
    source_id: n.source_id,
    source_name: n.source_name,
    trust_tier: 2,
    domain_hint: 'General',
    title: n.title,
    url: n.url,
    snippet: (n.raw_content || '').slice(0, 2500),
    published_at: n.published_at,
    is_existing_row: true
  }));

  return [...formattedNewsletters, ...freshWebItems].slice(0, 25);
}

async function sendTelegramBrief(clusters) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId || clusters.length === 0) return;

  const lines = clusters.slice(0, 5).map(
    c => `• *${c.title}* (${c.domain})\n${c.verified_delta}`
  );
  const text = `💎 *GEM Briefing — ${clusters.length} Storyline Updates*\n\n${lines.join('\n\n')}`;

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' })
  });
}

async function runPipeline() {
  const items = await fetchNewItems();
  if (items.length === 0) {
    console.log('No new items to process.');
    return;
  }

  const { data: activeStorylines } = await supabase
    .from('storylines')
    .select('id, title, domain, summary')
    .order('last_updated_at', { ascending: false })
    .limit(25);

  const prompt = `
You are an elite intelligence editor for GEM. Group incoming items into "Living Storylines."
RULES:
1. Trust Tiers: Tier 1 (Primary/Institutional) overrides Tier 2/3 if facts conflict. Do not create a "Breaking" storyline from a single Tier 3 source alone.
2. Attach to an EXISTING storyline_id if it advances that story; otherwise set storyline_id to null.
3. Discard fluff, PR, or redundant noise by omitting their URLs.
4. Strictly separate VERIFIED DELTA (facts stated by sources) from IMPLICATIONS (second-order analytical impact).

Return ONLY valid JSON:
{
  "clusters": [
    {
      "storyline_id": "uuid-or-null",
      "title": "Crisp 4-8 word title",
      "domain": "Finance | Macro | Tech | Startups | Security | Business",
      "tags": ["Entity1", "Topic2"],
      "rolling_summary": "2-sentence big-picture context",
      "verified_delta": "2-3 crisp bullet points of strictly verified facts",
      "implications": "1-2 sentences on second-order impact or what to watch next",
      "signal_type": "Breaking | Data Release | Deep Analysis | Opinion",
      "article_urls": ["exact_url_1"]
    }
  ]
}

EXISTING STORYLINES:
${JSON.stringify(activeStorylines || [])}

INCOMING ITEMS:
${JSON.stringify(items.map(({ snippet, ...rest }) => ({ ...rest, content: snippet })))}
`;

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: prompt,
    config: { responseMimeType: 'application/json' }
  });


  const { clusters = [] } = JSON.parse(response.text);
  const itemMap = new Map(items.map(a => [a.url, a]));
  const acceptedUrls = new Set();

  for (const cluster of clusters) {
    let storylineId = cluster.storyline_id;

    if (storylineId) {
      await supabase
        .from('storylines')
        .update({
          summary: cluster.rolling_summary,
          tags: cluster.tags,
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
          summary: cluster.rolling_summary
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

    for (const url of cluster.article_urls || []) {
      const item = itemMap.get(url);
      if (!item) continue;
      acceptedUrls.add(url);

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

  // Mark any remaining unprocessed newsletters as processed so they don't loop
  const discardedNewsletterIds = items
    .filter(i => i.is_existing_row && !acceptedUrls.has(i.url))
    .map(i => i.id);
  if (discardedNewsletterIds.length > 0) {
    await supabase.from('articles').update({ processed: true }).in('id', discardedNewsletterIds);
  }

  await sendTelegramBrief(clusters);
  console.log(`Done. Processed ${clusters.length} Living Storylines from ${items.length} items.`);
}

runPipeline().catch(err => {
  console.error(err);
  process.exit(1);
});
