# ஏலம் வீடு

An unofficial IPL mock auction game. No packages to install; it needs Node 20 or newer.

    npm start        # http://localhost:4173 (set PORT to change it)
    npm test

| File | What it does |
|---|---|
| `server.mjs` | Serves the site, runs rooms and online games, counts finished games in `stats.json` |
| `public/js/core.js` | Money, squad rules, player worth, trades, keep five, career |
| `public/js/engine.js` | The auction as a replayable list of actions |
| `public/js/driver.js` | Computer teams and the clock, used by the browser and the server |
| `public/js/season.js` | Ratings, fixtures and ball-by-ball matches |
| `public/js/app.js`, `auction.js`, `market.js`, `rooms.js`, `squads.js`, `seasonview.js`, `stars.js`, `play.js` | The screens |
| `public/js/sound.js`, `fx.js` | Sounds and motion |
| `public/js/data.js` | Generated player and team data |

## Player photos

`tools/fetch-photos.mjs` and `tools/crop_photos.py` collect freely licensed photos from Wikimedia Commons. `public/js/photos.js` holds each file and its credit, shown under Photo credits in the footer: keep that link. 

To add your own: name each picture after the player, such as `Devon Conway.jpg`, put them in `my-photos`, and run `npm run photos` (needs Python with `opencv-python`). It crops them and lists who is still missing in `my-photos/still-needed.txt`. Only use pictures you have the right to publish.

## Deploy

It is one Node process that serves the site and runs the rooms. There is nothing to install or build.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/dineshlucas96/Mock-Auction)

- Use a host that runs a Node web service, such as Render, Railway, Fly.io or a VPS. Start command: `npm start`. The host's `PORT` is used automatically.
- Run **one** instance only. Rooms live in memory, so a second instance would not know them, and a restart or a sleeping free plan ends them.
- Static hosts such as GitHub Pages, Netlify or Vercel can serve the `public` folder, but only the solo game works there.
- Use HTTPS. Installing the app, keeping the screen awake and sharing need it.
- `stats.json` counts finished games. Set `STATS_FILE` to a path on a persistent disk to keep it between deploys.

## Before you publish

- `data.js` holds facts (names, base prices, purses, fees, results) taken from the data file served by ipl.sportzclaus.com. Check it against the official IPL lists, or rebuild it from them.
- Rooms live in memory: restarting the server ends them, and they need one always-on Node process. Static hosting runs the solo game only.
- Team names belong to their owners. Sound credits are in `public/sfx/LICENSE.txt`. The font is Anek Tamil (SIL Open Font License).
## Live demo 
"https://elam-veedu.onrender.com/"

