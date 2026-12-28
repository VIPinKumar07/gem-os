import React, { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Sparkles, Radio, Target, ShieldCheck, ExternalLink,
  LogOut, Plus, Check, X, Search, ChevronDown, ChevronUp
} from 'lucide-react';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

const DOMAINS = ['All', 'Finance', 'Macro', 'Tech', 'Startups', 'Security', 'Business'];

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('storylines');

  // Auth form state
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState('');

  // Data state
  const [storylines, setStorylines] = useState([]);
  const [sources, setSources] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [members, setMembers] = useState([]);

  // UI state
  const [domainFilter, setDomainFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [openFootnotes, setOpenFootnotes] = useState({});

  // New Track / Source / Member forms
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
      else { setProfile(null); setLoading(false); }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function loadProfile(userId) {
    setLoading(true);
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    setProfile(data);
    if (data?.status === 'approved') await loadAppData(data);
    setLoading(false);
  }

  async function loadAppData(prof) {
    const [{ data: sl }, { data: src }, { data: trk }] = await Promise.all([
      supabase
        .from('storylines')
        .select('*, storyline_updates(*), articles(id, title, url, source_name, published_at)')
        .order('last_updated_at', { ascending: false })
        .limit(40),
      supabase.from('sources').select('*').order('trust_tier', { ascending: true }),
      supabase.from('user_tracks').select('*').order('last_touched_at', { ascending: false })
    ]);
    setStorylines(sl || []);
    setSources(src || []);
    setTracks(trk || []);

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

  async function addTrack(e) {
    e.preventDefault();
    if (!newTrack.title.trim()) return;
    await supabase.from('user_tracks').insert({ ...newTrack, user_id: session.user.id });
    setNewTrack({ title: '', category: 'Professional', next_action: '' });
    loadAppData(profile);
  }

  async function bumpTrack(t, delta) {
    const progress = Math.max(0, Math.min(100, (t.progress || 0) + delta));
    await supabase.from('user_tracks').update({ progress, last_touched_at: new Date().toISOString() }).eq('id', t.id);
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

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-zinc-500 text-sm">Loading GEM...</div>;
  }

  // 1. LOGIN / SIGNUP SCREEN
  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 font-semibold tracking-tight text-lg">
              <Sparkles className="w-5 h-5" /> GEM
            </div>
            <p className="text-xs text-zinc-400 mt-1">Private Intelligence & Execution Workspace</p>
          </div>

          <button
            onClick={handleGoogleLogin}
            className="w-full py-2.5 px-4 bg-zinc-100 text-zinc-950 font-medium text-sm rounded-lg hover:bg-white transition"
          >
            Continue with Google
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-zinc-800" />
            <span className="mx-3 text-xs text-zinc-500">or email</span>
            <div className="flex-grow border-t border-zinc-800" />
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-3">
            <input
              type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />
            <input
              type="password" required placeholder="Password" value={password} onChange={e => setPassword(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />
            {authMsg && <p className="text-xs text-amber-400">{authMsg}</p>}
            <button type="submit" className="w-full py-2.5 bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 rounded-lg text-sm font-medium hover:bg-emerald-500/25 transition">
              {authMode === 'login' ? 'Sign In' : 'Request Access (Sign Up)'}
            </button>
          </form>

          <button
            onClick={() => { setAuthMode(authMode === 'login' ? 'signup' : 'login'); setAuthMsg(''); }}
            className="w-full text-xs text-zinc-400 hover:text-zinc-200"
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
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-sm w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center space-y-4">
          <ShieldCheck className="w-8 h-8 text-amber-400 mx-auto" />
          <h2 className="font-semibold text-base">Pending Master Approval</h2>
          <p className="text-xs text-zinc-400">
            Signed in as <span className="text-zinc-200">{session.user.email}</span>. The Master Profile needs to approve your access before you can enter GEM.
          </p>
          <button onClick={() => supabase.auth.signOut()} className="text-xs text-zinc-400 hover:text-white underline">
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const filteredStorylines = storylines.filter(s => {
    const matchDomain = domainFilter === 'All' || s.domain === domainFilter;
    const q = search.toLowerCase();
    const matchSearch = !q || s.title.toLowerCase().includes(q) || s.summary.toLowerCase().includes(q);
    return matchDomain && matchSearch;
  });

  return (
    <div className="min-h-screen max-w-5xl mx-auto px-4 py-6 space-y-6">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
        <div className="flex items-center gap-6">
          <span className="flex items-center gap-2 font-semibold text-emerald-400 tracking-tight">
            <Sparkles className="w-4 h-4" /> GEM
          </span>
          <nav className="flex items-center gap-1">
            {[
              { id: 'storylines', label: 'Storylines', icon: Sparkles },
              { id: 'sources', label: 'Sources', icon: Radio },
              { id: 'tracks', label: 'Tracks', icon: Target },
              ...(profile.role === 'master' ? [{ id: 'admin', label: 'Admin', icon: ShieldCheck }] : [])
            ].map(item => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  tab === item.id ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <item.icon className="w-3.5 h-3.5" /> {item.label}
              </button>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-xs text-zinc-400">
          <span>{profile.full_name} {profile.role === 'master' && <span className="text-emerald-400">(Master)</span>}</span>
          <button onClick={() => supabase.auth.signOut()} title="Sign out" className="p-1.5 hover:text-white">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* TAB 1: LIVING STORYLINES */}
      {tab === 'storylines' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {DOMAINS.map(d => (
                <button
                  key={d}
                  onClick={() => setDomainFilter(d)}
                  className={`px-2.5 py-1 rounded-md text-xs transition ${
                    domainFilter === d ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2.5" />
              <input
                value={search} onChange={e => setSearch(e.target.value)} placeholder="Search storylines..."
                className="bg-zinc-900 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {filteredStorylines.length === 0 ? (
            <p className="text-sm text-zinc-500 py-10 text-center">No storylines match this filter yet.</p>
          ) : (
            <div className="grid gap-4">
              {filteredStorylines.map(s => {
                const latest = (s.storyline_updates || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
                const isOpen = !!openFootnotes[s.id];
                const refs = s.articles || [];

                return (
                  <article key={s.id} className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-[11px] text-zinc-400 mb-1">
                          <span className="px-2 py-0.5 rounded bg-zinc-800 text-emerald-400 font-medium">{s.domain}</span>
                          {latest?.signal_type && <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">{latest.signal_type}</span>}
                          <span>{new Date(s.last_updated_at).toLocaleDateString()}</span>
                        </div>
                        <h3 className="text-base font-semibold text-zinc-100">{s.title}</h3>
                      </div>
                    </div>

                    <p className="text-xs text-zinc-400 leading-relaxed">{s.summary}</p>

                    {latest && (
                      <div className="grid md:grid-cols-2 gap-3 pt-1">
                        <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-3">
                          <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold mb-1">Verified Delta</div>
                          <p className="text-xs text-zinc-200 whitespace-pre-line leading-relaxed">{latest.verified_delta}</p>
                        </div>
                        <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-lg p-3">
                          <div className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold mb-1">Implications</div>
                          <p className="text-xs text-zinc-300 leading-relaxed">{latest.implications}</p>
                        </div>
                      </div>
                    )}

                    {/* Footnote: Key Sources hyperlink */}
                    <div className="pt-2 border-t border-zinc-800/80">
                      <button
                        onClick={() => setOpenFootnotes(prev => ({ ...prev, [s.id]: !prev[s.id] }))}
                        className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline"
                      >
                        Key sources ({refs.length})
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      {isOpen && (
                        <ul className="mt-2 space-y-1.5 pl-1">
                          {refs.map(a => (
                            <li key={a.id} className="text-xs flex items-center justify-between gap-2 text-zinc-400">
                              <a href={a.url} target="_blank" rel="noreferrer" className="hover:text-emerald-300 inline-flex items-center gap-1.5 truncate">
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate">{a.title}</span>
                              </a>
                              <span className="text-[11px] text-zinc-500 shrink-0">{a.source_name}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SOURCES DIRECTORY */}
      {tab === 'sources' && (
        <div className="space-y-5">
          {profile.role === 'master' && (
            <form onSubmit={addSource} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 grid md:grid-cols-6 gap-2">
              <input placeholder="Source Name" value={newSource.name} onChange={e => setNewSource({ ...newSource, name: e.target.value })} className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs" />
              <input placeholder="Homepage URL" value={newSource.url} onChange={e => setNewSource({ ...newSource, url: e.target.value })} className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs" />
              <input placeholder="RSS / YouTube Feed URL" value={newSource.feed_url} onChange={e => setNewSource({ ...newSource, feed_url: e.target.value })} className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs" />
              <select value={newSource.source_type} onChange={e => setNewSource({ ...newSource, source_type: e.target.value })} className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1.5 text-xs">
                <option value="rss">RSS</option>
                <option value="newsletter">Newsletter</option>
                <option value="youtube">YouTube</option>
              </select>
              <select value={newSource.trust_tier} onChange={e => setNewSource({ ...newSource, trust_tier: Number(e.target.value) })} className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1.5 text-xs">
                <option value={1}>Tier 1 (Primary)</option>
                <option value={2}>Tier 2 (Specialist)</option>
                <option value={3}>Tier 3 (Wire)</option>
              </select>
              <button type="submit" className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded text-xs font-medium flex items-center justify-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {sources.map(src => (
              <div key={src.id} className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 uppercase">{src.source_type}</span>
                    <span className={`font-medium ${src.trust_tier === 1 ? 'text-emerald-400' : src.trust_tier === 2 ? 'text-sky-400' : 'text-zinc-400'}`}>
                      Tier {src.trust_tier}
                    </span>
                  </div>
                  <h4 className="font-medium text-sm text-zinc-100">{src.name}</h4>
                  <p className="text-xs text-zinc-500">{src.domain}</p>
                </div>
                <a href={src.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline">
                  Jump to source <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: PRIVATE TRACKS */}
      {tab === 'tracks' && (
        <div className="space-y-4">
          <form onSubmit={addTrack} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 grid md:grid-cols-4 gap-2">
            <input placeholder="Goal / Track title" value={newTrack.title} onChange={e => setNewTrack({ ...newTrack, title: e.target.value })} className="bg-zinc-950 border border-zinc-800 rounded px-3 py-1.5 text-xs" />
            <input placeholder="Single next action" value={newTrack.next_action} onChange={e => setNewTrack({ ...newTrack, next_action: e.target.value })} className="bg-zinc-950 border border-zinc-800 rounded px-3 py-1.5 text-xs" />
            <select value={newTrack.category} onChange={e => setNewTrack({ ...newTrack, category: e.target.value })} className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1.5 text-xs">
              <option>Professional</option>
              <option>Personal</option>
            </select>
            <button type="submit" className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded text-xs font-medium">+ Add Track</button>
          </form>

          <div className="grid gap-3">
            {tracks.map(t => (
              <div key={t.id} className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400">{t.category}</span>
                  <h4 className="text-sm font-medium">{t.title}</h4>
                  {t.next_action && <p className="text-xs text-zinc-400">Next: {t.next_action}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-32 bg-zinc-800 h-2 rounded-full overflow-hidden">
                    <div className="bg-emerald-400 h-full" style={{ width: `${t.progress || 0}%` }} />
                  </div>
                  <span className="text-xs text-zinc-300 w-9">{t.progress || 0}%</span>
                  <button onClick={() => bumpTrack(t, 10)} className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 rounded text-xs">+10%</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: MASTER ADMIN */}
      {tab === 'admin' && profile.role === 'master' && (
        <div className="space-y-5">
          <form onSubmit={preApproveEmail} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex gap-2">
            <input
              type="email" placeholder="Pre-approve member email (e.g. friend@gmail.com)" value={inviteEmail}
              onChange={e => setInviteEmail(e.target.value)}
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs"
            />
            <button type="submit" className="px-4 py-2 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-medium">
              Pre-Approve
            </button>
          </form>

          <div className="bg-zinc-900 border border-zinc-800 rounded-xl divide-y divide-zinc-800">
            {members.map(m => (
              <div key={m.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-medium text-zinc-100">{m.email}</p>
                  <p className="text-zinc-500">{m.role} • Status: <span className={m.status === 'approved' ? 'text-emerald-400' : 'text-amber-400'}>{m.status}</span></p>
                </div>
                {m.role !== 'master' && (
                  <div className="flex gap-2">
                    <button onClick={() => updateMemberStatus(m, 'approved')} className="p-1.5 bg-emerald-500/20 text-emerald-400 rounded hover:bg-emerald-500/30" title="Approve">
                      <Check className="w-4 h-4" />
                    </button>
                    <button onClick={() => updateMemberStatus(m, 'revoked')} className="p-1.5 bg-red-500/20 text-red-400 rounded hover:bg-red-500/30" title="Revoke">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
