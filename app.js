/* Insteins.FM website: one small file, no framework. */
(() => {
'use strict';
const API = (window.INSTEINS_API || '').replace(/\/$/, '');
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view'), tabs = $('#tabs');
const FALLBACK = '/img/logo-64.png';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
let me = null, meLoaded = false, poll = null, scrobbleUrl = location.origin, discordOn = false;

async function api(path, opt = {}) {
  const r = await fetch(API + path, { credentials: 'include', headers: opt.body ? { 'Content-Type': 'application/json' } : undefined, ...opt, body: opt.body ? JSON.stringify(opt.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status });
  return j;
}
async function loadMe(force) {
  if (meLoaded && !force) return me;
  try { const j = await api('/api/me'); me = j.user; scrobbleUrl = j.scrobbleUrl || scrobbleUrl; discordOn = j.discord; } catch { me = null; }
  meLoaded = true; return me;
}

// ---------- small helpers ----------
const ago = (ts) => {
  const d = Math.max(0, Date.now() / 1000 - ts);
  if (d < 60) return 'just now';
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  if (d < 86400 * 30) return `${Math.floor(d / 86400)} d ago`;
  return new Date(ts * 1000).toLocaleDateString();
};
const nf = (n) => Number(n ?? 0).toLocaleString();
const img = (src, cls = 'cv') => `<img class="${cls}" loading="lazy" decoding="async" width="48" height="48" alt="" src="${esc(src || FALLBACK)}" onerror="this.onerror=null;this.src='${FALLBACK}'">`;
const empty = (msg, sub = '') => `<div class="empty"><img src="/img/logo-64.png" width="48" height="48" alt=""><div>${esc(msg)}</div>${sub ? `<div class="mut">${sub}</div>` : ''}</div>`;
const rowT = (t, right, n) => `<div class="row">${n ? `<div class="n">${n}</div>` : ''}${img(t.cover)}<div class="t"><b>${esc(t.track ?? t.album ?? t.artist)}</b><span>${esc(t.track || t.album ? t.artist : '')}${t.album && t.track ? ' • ' + esc(t.album) : ''}</span></div><div class="r">${right}</div></div>`;
const err = (e) => `<div class="err">${esc(e.message || e)}</div>`;
const copy = async (text, btn) => { try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); } if (btn) { const o = btn.textContent; btn.textContent = 'Copied!'; setTimeout(() => (btn.textContent = o), 1400); } };
const userArg = (name) => `user=${enc(name)}`;

// ---------- pages ----------
const pages = {};

pages.welcome = async (_, query) => {
  setTitle('Insteins.FM');
  const e = query.get('error');
  const msg = e === 'login_failed' ? 'Discord sign-in did not work. Please try again.' : e === 'discord_not_set_up' ? 'Discord sign-in is not set up on this server yet. Use Connect to try it as a guest.' : '';
  view.innerHTML = `<div class="welcome"><img src="/img/logo-192.png" width="96" height="96" alt="Insteins.FM logo">
    <h1>Welcome to<br>In<span class="g">steins.F</span>M</h1>${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <a class="btn pink" href="#/connect" id="connect">Connect</a>
    <a class="btn blue" href="${API}/auth/discord" id="signin">Sign In</a>
    <p class="mut center" style="margin-top:6px">Sign In uses Discord. Connect lets you try it as a guest.</p></div>
    <div class="foot">© ${new Date().getFullYear()} Insteins.FM</div>`;
};

pages.connect = async () => {
  setTitle('Connect');
  try { if (!(await loadMe())) { await api('/auth/guest', { method: 'POST' }); await loadMe(true); } } catch (e) { view.innerHTML = err(e); return; }
  location.hash = '#/me';
};

pages.home = async () => {
  if (!(await loadMe())) return (location.hash = '#/welcome');
  setTitle('Home');
  view.innerHTML = `<h1>Hi ${esc(me.username)}</h1><div id="np"></div><h2>Recently played</h2><div id="rc" class="card"></div>`;
  const draw = async () => {
    try {
      const r = await api(`/api/recent-tracks?${userArg(me.username)}&limit=20`);
      const np = r.nowPlaying;
      $('#np').innerHTML = np ? `<div class="card"><div class="hero">${img(np.cover, '').replace('width="48" height="48"', 'width="96" height="96"')}<div><span class="live">● Playing now</span><b>${esc(np.track || np.title || '')}</b><div class="mut">${esc(np.artist)}${np.album ? ' • ' + esc(np.album) : ''}</div></div></div></div>` : `<div class="card empty" style="padding:18px">Nothing playing right now</div>`;
      $('#rc').innerHTML = r.tracks.length ? r.tracks.map((t) => rowT(t, ago(t.listened_at))).join('') : empty('No scrobbles yet', 'Set up your scrobbler on the <a href="#/me" class="g">Me</a> page.');
    } catch (e) { $('#rc').innerHTML = err(e); }
  };
  await draw();
  clearInterval(poll);
  poll = setInterval(() => { if (!document.hidden && location.hash.startsWith('#/home')) draw(); }, 15000);
};

pages.top = async (_, q) => {
  if (!(await loadMe())) return (location.hash = '#/welcome');
  const type = q.get('type') || 'artists', range = q.get('range') || 'week', who = q.get('user') || me.username;
  setTitle('Top');
  const link = (k, v, label, on) => `<a href="#/top?type=${k === 'type' ? v : type}&range=${k === 'range' ? v : range}${who !== me.username ? '&user=' + enc(who) : ''}" class="${on ? 'on' : ''}">${label}</a>`;
  view.innerHTML = `<h1>Top ${esc(type)}${who !== me.username ? ` • ${esc(who)}` : ''}</h1>
    <div class="pill">${['artists', 'albums', 'tracks'].map((t) => link('type', t, t[0].toUpperCase() + t.slice(1), t === type)).join('')}</div>
    <div class="pill">${[['week', '7 days'], ['month', '30 days'], ['year', 'Year'], ['all', 'All time']].map(([k, l]) => link('range', k, l, k === range)).join('')}</div><div class="card" id="l"></div>`;
  try {
    const r = await api(`/api/top?${userArg(who)}&type=${type}&range=${range}&limit=30`);
    $('#l').innerHTML = r.items.length ? r.items.map((it, i) => (type === 'artists'
      ? `<div class="row"><div class="n">${i + 1}</div><div class="t"><b><a href="#/artist/${enc(it.artist)}">${esc(it.artist)}</a></b></div><div class="r">${nf(it.plays)} plays</div></div>`
      : rowT(type === 'albums' ? { ...it, track: null } : it, `${nf(it.plays)} plays`, i + 1))).join('') : empty('Nothing here yet', 'Scrobble some music and come back.');
  } catch (e) { $('#l').innerHTML = err(e); }
};

pages.weekly = async () => {
  if (!(await loadMe())) return (location.hash = '#/welcome');
  setTitle('Weekly');
  view.innerHTML = `<h1>Your week</h1><div id="w"></div>`;
  try {
    const r = await api(`/api/weekly?${userArg(me.username)}&tz=${-new Date().getTimezoneOffset()}`);
    if (!r.total) { $('#w').innerHTML = empty('No scrobbles in the last 7 days', 'Your week fills in as you listen.'); return; }
    const max = Math.max(...r.days.map((d) => d.plays), 1);
    const day = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
    $('#w').innerHTML = `<div class="card"><b style="font-size:28px">${nf(r.total)}</b> <span class="mut">scrobbles in 7 days</span>
      <div class="bars">${r.days.map((d) => `<div><span>${d.plays || ''}</span><i style="height:${Math.round((d.plays / max) * 100)}%"></i><span>${day(d.date)}</span></div>`).join('')}</div></div>
      ${r.topArtist ? `<h2>Top artist</h2><div class="card"><b>${esc(r.topArtist.artist)}</b> <span class="mut">• ${nf(r.topArtist.plays)} plays</span></div>` : ''}
      ${r.topTrack ? `<h2>Top track</h2><div class="card">${rowT(r.topTrack, `${nf(r.topTrack.plays)} plays`)}</div>` : ''}`;
  } catch (e) { $('#w').innerHTML = err(e); }
};

pages.whoknows = async (_, q) => {
  if (!(await loadMe())) return (location.hash = '#/welcome');
  setTitle('Who Knows');
  const a = q.get('artist') || '';
  view.innerHTML = `<h1>Who Knows</h1><form id="f"><input class="in" name="a" placeholder="Artist name" value="${esc(a)}" autocomplete="off" enterkeyhint="search"></form>
    <p class="mut" style="margin-top:8px">Global ranking of everyone on Insteins.FM. In Discord, <b>,whoknows</b> shows only your server.</p><div class="card" id="l" ${a ? '' : 'hidden'}></div>`;
  $('#f').onsubmit = (e) => { e.preventDefault(); const v = e.target.a.value.trim(); if (v) location.hash = `#/whoknows?artist=${enc(v)}`; };
  if (!a) return;
  try {
    const r = await api(`/api/whoknows?artist=${enc(a)}&limit=20`);
    $('#l').innerHTML = r.listeners.length ? `<b>${esc(r.artist)}</b>` + r.listeners.map((u) => `<div class="row"><div class="n">${u.rank}</div>${img(u.avatar)}<div class="t"><b><a href="#/u/${enc(u.username)}">${esc(u.username)}</a></b></div><div class="r">${nf(u.plays)} plays</div></div>`).join('') : empty(`Nobody has played ${a} yet`);
  } catch (e) { $('#l').innerHTML = err(e); }
};

pages.u = async ([name]) => {
  if (!(await loadMe())) return (location.hash = '#/welcome');
  setTitle(name);
  view.innerHTML = '<div id="p"></div>';
  try {
    const [u, r] = await Promise.all([api(`/api/user?${userArg(name)}`), api(`/api/recent-tracks?${userArg(name)}&limit=10`)]);
    $('#p').innerHTML = `<div class="me">${img(u.avatar, '').replace('width="48" height="48"', 'width="64" height="64"')}<div><h1 style="margin:0">${esc(u.username)}</h1><div class="mut">${nf(u.scrobbles)} scrobbles • ${nf(u.artists)} artists</div></div></div>
      <a class="btn sm ghost" href="#/top?user=${enc(u.username)}">Top charts</a>
      <h2>Recently played</h2><div class="card">${r.tracks.length ? r.tracks.map((t) => rowT(t, ago(t.listened_at))).join('') : empty('No scrobbles yet')}</div>`;
  } catch (e) { $('#p').innerHTML = err(e); }
};

pages.artist = async ([name]) => {
  if (!(await loadMe())) return (location.hash = '#/welcome');
  const a = decodeURIComponent(name || '');
  setTitle(a);
  view.innerHTML = '<div id="p"></div>';
  try {
    const r = await api(`/api/artist?artist=${enc(a)}`);
    $('#p').innerHTML = `<h1>${esc(r.artist)}</h1><div class="mut">${nf(r.plays)} plays • ${nf(r.listeners)} listeners</div>
      <a class="btn sm ghost" href="#/whoknows?artist=${enc(r.artist)}">Who knows</a>
      <h2>Top tracks</h2><div class="card">${r.topTracks.map((t) => rowT(t, `${nf(t.plays)} plays`)).join('')}</div>
      ${r.topAlbums.length ? `<h2>Top albums</h2><div class="card">${r.topAlbums.map((t) => rowT({ ...t, track: null }, `${nf(t.plays)} plays`)).join('')}</div>` : ''}`;
  } catch (e) { $('#p').innerHTML = e.status === 404 ? empty('Nobody has scrobbled this artist yet') : err(e); }
};

pages.me = async () => {
  if (!(await loadMe(true))) return (location.hash = '#/welcome');
  setTitle('Me');
  const u = me;
  view.innerHTML = `<div class="me">${img(u.avatar, '').replace('width="48" height="48"', 'width="64" height="64"')}<div><h1 style="margin:0">${esc(u.username)}</h1><div class="mut">${u.guest ? 'Guest' : 'Signed in with Discord'}</div></div></div>
  ${u.guest ? `<div class="card"><b>You are a guest.</b><p class="mut">Guest scrobbles are temporary: they are deleted after 14 days without activity. Sign in with Discord to keep them. Everything you scrobbled as a guest moves into your Discord account.</p><a class="btn blue sm" href="${API}/auth/discord">Sign in with Discord</a></div>` : ''}
  <h2>Connect your scrobbler</h2>
  <div class="card"><p class="mut">Insteins.FM works with any ListenBrainz-compatible scrobbler, like <b>Pano Scrobbler</b> (Android) or <b>Web Scrobbler</b> (browser). You do not need to log into Spotify or Apple Music here.</p>
    <div class="mut" style="margin-top:10px">Server URL</div><div class="code" id="url">${esc(scrobbleUrl)}</div><button class="btn sm ghost" data-c="url">Copy URL</button>
    <div class="mut" style="margin-top:10px">Your scrobble token</div><div class="code" id="tok">••••••••-••••-••••-••••-••••••••••••</div>
    <button class="btn sm ghost" id="show">Show</button><button class="btn sm ghost" id="ctok">Copy token</button><button class="btn sm ghost" id="regen">Regenerate</button></div>
  <h2>How to set it up</h2>
  <div class="card"><ol><li>Open <b>Pano Scrobbler</b> → Settings → Accounts → <b>ListenBrainz</b> (custom server).</li><li>Paste the <b>Server URL</b> above, then your <b>token</b>.</li><li>Play a song. It shows on <a href="#/home" class="g">Home</a> within seconds.</li></ol>
    <p class="mut">Web Scrobbler: choose <b>ListenBrainz</b>, then use "Custom API URL" and the same token. You can keep Last.fm and ListenBrainz on at the same time in your scrobbler app, they do not sync by themselves.</p></div>
  <h2>Use it like an app</h2><div class="card"><p class="mut">Android: Chrome menu → <b>Add to Home screen</b>. iPhone: Share → <b>Add to Home Screen</b>.</p></div>
  <button class="btn ghost" id="out">Log out</button>
  <button class="btn sm ghost" id="del" style="color:#ffb0b8">Delete my account</button>`;
  let tok = u.token, shown = false;
  $('#show').onclick = (e) => { shown = !shown; $('#tok').textContent = shown ? tok : '••••••••-••••-••••-••••-••••••••••••'; e.target.textContent = shown ? 'Hide' : 'Show'; };
  $('#ctok').onclick = (e) => copy(tok, e.target);
  view.querySelector('[data-c=url]').onclick = (e) => copy(scrobbleUrl, e.target);
  $('#regen').onclick = async () => {
    if (!confirm('Make a new token? Your old token stops working, so paste the new one into your scrobbler.')) return;
    try { const r = await api('/api/me/token/rotate', { method: 'POST' }); tok = r.token; shown = true; $('#tok').textContent = tok; $('#show').textContent = 'Hide'; } catch (e) { alert(e.message); }
  };
  $('#out').onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); me = null; meLoaded = false; location.hash = '#/welcome'; };
  $('#del').onclick = async () => {
    if (!confirm('Delete your account and all your scrobbles? This cannot be undone.')) return;
    await api('/api/me/delete', { method: 'POST' }).catch((e) => alert(e.message)); me = null; meLoaded = false; location.hash = '#/welcome';
  };
};

