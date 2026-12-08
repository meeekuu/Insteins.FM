# Insteins.FM

A free scrobbling web app with its own **ListenBrainz-compatible** endpoint, Discord sign-in (or Guest), a stats API for the **Safi** Discord bot, and a fast phone-first website.

- No frameworks, **zero npm dependencies** (uses the SQLite built into Node 22).
- Static background, only `transform`/`opacity` animations, in-memory cached files, indexed database = no lag.
- Album covers from **Deezer** (then iTunes), saved in the database so each is looked up once.

## Run it (5 minutes)

1. Install **Node 22.13 or newer**.
2. Copy `.env.example` to `.env` and fill it in (see "Discord" below).
3. `npm start`
4. Open http://localhost:3000

Check everything works: `npm test` (uses a temporary database, offline).

## Discord sign-in (Phase 3)

1. https://discord.com/developers/applications → your app → **OAuth2**.
2. Copy **Client ID** and **Client Secret** into `.env`.
3. Add this **Redirect**: `BASE_URL/auth/discord/callback` (for example `https://api.insteins.xyz/auth/discord/callback`).
4. Set `SESSION_SECRET` to a long random text.

Guests: **Connect** on the welcome page makes a temporary guest with a token. Guest data is deleted after 14 days of no activity. If a guest later signs in with Discord, all their scrobbles move into the Discord account.

## Scrobbling (Phase 1)

In **Pano Scrobbler** (Android) or **Web Scrobbler** choose **ListenBrainz**, set the custom server URL to your `BASE_URL` and paste the token from the **Me** page. The server speaks:

| Route | What it does |
|---|---|
| `GET /1/validate-token` | checks the token (`Authorization: Token <token>`) |
| `POST /1/submit-listens` | `single`, `import` and `playing_now` listens |

Protection: duplicate plays are ignored, the same song twice within 30 seconds is ignored, future/ancient timestamps are ignored, 120 requests/minute per token, 500 listens per request.
Last.fm and ListenBrainz do **not** sync into Insteins.FM by themselves; users can scrobble to several services at once in their scrobbler app.

## Stats API (Phase 2) — for the website and Safi

All `GET`, JSON, public. `user` is a username **or a Discord id**.

| Route | Example |
|---|---|
| `/api/user` | `?discord_id=123…` |
| `/api/now-playing` | `?user=name` |
| `/api/recent-tracks` | `?user=name&limit=20&page=1` |
| `/api/top` | `?user=name&type=artists\|albums\|tracks&range=week\|month\|quarter\|year\|all&limit=10` |
| `/api/weekly` | `?user=name&tz=480` (minutes east of UTC) |
| `/api/artist` `/api/album` `/api/track` | `?artist=…&album=…&track=…` |
| `/api/whoknows` | `?artist=…&ids=<discord ids of the server, comma separated>` (add `&track=` or `&album=`) |
| `/api/cover` | `?artist=…&album=…` (add `&redirect=1` to get the picture itself) |
| `/api/search` `/api/stats` | `?q=…` |

**Who Knows for one Discord server:** Safi sends the ids of the people in that server (`ids=`), and only they are ranked. Without `ids` it is global (Discord accounts only, no guests). Example for Safi:

```js
const ids = [...message.guild.members.cache.keys()].join(',');
const r = await fetch(`${API}/api/whoknows?artist=${encodeURIComponent(artist)}&ids=${ids}&limit=10`).then((x) => x.json());
// r.listeners = [{ rank, username, discordId, plays }, ...]
```
(For very big servers, fetch the member list first and send at most 2000 ids.)

## Put it online (Phases 4 and 5)

**The easy way (recommended):** this one Node server hosts the website *and* the API. Put it on a host that runs Node (a VPS or your panel), then:

1. Point your `.xyz` domain at the host (an **A record** to its IP), e.g. `insteins.xyz`.
2. Get HTTPS. Easiest: put **Caddy** in front (`insteins.xyz { reverse_proxy localhost:3000 }`) — it gets the certificate by itself. Cloudflare in front also works.
3. In `.env`: `BASE_URL=https://insteins.xyz`.
4. In the Discord portal, set the redirect to `https://insteins.xyz/auth/discord/callback`.
5. Keep the `data/` folder (that is `insteins.db`). Back it up. Run with `pm2 start npm --name insteins -- start` so it restarts.

**Website on GitHub Pages / Netlify instead:** put the `public/` folder there, set your server address in `public/config.js` (`window.INSTEINS_API = "https://api.insteins.xyz"`), and in the server `.env` set `FRONTEND_URL=https://insteins.xyz` and `BASE_URL=https://api.insteins.xyz`. Use two addresses under the **same domain** (`insteins.xyz` and `api.insteins.xyz`), otherwise browsers block the login cookie.

**Android app:** it is a web app. Open the site in Chrome → menu → **Add to Home screen** (iPhone: Share → Add to Home Screen). A real `.apk` can be made later from the live URL.

## Final test (do this once everything is online)

1. A fresh Discord account → **Sign In** → open **Me** → copy the token.
2. Paste server URL + token into Pano Scrobbler, play a song.
3. The song appears under **Home → Playing now**, then in **Recently played**.
4. In your Discord server run Safi's who-knows command and check it lists you.

## Files

```
server/index.js    web server, routes, static files
server/scrobble.js /1/submit-listens + /1/validate-token
server/api.js      /api/* stats
server/auth.js     Discord + Guest sign-in
server/covers.js   Deezer / iTunes covers + cache
server/db.js       SQLite schema (insteins.db)
public/            the website (index.html, app.css, app.js, images)
test/smoke.mjs     end-to-end test
```

MIT licensed. Logo and artwork are yours.
