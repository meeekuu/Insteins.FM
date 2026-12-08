// Run with:  npm test      (uses a temporary database, never touches your real data)
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'insteins-'));
process.env.SESSION_SECRET = 'test-secret';
const calls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {          // fake Deezer / iTunes so the test works offline
  u = String(u);
  if (u.includes('api.deezer.com')) { calls.push(u); const miss = u.includes('Nothing'); return Response.json({ data: miss ? [] : [{ cover_big: 'https://cdn.example/cover.jpg', album: { cover_big: 'https://cdn.example/t.jpg' } }] }); }
  if (u.includes('itunes.apple.com')) return Response.json({ results: [] });
  return realFetch(u, o);
};
const { server } = await import('../server/index.js');
const { db } = await import('../server/db.js');
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
let cookie = '';
const call = async (m, p, body, headers = {}) => {
  const r = await realFetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { s: r.status, j, t, h: r.headers };
};
const ok = (n) => console.log('ok  ' + n);

// website + guest
let r = await call('GET', '/'); assert.equal(r.s, 200); assert.match(r.t, /Insteins\.FM/); ok('home page served');
r = await call('GET', '/api/me'); assert.equal(r.j.user, null); ok('not signed in = null');
r = await call('POST', '/auth/guest'); assert.equal(r.s, 200); const token = r.j.user.token; assert.ok(token); const guestName = r.j.user.username; ok('guest created');
r = await call('GET', '/api/me'); assert.equal(r.j.user.username, guestName); ok('guest cookie works');

// scrobbler endpoint
const auth = { Authorization: `Token ${token}` };
r = await call('GET', '/1/validate-token', null, auth); assert.equal(r.j.valid, true); ok('validate-token valid');
r = await call('GET', '/1/validate-token', null, { Authorization: 'Token nope' }); assert.equal(r.j.valid, false); ok('validate-token invalid');
r = await call('POST', '/1/submit-listens', { listen_type: 'single', payload: [{ listened_at: 1 }] }, { Authorization: 'Token nope' }); assert.equal(r.s, 401); ok('bad token rejected');
const t0 = Math.floor(Date.now() / 1000) - 600;
const mk = (artist, track, album, at) => ({ listened_at: at, track_metadata: { artist_name: artist, track_name: track, release_name: album } });
r = await call('POST', '/1/submit-listens', { listen_type: 'playing_now', payload: [mk('Dr. Dog', 'Where\'d All the Time Go?', 'Shame, Shame (Deluxe Edition)')] }, auth); assert.equal(r.j.status, 'ok');
r = await call('GET', `/api/now-playing?user=${guestName}`); assert.equal(r.j.playing, true); assert.equal(r.j.nowPlaying.artist, 'Dr. Dog'); ok('playing now');
r = await call('POST', '/1/submit-listens', { listen_type: 'single', payload: [mk('Dr. Dog', 'Where\'d All the Time Go?', 'Shame, Shame (Deluxe Edition)', t0)] }, auth); assert.equal(r.j.accepted, 1);
r = await call('POST', '/1/submit-listens', { listen_type: 'single', payload: [mk('Dr. Dog', 'Where\'d All the Time Go?', 'Shame, Shame (Deluxe Edition)', t0)] }, auth); assert.equal(r.j.accepted, 0); ok('exact duplicate ignored');
r = await call('POST', '/1/submit-listens', { listen_type: 'single', payload: [mk('dr. dog', 'where\'d all the time go?', 'x', t0 + 10)] }, auth); assert.equal(r.j.accepted, 0); ok('double-send within 30s ignored');
r = await call('POST', '/1/submit-listens', { listen_type: 'single', payload: [mk('Dr. Dog', 'Bad', 'x', Math.floor(Date.now() / 1000) + 99999)] }, auth); assert.equal(r.j.accepted, 0); ok('future listen ignored');
r = await call('POST', '/1/submit-listens', { listen_type: 'import', payload: [mk('wave to earth', 'bad', '0.1 flaws and all.', t0 + 100), mk('wave to earth', 'seasons', 'Summer Flows 0.02 - EP', t0 + 400), mk('wave to earth', 'bad', '0.1 flaws and all.', t0 + 500), mk('X', 'Y', 'Nothing', t0 + 520)] }, auth); assert.equal(r.j.accepted, 4); ok('import accepted');
r = await call('POST', '/1/submit-listens', { nope: 1 }, auth); assert.equal(r.s, 400); ok('bad payload = 400');
await new Promise((x) => setTimeout(x, 300));