pages.info = async () => {
  setTitle('Web Info');
  view.innerHTML = `<div class="info"><h1>Website Information</h1>
  <p>Insteins.FM is a FREE scrobbling web dashboard and Discord-synced music tracker that takes your listening experience up a notch, letting you check your live Now Playing, Recently Played tracks (with artist info and timestamps), top tracks/artists/albums, weekly listening charts, and Who Knows leaderboards alongside your friends.</p>
  <p>Signing in with Discord keeps your profile, scrobble token, and play history saved and synced with our Discord bot and other services, while Guest mode lets you explore right away without a Discord login (though guest data isn't permanent unless you sign in with Discord later).</p>
  <p>We do NOT sell your data or expose your Discord credentials. We only store your live and finished music history, and album covers are fetched automatically from free public music sources and cached for speed. Everything here belongs to us and is credited, running on free resources so we can keep the site reliable. Take note: this is an independent one-time creation, so please don't forget to be kind and not get us cancelled!</p></div>`;
};

// ---------- router ----------
function setTitle(t) { document.title = t === 'Insteins.FM' ? t : `${t} • Insteins.FM`; $('#title').textContent = t === 'Insteins.FM' || t === 'Home' ? 'Insteins.FM' : t; }
async function route() {
  clearInterval(poll);
  const h = location.hash.slice(1) || '/';
  const [path, qs] = h.split('?'), parts = path.split('/').filter(Boolean), q = new URLSearchParams(qs || '');
  let name = parts[0];
  if (!name) { await loadMe(); name = me ? 'home' : 'welcome'; }
  const page = pages[name] || pages.home;
  const arg = parts.slice(1).map(decodeURIComponent);
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.t === name));
  window.scrollTo(0, 0);
  try { await page(arg, q); } catch (e) { view.innerHTML = err(e); }
  tabs.hidden = !me || name === 'welcome';
  view.focus({ preventScroll: true });
}
window.addEventListener('hashchange', route);
route();

// intro splash: only the first time per tab
try { if (sessionStorage.getItem('intro')) $('#intro')?.remove(); else { sessionStorage.setItem('intro', '1'); setTimeout(() => $('#intro')?.remove(), 2100); } } catch { setTimeout(() => $('#intro')?.remove(), 2100); }
})();
