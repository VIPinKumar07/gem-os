import React, { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Sparkles, Radio, Target, BookOpen, Bookmark, ShieldCheck,
  ExternalLink, LogOut, Plus, Check, X, Search, ChevronDown,
  ChevronUp, Trash2, AlertTriangle, Info, CheckCircle2, Clock
} from 'lucide-react';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

const DOMAINS = ['All', 'Finance', 'Macro', 'Tech', 'Startups', 'Security', 'Business'];

const FALLBACK_TICKER = [
  { symbol: 'SENSEX', label: 'SENSEX', value: '81,420.50', change: '+0.64%', is_up: true },
  { symbol: 'NIFTY', label: 'NIFTY 50', value: '24,685.15', change: '+0.58%', is_up: true },
  { symbol: 'USDINR', label: 'INR / USD', value: '84.82', change: '+0.12%', is_up: false },
  { symbol: 'EURINR', label: 'INR / EUR', value: '89.14', change: '-0.18%', is_up: true },
  { symbol: 'GBPINR', label: 'INR / GBP', value: '107.45', change: '+0.09%', is_up: false },
  { symbol: 'GOLD', label: 'GOLD 24K', value: '₹78,650', change: '+0.42%', is_up: true },
  { symbol: 'SILVER', label: 'SILVER', value: '₹92,400', change: '-0.31%', is_up: false },
  { symbol: 'REPO', label: 'RBI REPO', value: '6.50%', change: 'HOLD', is_up: true },
  { symbol: 'CPI', label: 'INDIA CPI', value: '5.48%', change: '-0.22%', is_up: true },
];

const FALLBACK_CONCEPT = {
  domain: 'Macro & Credit',
  title: 'Duration Risk & Convexity in Rate Cycles',
  summary:
    'When central banks hold or pivot rates, bond and credit portfolios do not move linearly. Duration measures first-order price sensitivity to rate shifts, while convexity captures the curvature—rewarding portfolios that gain more when yields fall than they lose when yields rise.',
  mental_model: 'Think of duration as speed and convexity as acceleration across yield curve regimes.',
  example: 'In long-dated sovereign bonds or structured RMBS tranches, prepayment optionality creates negative convexity when rates drop rapidly.',
};

function getDayKey(dateInput) {
  const d = new Date(dateInput);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getLastThreeDays() {
  const days = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = getDayKey(d);
    const shortDate = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const label = i === 0 ? 'Today' : i === 1 ? 'Yesterday' : shortDate;
    days.push({ key, label, shortDate });
  }
  return days;
}