// stats
r = await call('GET', `/api/recent-tracks?user=${guestName}&limit=3`); assert.equal(r.j.total, 5); assert.equal(r.j.tracks.length, 3); assert.equal(r.j.nowPlaying, null); assert.ok(r.j.tracks[0].artist); ok('recent-tracks');
r = await call('GET', `/api/top?user=${guestName}&type=artists&range=all`); assert.equal(r.j.items[0].artist, 'wave to earth'); assert.equal(r.j.items[0].plays, 3); ok('top artists');
r = await call('GET', `/api/top?user=${guestName}&type=tracks&range=week`); assert.equal(r.j.items[0].track, 'bad'); assert.equal(r.j.items[0].plays, 2); assert.equal(r.j.items[0].cover, 'https://cdn.example/cover.jpg'); ok('top tracks + cover');
r = await call('GET', `/api/top?user=${guestName}&type=albums&range=month`); assert.ok(r.j.items.length >= 2); ok('top albums');
r = await call('GET', `/api/weekly?user=${guestName}`); assert.equal(r.j.days.length, 7); assert.equal(r.j.total, 5); ok('weekly');
r = await call('GET', '/api/cover?artist=Dr.%20Dog&album=Shame,%20Shame%20(Deluxe%20Edition)'); assert.equal(r.j.url, 'https://cdn.example/cover.jpg'); ok('cover');
assert.ok(calls.some((u) => decodeURIComponent(u).includes('Shame, Shame') && !decodeURIComponent(u).includes('Deluxe')), 'title was cleaned'); ok('deluxe tag removed before searching');
const n = calls.length; await call('GET', '/api/cover?artist=Dr.%20Dog&album=Shame,%20Shame%20(Deluxe%20Edition)'); assert.equal(calls.length, n); ok('cover served from saved list');
r = await call('GET', '/api/artist?artist=Wave%20To%20Earth'); assert.equal(r.j.plays, 3); assert.equal(r.j.listeners, 1); ok('artist');
r = await call('GET', '/api/track?artist=wave%20to%20earth&track=bad&user=' + guestName); assert.equal(r.j.userPlays, 2); ok('track');
r = await call('GET', '/api/album?artist=wave%20to%20earth&album=0.1%20flaws%20and%20all.'); assert.equal(r.j.plays, 2); ok('album');
r = await call('GET', '/api/user?name=nobody'); assert.equal(r.s, 404); ok('unknown user 404');

// whoknows with Discord users (inserted directly; real logins need Discord)
const t = Math.floor(Date.now() / 1000);
const mkU = (did, name) => Number(db.prepare('INSERT INTO users (discord_id, username, token, is_guest, created_at, last_seen) VALUES (?,?,?,0,?,?)').run(did, name, crypto.randomUUID(), t, t).lastInsertRowid);
const u1 = mkU('111111111111111111', 'alice'), u2 = mkU('222222222222222222', 'bob'), u3 = mkU('333333333333333333', 'carol');
const ins = db.prepare("INSERT INTO listens (user_id, artist, track, album, artist_k, track_k, album_k, listened_at) VALUES (?,?,?,?,?,?,?,?)");
for (let i = 0; i < 5; i++) ins.run(u1, 'wave to earth', 'bad', 'x', 'wave to earth', 'bad', 'x', t - 1000 - i * 100);
for (let i = 0; i < 9; i++) ins.run(u2, 'wave to earth', 'seasons', 'y', 'wave to earth', 'seasons', 'y', t - 1000 - i * 100);
for (let i = 0; i < 2; i++) ins.run(u3, 'wave to earth', 'bad', 'x', 'wave to earth', 'bad', 'x', t - 1000 - i * 100);
r = await call('GET', '/api/whoknows?artist=wave%20to%20earth'); assert.deepEqual(r.j.listeners.map((x) => x.username), ['bob', 'alice', 'carol']); assert.equal(r.j.scope, 'global'); ok('whoknows global (guests left out)');
r = await call('GET', '/api/whoknows?artist=wave%20to%20earth&ids=111111111111111111,333333333333333333'); assert.deepEqual(r.j.listeners.map((x) => [x.username, x.plays]), [['alice', 5], ['carol', 2]]); assert.equal(r.j.scope, 'server'); ok('whoknows only this Discord server');
r = await call('GET', '/api/whoknows?artist=wave%20to%20earth&ids='); assert.equal(r.j.listeners.length, 0); ok('empty server list = nobody');
r = await call('GET', '/api/whoknows?artist=wave%20to%20earth&track=bad'); assert.equal(r.j.listeners[0].username, 'alice'); ok('whoknows track');
r = await call('GET', '/api/user?discord_id=222222222222222222'); assert.equal(r.j.username, 'bob'); assert.equal(r.j.scrobbles, 9); ok('user by Discord id');

// token rotate + empty states
const old = token;
r = await call('POST', '/api/me/token/rotate'); assert.notEqual(r.j.token, old);
r = await call('GET', '/1/validate-token', null, { Authorization: `Token ${old}` }); assert.equal(r.j.valid, false); ok('token regenerated, old one stops working');
r = await call('POST', '/auth/logout'); cookie = '';
r = await call('POST', '/auth/guest'); const g2 = r.j.user.username;
r = await call('GET', `/api/now-playing?user=${g2}`); assert.equal(r.j.playing, false); assert.equal(r.j.last, null);
r = await call('GET', `/api/recent-tracks?user=${g2}`); assert.equal(r.j.tracks.length, 0); assert.equal(r.j.total, 0); ok('brand-new user: empty states');

// guest -> Discord merge
const { loginDiscord } = await import('../server/auth.js');
const guest = db.prepare('SELECT * FROM users WHERE username = ?').get(g2);
db.prepare("INSERT INTO listens (user_id, artist, track, album, artist_k, track_k, album_k, listened_at) VALUES (?,?,?,?,?,?,?,?)").run(guest.id, 'A', 'B', null, 'a', 'b', null, t - 50);
const du = loginDiscord({ id: '444444444444444444', username: 'dave', global_name: 'Dave', avatar: null }, guest);
assert.equal(db.prepare('SELECT COUNT(*) n FROM listens WHERE user_id = ?').get(du.id).n, 1); assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE id = ?').get(guest.id).n, 0); ok('guest scrobbles move into the Discord account');

// rate limit
let limited = 0; for (let i = 0; i < 130; i++) { const x = await call('POST', '/1/submit-listens', { listen_type: 'single', payload: [] }, { Authorization: `Token ${du.token}` }); if (x.s === 429) limited++; }
assert.ok(limited > 0); ok('spamming /1/submit-listens gets 429');
r = await call('POST', '/auth/guest', null, { Origin: 'https://evil.example' }); assert.equal(r.s, 403); ok('other websites cannot use the login cookie');
console.log('\nALL GOOD');
server.close(); process.exit(0);