function daysSince(dateStr) {
  if (!dateStr) return 0;
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24));
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('edition');

  // Auth form
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState('');

  // Live Data
  const [ticker, setTicker] = useState(FALLBACK_TICKER);
  const [storylines, setStorylines] = useState([]);
  const [sources, setSources] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [bookmarks, setBookmarks] = useState([]);
  const [concept, setConcept] = useState(FALLBACK_CONCEPT);
  const [members, setMembers] = useState([]);

  // Filters & UI
  const lastThreeDays = useMemo(() => getLastThreeDays(), []);
  const [dayFilter, setDayFilter] = useState('all_3'); // 'all_3' or specific day key
  const [domainFilter, setDomainFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [openFootnotes, setOpenFootnotes] = useState({});
  const [tierFilter, setTierFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [retainedConcept, setRetainedConcept] = useState(() => localStorage.getItem('daily_edition_retained_date') === getDayKey(new Date()));
  const [revealedFlashbacks, setRevealedFlashbacks] = useState({});

  // Forms
  const [newTrack, setNewTrack] = useState({ title: '', category: 'Professional', next_action: '' });
  const [newSource, setNewSource] = useState({ name: '', url: '', feed_url: '', source_type: 'rss', domain: 'Finance', trust_tier: 2 });
  const [inviteEmail, setInviteEmail] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) loadProfile(session.user.id);
      else setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      setSession(session);
      if (session) loadProfile(session.user.id);
      else {
        setProfile(null);
        setLoading(false);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function loadProfile(userId) {
    setLoading(true);
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    setProfile(data);
    if (data?.status === 'approved') await loadAppData(data, userId);
    setLoading(false);
  }

  async function loadAppData(prof, userId) {
    const uid = userId || session?.user?.id;
    const [
      { data: sl },
      { data: src },
      { data: trk },
      { data: bmk },
      { data: tkr },
      { data: cpt },
    ] = await Promise.all([
      supabase
        .from('storylines')
        .select('*, storyline_updates(*), articles(id, title, url, source_name, published_at)')
        .order('impact_rank', { ascending: false, nullsFirst: false })
        .order('last_updated_at', { ascending: false })
        .limit(120),
      supabase.from('sources').select('*').order('trust_tier', { ascending: true }),
      supabase.from('user_tracks').select('*').eq('user_id', uid).order('last_touched_at', { ascending: false }),
      supabase.from('user_bookmarks').select('storyline_id').eq('user_id', uid),
      supabase.from('market_ticker').select('*').order('sort_order', { ascending: true }),
      supabase.from('daily_concepts').select('*').order('concept_date', { ascending: false }).limit(1),
    ]);

    setStorylines(sl || []);
    setSources(src || []);
    setTracks(trk || []);
    setBookmarks((bmk || []).map(b => b.storyline_id));
    if (tkr && tkr.length > 0) setTicker(tkr);
    if (cpt && cpt.length > 0) setConcept(cpt[0]);

    if (prof?.role === 'master') {
      const { data: mem } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
      setMembers(mem || []);
    }
  }

  async function handleEmailAuth(e) {
    e.preventDefault();
    setAuthMsg('');
    const { error } = authMode === 'login'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    if (error) setAuthMsg(error.message);
    else if (authMode === 'signup') setAuthMsg('Account created. Sign in or wait for Master approval.');
  }

  async function handleGoogleLogin() {
    await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
  }

  async function toggleBookmark(storylineId) {
    const uid = session.user.id;
    const isSaved = bookmarks.includes(storylineId);
    if (isSaved) {
      setBookmarks(prev => prev.filter(id => id !== storylineId));
      await supabase.from('user_bookmarks').delete().eq('user_id', uid).eq('storyline_id', storylineId);
    } else {
      setBookmarks(prev => [...prev, storylineId]);
      await supabase.from('user_bookmarks').insert({ user_id: uid, storyline_id: storylineId });
    }
  }

  async function addTrack(e) {
    e.preventDefault();
    if (!newTrack.title.trim()) return;
    await supabase.from('user_tracks').insert({ ...newTrack, user_id: session.user.id, progress: 0 });
    setNewTrack({ title: '', category: 'Professional', next_action: '' });
    loadAppData(profile);
  }

  async function bumpTrack(t, delta) {
    const progress = Math.max(0, Math.min(100, (t.progress || 0) + delta));
    await supabase.from('user_tracks').update({ progress, last_touched_at: new Date().toISOString() }).eq('id', t.id);
    loadAppData(profile);
  }

  async function deleteTrack(id) {
    await supabase.from('user_tracks').delete().eq('id', id);
    loadAppData(profile);
  }

  async function addSource(e) {
    e.preventDefault();
    if (!newSource.name || !newSource.url) return;
    await supabase.from('sources').insert(newSource);
    setNewSource({ name: '', url: '', feed_url: '', source_type: 'rss', domain: 'Finance', trust_tier: 2 });
    loadAppData(profile);
  }

  async function updateMemberStatus(member, status) {
    await supabase.from('profiles').update({ status }).eq('id', member.id);
    await supabase.from('allowed_users').upsert({ email: member.email, role: member.role || 'member', status });
    loadAppData(profile);
  }

  async function preApproveEmail(e) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    await supabase.from('allowed_users').upsert({ email: inviteEmail.trim().toLowerCase(), role: 'member', status: 'approved' });
    setInviteEmail('');
    alert('Email pre-approved. They can now sign up and enter immediately.');
  }

  // Filtered & silently impact-sorted stories
  const visibleStories = useMemo(() => {
    const validDayKeys = new Set(lastThreeDays.map(d => d.key));
    return storylines
      .filter(s => {
        const sDay = getDayKey(s.last_updated_at);
        const matchDay = dayFilter === 'all_3' ? true : sDay === dayFilter;
        const matchDomain = domainFilter === 'All' || s.domain === domainFilter;
        const q = search.trim().toLowerCase();
        const matchSearch =
          !q ||
          (s.title || '').toLowerCase().includes(q) ||
          (s.summary || '').toLowerCase().includes(q);
        return matchDay && matchDomain && matchSearch;
      })
      .sort((a, b) => (b.impact_rank || 50) - (a.impact_rank || 50) || new Date(b.last_updated_at) - new Date(a.last_updated_at));
  }, [storylines, dayFilter, domainFilter, search, lastThreeDays]);

  const savedStories = useMemo(
    () => storylines.filter(s => bookmarks.includes(s.id)),
    [storylines, bookmarks]
  );

  const avgProgress = useMemo(() => {
    if (!tracks.length) return 0;
    return Math.round(tracks.reduce((acc, t) => acc + (t.progress || 0), 0) / tracks.length);
  }, [tracks]);

  const flashcards = useMemo(() => {
    return storylines.slice(0, 3).map(s => {
      const latest = (s.storyline_updates || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
      return {
        id: s.id,
        domain: s.domain,
        question: `What is the key second-order implication of "${s.title}"?`,
        answer: latest?.implications || s.summary,
      };
    });
  }, [storylines]);

  const filteredSources = useMemo(() => {
    return sources.filter(s => {
      const matchTier = tierFilter === 'all' || String(s.trust_tier) === tierFilter;
      const matchType = typeFilter === 'all' || s.source_type === typeFilter;
      return matchTier && matchType;
    });
  }, [sources, tierFilter, typeFilter]);

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).toUpperCase();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#111B27] flex items-center justify-center text-[#F6F3EC]/70 font-mono text-xs tracking-widest uppercase">
        Loading The Daily Edition...
      </div>
    );
  }

  // 1. LOGIN SCREEN (Broadsheet Aesthetic)
  if (!session) {
    return (
      <div className="min-h-screen bg-[#111B27] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-[#F6F3EC] text-[#111B27] border border-[#111B27]/15 rounded-2xl p-7 shadow-2xl space-y-5">
          <div className="border-b-2 border-[#111B27] pb-4">
            <p className="font-mono text-[10px] tracking-[0.2em] text-[#C85A32] uppercase">{todayFormatted}</p>
            <h1 className="font-serif text-3xl font-bold tracking-tight mt-1">The Daily Edition</h1>
            <p className="text-xs text-[#111B27]/65 mt-1">Intelligence · Retention · Execution</p>
          </div>

          <button
            onClick={handleGoogleLogin}
            className="w-full py-2.5 px-4 bg-[#111B27] text-[#F6F3EC] font-medium text-sm rounded-lg hover:bg-[#1c2b3d] transition"
          >
            Continue with Google
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#111B27]/15" />
            <span className="mx-3 font-mono text-[10px] uppercase tracking-wider text-[#111B27]/50">or email</span>
            <div className="flex-grow border-t border-[#111B27]/15" />
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-3">
            <input
              type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)}
              className="w-full bg-white border border-[#111B27]/20 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#C85A32]"
            />
            <input
              type="password" required placeholder="Password" value={password} onChange={e => setPassword(e.target.value)}
              className="w-full bg-white border border-[#111B27]/20 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#C85A32]"
            />
            {authMsg && <p className="text-xs text-[#C85A32] font-medium">{authMsg}</p>}
            <button type="submit" className="w-full py-2.5 bg-[#C85A32] text-white rounded-lg text-sm font-semibold hover:bg-[#b24d28] transition">
              {authMode === 'login' ? 'Sign In' : 'Request Access (Sign Up)'}
            </button>
          </form>

          <button
            onClick={() => { setAuthMode(authMode === 'login' ? 'signup' : 'login'); setAuthMsg(''); }}
            className="w-full text-xs text-[#111B27]/65 hover:text-[#111B27]"
          >
            {authMode === 'login' ? 'Need access? Create an account' : 'Already approved? Sign in'}
          </button>
        </div>
      </div>
    );
  }

  // 2. MASTER APPROVAL GATE
  if (profile?.status !== 'approved') {
    return (
      <div className="min-h-screen bg-[#111B27] flex items-center justify-center p-4">
        <div className="max-w-sm w-full bg-[#F6F3EC] text-[#111B27] rounded-2xl p-6 text-center space-y-4 shadow-xl">
          <ShieldCheck className="w-8 h-8 text-[#C85A32] mx-auto" />
          <h2 className="font-serif text-xl font-bold">Pending Master Approval</h2>
          <p className="text-xs text-[#111B27]/70 leading-relaxed">
            Signed in as <span className="font-mono font-semibold text-[#111B27]">{session.user.email}</span>. Access requires Master approval before entering The Daily Edition.
          </p>
          <button onClick={() => supabase.auth.signOut()} className="text-xs font-medium text-[#C85A32] hover:underline">
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const leadStory = visibleStories[0] || null;
  const gridStories = visibleStories.slice(1);

  const renderStoryCard = (s, isLead = false) => {
    const latest = (s.storyline_updates || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
    const refs = s.articles || [];
    const isOpen = !!openFootnotes[s.id];
    const isSaved = bookmarks.includes(s.id);

    return (
      <article
        key={s.id}
        className={`bg-[#FCFBF8] border border-[#111B27]/12 rounded-2xl p-5 sm:p-6 flex flex-col justify-between transition hover:border-[#111B27]/30 ${
          isLead ? 'shadow-sm border-t-4 border-t-[#111B27]' : ''
        }`}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
              <span className="px-2 py-0.5 rounded bg-[#111B27] text-[#F6F3EC] font-semibold">{s.domain}</span>
              {latest?.signal_type && (
                <span className="px-2 py-0.5 rounded bg-[#FFC6AE]/50 text-[#111B27] font-medium">{latest.signal_type}</span>
              )}
              <span className="text-[#111B27]/50">
                {new Date(s.last_updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </span>
            </div>
            <button
              onClick={() => toggleBookmark(s.id)}
              title={isSaved ? 'Remove bookmark' : 'Save for later'}
              className={`p-1.5 rounded-lg transition ${
                isSaved ? 'bg-[#C85A32]/15 text-[#C85A32]' : 'text-[#111B27]/40 hover:text-[#111B27] hover:bg-[#111B27]/5'
              }`}
            >
              <Bookmark className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
            </button>
          </div>

          <h3 className={`font-serif font-bold text-[#111B27] leading-snug ${isLead ? 'text-2xl sm:text-3xl' : 'text-lg'}`}>
            {s.title}
          </h3>

          <p className={`text-[#111B27]/75 leading-relaxed ${isLead ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'}`}>
            {s.summary}
          </p>

          {latest && (
            <div className={`grid gap-3 pt-1 ${isLead ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
              <div className="bg-[#F6F3EC] border border-[#111B27]/10 rounded-xl p-3.5">
                <div className="font-mono text-[10px] uppercase tracking-widest text-[#15654B] font-semibold mb-1.5">
                  Verified Delta
                </div>
                <p className="text-xs text-[#111B27]/90 whitespace-pre-line leading-relaxed">{latest.verified_delta}</p>
              </div>
              <div className="bg-[#FFF8F4] border border-[#C85A32]/20 rounded-xl p-3.5">
                <div className="font-mono text-[10px] uppercase tracking-widest text-[#C85A32] font-semibold mb-1.5">
                  Implications
                </div>
                <p className="text-xs text-[#111B27]/85 leading-relaxed">{latest.implications}</p>
              </div>
            </div>
          )}
        </div>

        {/* Key Sources Footnote */}
        <div className="mt-4 pt-3 border-t border-[#111B27]/10">
          <button
            onClick={() => setOpenFootnotes(prev => ({ ...prev, [s.id]: !prev[s.id] }))}
            className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#111B27]/70 hover:text-[#C85A32] transition"
          >
            Key sources ({refs.length})
            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {isOpen && (
            <ul className="mt-2.5 space-y-1.5">
              {refs.length === 0 ? (
                <li className="text-xs text-[#111B27]/50 italic">Synthesized from monitored feeds.</li>
              ) : (
                refs.map(a => (
                  <li key={a.id} className="text-xs flex items-center justify-between gap-2 text-[#111B27]/75">
                    <a href={a.url} target="_blank" rel="noreferrer" className="hover:text-[#C85A32] inline-flex items-center gap-1.5 truncate">
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{a.title}</span>
                    </a>
                    <span className="font-mono text-[10px] text-[#111B27]/45 shrink-0">{a.source_name}</span>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-screen bg-[#F6F3EC] text-[#111B27] pb-28">
      {/* 1. TOP MACRO BULLETIN BOARD */}
      <div className="bg-[#0B121B] text-[#F6F3EC] border-b border-white/10 overflow-hidden py-2">
        <div className="animate-marquee flex items-center gap-8 font-mono text-[11px] tracking-wide">
          {[...ticker, ...ticker].map((item, idx) => (
            <div key={`${item.symbol}-${idx}`} className="flex items-center gap-2 shrink-0">
              <span className="text-white/50">{item.label}</span>
              <span className="font-semibold text-white">{item.value}</span>
              {item.change && (
                <span className={item.is_up ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'}>
                  {item.change}
                </span>
              )}
              <span className="text-white/15 ml-4">•</span>
            </div>
          ))}
        </div>
      </div>

      {/* 2. DARK INK NAVY MASTHEAD */}
      <header className="bg-[#111B27] text-[#F6F3EC] px-4 sm:px-6 pt-7 pb-8 border-b-4 border-double border-[#F6F3EC]/25">
        <div className="max-w-5xl mx-auto flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] sm:text-xs tracking-[0.22em] text-[#E07A5F] uppercase font-medium">
              {todayFormatted}
            </p>
            <h1 className="font-serif text-3xl sm:text-5xl font-bold tracking-tight mt-1.5 text-[#F6F3EC]">
              The Daily Edition
            </h1>
            <p className="text-xs sm:text-sm text-[#F6F3EC]/60 mt-1.5 font-sans">
              Intelligence · Retention · Execution
            </p>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs text-[#F6F3EC]/70">
            <span>
              {profile.full_name}
              {profile.role === 'master' && <span className="text-[#BCEAD5] ml-1.5">(Master)</span>}
            </span>
            <button
              onClick={() => supabase.auth.signOut()}
              title="Sign out"
              className="p-2 rounded-lg bg-white/5 hover:bg-white/15 text-[#F6F3EC] transition"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* TAB 1: EDITION */}
        {tab === 'edition' && (
          <>
            {/* Compact Bento Pulse Strip */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div
                onClick={() => setTab('tracks')}
                className="cursor-pointer bg-[#FFC6AE] text-[#111B27] rounded-2xl p-5 flex items-center justify-between gap-4 hover:brightness-[0.98] transition"
              >
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-[#111B27]/65 font-semibold">
                    Weekly Target · {tracks.length} Active Tracks
                  </p>
                  <p className="font-serif text-xl font-bold mt-1 leading-snug">
                    {tracks.length > 0 ? 'Momentum across your priorities.' : 'Set your first priority track.'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-3xl font-bold">{avgProgress}%</div>
                  <div className="font-mono text-[10px] uppercase text-[#111B27]/60">Avg Progress</div>
                </div>
              </div>

              <div
                onClick={() => setTab('learn')}
                className="cursor-pointer bg-[#BCEAD5] text-[#111B27] rounded-2xl p-5 flex items-center justify-between gap-4 hover:brightness-[0.98] transition"
              >
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-[#111B27]/65 font-semibold">
                    Retention Pulse
                  </p>
                  <p className="font-serif text-xl font-bold mt-1 leading-snug">
                    {flashcards.length} Flashbacks due today
                  </p>
                </div>
                <div className="px-3 py-1.5 rounded-full bg-[#111B27] text-[#F6F3EC] font-mono text-[11px] font-medium shrink-0">
                  Review →
                </div>
              </div>
            </div>

            {/* 3-Day History Switcher + Search */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[#111B27]/15 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setDayFilter('all_3')}
                  className={`px-3 py-1.5 rounded-full font-mono text-xs transition ${
                    dayFilter === 'all_3'
                      ? 'bg-[#111B27] text-[#F6F3EC] font-semibold'
                      : 'bg-white/70 text-[#111B27]/70 border border-[#111B27]/15 hover:bg-white'
                  }`}
                >
                  All Recent
                </button>
                {lastThreeDays.map(d => (
                  <button
                    key={d.key}
                    onClick={() => setDayFilter(d.key)}
                    className={`px-3 py-1.5 rounded-full font-mono text-xs transition ${
                      dayFilter === d.key
                        ? 'bg-[#111B27] text-[#F6F3EC] font-semibold'
                        : 'bg-white/70 text-[#111B27]/70 border border-[#111B27]/15 hover:bg-white'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:flex-initial sm:w-56">
                <Search className="w-3.5 h-3.5 text-[#111B27]/45 absolute left-3 top-2.5" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search edition..."
                  className="w-full bg-white border border-[#111B27]/15 rounded-full pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#111B27]"
                />
              </div>
            </div>

            {/* Domain Pills */}
            <div className="flex flex-wrap gap-1.5">
              {DOMAINS.map(d => (
                <button
                  key={d}
                  onClick={() => setDomainFilter(d)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                    domainFilter === d
                      ? 'bg-[#C85A32] text-white'
                      : 'bg-[#FCFBF8] text-[#111B27]/70 border border-[#111B27]/12 hover:border-[#111B27]/35'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            {/* Broadsheet Feed */}
            {visibleStories.length === 0 ? (
              <div className="bg-[#FCFBF8] border border-[#111B27]/12 rounded-2xl p-12 text-center space-y-2">
                <p className="font-serif text-lg font-semibold">No stories in this view yet.</p>
                <p className="text-xs text-[#111B27]/60">Switch day tabs or run your GitHub Actions ingest workflow to populate fresh stories.</p>
              </div>
            ) : (
              <div className="space-y-5">
                {leadStory && renderStoryCard(leadStory, true)}
                {gridStories.length > 0 && (
                  <div className="grid md:grid-cols-2 gap-5">
                    {gridStories.map(s => renderStoryCard(s, false))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* TAB 2: SOURCES */}
        {tab === 'sources' && (
          <div className="space-y-5">
            {/* What is Signal Explainer */}
            <div className="bg-[#FCFBF8] border-l-4 border-[#111B27] border-y border-r border-[#111B27]/12 rounded-r-2xl p-4 sm:p-5 flex gap-3.5">
              <Info className="w-5 h-5 text-[#C85A32] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="font-serif font-bold text-base">What does “Signal” represent?</h3>
                <p className="text-xs text-[#111B27]/75 leading-relaxed">
                  <strong>Signal</strong> reflects a source’s editorial reliability and fact-to-noise ratio.{' '}
                  <strong>Tier 1 (Primary / Institutional)</strong> overrides lower tiers whenever facts conflict.{' '}
                  <strong>Tier 2 (Specialist)</strong> adds deep domain synthesis, while <strong>Tier 3 (Wire / Broad)</strong> provides fast breadth that is cross-checked before surfacing.
                </p>
              </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
              {['all', '1', '2', '3'].map(t => (
                <button
                  key={t}
                  onClick={() => setTierFilter(t)}
                  className={`px-3 py-1 rounded-full font-mono text-xs transition ${
                    tierFilter === t ? 'bg-[#111B27] text-[#F6F3EC]' : 'bg-white border border-[#111B27]/15 text-[#111B27]/70'
                  }`}
                >
                  {t === 'all' ? 'All Tiers' : `Tier ${t}`}
                </button>
              ))}
              <span className="text-[#111B27]/25 mx-1">|</span>
              {['all', 'rss', 'newsletter', 'youtube'].map(tp => (
                <button
                  key={tp}
                  onClick={() => setTypeFilter(tp)}
                  className={`px-3 py-1 rounded-full font-mono text-xs uppercase transition ${
                    typeFilter === tp ? 'bg-[#C85A32] text-white' : 'bg-white border border-[#111B27]/15 text-[#111B27]/70'
                  }`}
                >
                  {tp}
                </button>
              ))}
            </div>

            {/* Master Add Source Form */}
            {profile.role === 'master' && (
              <form onSubmit={addSource} className="bg-[#FCFBF8] border border-[#111B27]/15 rounded-2xl p-4 grid md:grid-cols-6 gap-2">
                <input placeholder="Source Name" value={newSource.name} onChange={e => setNewSource({ ...newSource, name: e.target.value })} className="bg-white border border-[#111B27]/20 rounded-lg px-2.5 py-1.5 text-xs" />
                <input placeholder="Homepage URL" value={newSource.url} onChange={e => setNewSource({ ...newSource, url: e.target.value })} className="bg-white border border-[#111B27]/20 rounded-lg px-2.5 py-1.5 text-xs" />
                <input placeholder="RSS / YT Feed URL" value={newSource.feed_url} onChange={e => setNewSource({ ...newSource, feed_url: e.target.value })} className="bg-white border border-[#111B27]/20 rounded-lg px-2.5 py-1.5 text-xs" />
                <select value={newSource.source_type} onChange={e => setNewSource({ ...newSource, source_type: e.target.value })} className="bg-white border border-[#111B27]/20 rounded-lg px-2.5 py-1.5 text-xs">
                  <option value="rss">RSS</option>
                  <option value="newsletter">Newsletter</option>
                  <option value="youtube">YouTube</option>
                </select>
                <select value={newSource.trust_tier} onChange={e => setNewSource({ ...newSource, trust_tier: Number(e.target.value) })} className="bg-white border border-[#111B27]/20 rounded-lg px-2.5 py-1.5 text-xs">
                  <option value={1}>Tier 1 (Primary)</option>
                  <option value={2}>Tier 2 (Specialist)</option>
                  <option value={3}>Tier 3 (Wire)</option>
                </select>
                <button type="submit" className="bg-[#111B27] text-[#F6F3EC] rounded-lg text-xs font-medium flex items-center justify-center gap-1 hover:bg-[#1e2d40]">
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </form>
            )}

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSources.map(src => {
                const signalPct = src.trust_tier === 1 ? 96 : src.trust_tier === 2 ? 86 : 72;
                return (
                  <div key={src.id} className="bg-[#FCFBF8] border border-[#111B27]/12 rounded-2xl p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between font-mono text-[10px] uppercase">
                        <span className="px-2 py-0.5 rounded bg-[#111B27]/10 text-[#111B27]">{src.source_type}</span>
                        <span className={`font-semibold ${src.trust_tier === 1 ? 'text-[#15654B]' : src.trust_tier === 2 ? 'text-[#C85A32]' : 'text-[#111B27]/55'}`}>
                          Tier {src.trust_tier}
                        </span>
                      </div>
                      <h4 className="font-serif font-bold text-base">{src.name}</h4>
                      <p className="text-xs text-[#111B27]/60">{src.domain}</p>
                      <div className="space-y-1 pt-1">
                        <div className="flex justify-between font-mono text-[10px] text-[#111B27]/60">
                          <span>Signal</span>
                          <span>{signalPct}%</span>
                        </div>
                        <div className="h-1.5 bg-[#111B27]/10 rounded-full overflow-hidden">
                          <div className="h-full bg-[#111B27] rounded-full" style={{ width: `${signalPct}%` }} />
                        </div>
                      </div>
                    </div>
                    <a href={src.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-[#C85A32] hover:underline">
                      Open publication <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: TRACKS */}
        {tab === 'tracks' && (
          <div className="space-y-5">
            <form onSubmit={addTrack} className="bg-[#FCFBF8] border border-[#111B27]/15 rounded-2xl p-4 grid md:grid-cols-4 gap-2">
              <input placeholder="Goal / Priority track" value={newTrack.title} onChange={e => setNewTrack({ ...newTrack, title: e.target.value })} className="bg-white border border-[#111B27]/20 rounded-lg px-3 py-2 text-xs" />
              <input placeholder="Single concrete next action" value={newTrack.next_action} onChange={e => setNewTrack({ ...newTrack, next_action: e.target.value })} className="bg-white border border-[#111B27]/20 rounded-lg px-3 py-2 text-xs" />
              <select value={newTrack.category} onChange={e => setNewTrack({ ...newTrack, category: e.target.value })} className="bg-white border border-[#111B27]/20 rounded-lg px-2.5 py-2 text-xs">
                <option>Professional</option>
                <option>Personal</option>
              </select>
              <button type="submit" className="bg-[#111B27] text-[#F6F3EC] rounded-lg text-xs font-semibold hover:bg-[#1d2d40]">
                + Add Track
              </button>
            </form>

            {tracks.length === 0 ? (
              <p className="text-sm text-[#111B27]/55 text-center py-10">No active tracks yet. Add your top 3–5 priorities above.</p>
            ) : (
              <div className="grid gap-3">
                {tracks.map(t => {
                  const staleDays = daysSince(t.last_touched_at);
                  const isStale = staleDays >= 7;
                  return (
                    <div key={t.id} className="bg-[#FCFBF8] border border-[#111B27]/12 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
                          <span className="px-2 py-0.5 rounded bg-[#FFC6AE]/60 text-[#111B27] font-semibold">{t.category}</span>
                          {isStale && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#C85A32]/15 text-[#C85A32] font-semibold">
                              <AlertTriangle className="w-3 h-3" /> Stale ({staleDays}d)
                            </span>
                          )}
                        </div>
                        <h4 className="font-serif font-bold text-lg">{t.title}</h4>
                        {t.next_action && <p className="text-xs text-[#111B27]/70">Next: {t.next_action}</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-32 bg-[#111B27]/10 h-2.5 rounded-full overflow-hidden">
                          <div className="bg-[#111B27] h-full rounded-full transition-all" style={{ width: `${t.progress || 0}%` }} />
                        </div>
                        <span className="font-mono text-xs font-semibold w-9">{t.progress || 0}%</span>
                        <button onClick={() => bumpTrack(t, 10)} className="px-2.5 py-1 bg-[#BCEAD5] hover:brightness-95 rounded-lg font-mono text-xs font-semibold">
                          +10%
                        </button>
                        <button onClick={() => deleteTrack(t.id)} title="Delete track" className="p-1.5 text-[#111B27]/40 hover:text-[#C85A32]">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: LEARN */}
        {tab === 'learn' && (
          <div className="space-y-6">
            {/* Daily 3-Minute Concept */}
            <section className="bg-[#FCFBF8] border border-[#111B27]/15 border-t-4 border-t-[#111B27] rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest">
                  <span className="px-2 py-0.5 rounded bg-[#111B27] text-[#F6F3EC]">Daily 3-Min Concept</span>
                  <span className="text-[#C85A32] font-semibold">{concept.domain}</span>
                </div>
                <button
                  onClick={() => {
                    const next = !retainedConcept;
                    setRetainedConcept(next);
                    if (next) localStorage.setItem('daily_edition_retained_date', getDayKey(new Date()));
                    else localStorage.removeItem('daily_edition_retained_date');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-mono text-xs font-medium transition ${
                    retainedConcept ? 'bg-[#BCEAD5] text-[#111B27]' : 'bg-[#111B27]/5 text-[#111B27]/70 hover:bg-[#111B27]/10'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {retainedConcept ? 'Retained' : 'Mark as Retained'}
                </button>
              </div>
              <h2 className="font-serif text-2xl font-bold">{concept.title}</h2>
              <p className="text-sm text-[#111B27]/80 leading-relaxed">{concept.summary}</p>
              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                {concept.mental_model && (
                  <div className="bg-[#F6F3EC] rounded-xl p-4 border border-[#111B27]/10">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#15654B] font-semibold mb-1">Mental Model</div>
                    <p className="text-xs text-[#111B27]/85 leading-relaxed">{concept.mental_model}</p>
                  </div>
                )}
                {concept.example && (
                  <div className="bg-[#FFF8F4] rounded-xl p-4 border border-[#C85A32]/20">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#C85A32] font-semibold mb-1">Real-World Application</div>
                    <p className="text-xs text-[#111B27]/85 leading-relaxed">{concept.example}</p>
                  </div>
                )}
              </div>
            </section>

            {/* Interactive Flashbacks */}
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#C85A32]" />
                <h3 className="font-serif text-xl font-bold">Active Recall Flashbacks</h3>
              </div>
              <div className="grid md:grid-cols-3 gap-4">
                {flashcards.map(fc => {
                  const revealed = !!revealedFlashbacks[fc.id];
                  return (
                    <div key={fc.id} className="bg-[#FCFBF8] border border-[#111B27]/12 rounded-2xl p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[#C85A32] font-semibold">{fc.domain}</span>
                        <p className="font-serif font-semibold text-base leading-snug">{fc.question}</p>
                        {revealed && (
                          <p className="text-xs text-[#111B27]/80 bg-[#BCEAD5]/40 p-3 rounded-xl leading-relaxed mt-2">
                            {fc.answer}
                          </p>
                        )}
                      </div>
                      <button
                        onClick={() => setRevealedFlashbacks(prev => ({ ...prev, [fc.id]: !prev[fc.id] }))}
                        className="w-full py-2 rounded-lg bg-[#111B27] text-[#F6F3EC] font-mono text-xs hover:bg-[#1e2d40] transition"
                      >
                        {revealed ? 'Hide Answer' : 'Reveal Takeaway'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 5: SAVED BOOKMARKS */}
        {tab === 'saved' && (
          <div className="space-y-4">
            <h2 className="font-serif text-2xl font-bold">Saved Stories ({savedStories.length})</h2>
            {savedStories.length === 0 ? (
              <div className="bg-[#FCFBF8] border border-[#111B27]/12 rounded-2xl p-12 text-center space-y-2">
                <Bookmark className="w-6 h-6 text-[#111B27]/35 mx-auto" />
                <p className="font-serif text-lg font-semibold">No saved stories yet.</p>
                <p className="text-xs text-[#111B27]/60">Tap the bookmark icon on any story in the Edition tab to keep it here for future reference.</p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-5">
                {savedStories.map(s => renderStoryCard(s, false))}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: MASTER ADMIN */}
        {tab === 'admin' && profile.role === 'master' && (
          <div className="space-y-5">
            <h2 className="font-serif text-2xl font-bold">Member Access Control</h2>
            <form onSubmit={preApproveEmail} className="bg-[#FCFBF8] border border-[#111B27]/15 rounded-2xl p-4 flex gap-2">
              <input
                type="email"
                placeholder="Pre-approve member email (e.g. friend@gmail.com)"
                value={inviteEmail}
                onChange={e => setInviteEmail(e.target.value)}
                className="flex-1 bg-white border border-[#111B27]/20 rounded-lg px-3 py-2 text-xs"
              />
              <button type="submit" className="px-4 py-2 bg-[#111B27] text-[#F6F3EC] rounded-lg text-xs font-semibold">
                Pre-Approve
              </button>
            </form>

            <div className="bg-[#FCFBF8] border border-[#111B27]/12 rounded-2xl divide-y divide-[#111B27]/10">
              {members.map(m => (
                <div key={m.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#111B27]">{m.email}</p>
                    <p className="font-mono text-[11px] text-[#111B27]/55">
                      {m.role} • Status:{' '}
                      <span className={m.status === 'approved' ? 'text-[#15654B] font-semibold' : 'text-[#C85A32] font-semibold'}>
                        {m.status}
                      </span>
                    </p>
                  </div>
                  {m.role !== 'master' && (
                    <div className="flex gap-2">
                      <button onClick={() => updateMemberStatus(m, 'approved')} className="p-1.5 bg-[#BCEAD5] text-[#111B27] rounded-lg hover:brightness-95" title="Approve">
                        <Check className="w-4 h-4" />
                      </button>
                      <button onClick={() => updateMemberStatus(m, 'revoked')} className="p-1.5 bg-[#FFC6AE] text-[#111B27] rounded-lg hover:brightness-95" title="Revoke">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* 3. FIXED BOTTOM NAVIGATION DOCK */}
      <nav className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-[#111B27]/95 backdrop-blur-md text-[#F6F3EC] px-2 py-2 rounded-full shadow-2xl border border-white/15 flex items-center gap-1">
        {[
          { id: 'edition', label: 'Edition', icon: Sparkles },
          { id: 'sources', label: 'Sources', icon: Radio },
          { id: 'tracks', label: 'Tracks', icon: Target },
          { id: 'learn', label: 'Learn', icon: BookOpen },
          { id: 'saved', label: 'Saved', icon: Bookmark, badge: bookmarks.length },
          ...(profile.role === 'master' ? [{ id: 'admin', label: 'Admin', icon: ShieldCheck }] : []),
        ].map(item => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setTab(item.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`relative flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full text-xs font-medium transition ${
                active ? 'bg-[#F6F3EC] text-[#111B27] font-semibold' : 'text-[#F6F3EC]/70 hover:text-white'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{item.label}</span>
              {item.badge > 0 && (
                <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${active ? 'bg-[#C85A32] text-white' : 'bg-[#C85A32]/90 text-white'}`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
