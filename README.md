# IPL ARENA

**Bid. Build. Dominate.** A real-time multiplayer IPL auction. Friends join a private room, each
takes one franchise, and bid against a server-controlled countdown. When the auction ends,
every squad is ranked on real IPL performance from the last three completed seasons (2024 to 2026).

## What's inside

- **React + Tailwind + Framer Motion** website (`client/`), with Recharts for the result charts.
- **Node.js + Express + Socket.IO** server (`server/`) that owns the auction clock and validates every bid.
- **MongoDB** storage when `MONGODB_URI` is set. Otherwise it stores data in local files, so it runs with zero setup.
- **242 real IPL players** with stats calculated from [Cricsheet](https://cricsheet.org) ball-by-ball data
  for every IPL match up to the 2026 final. Nothing is invented: missing bio details show as "Not available".
- Sounds are generated in the browser (Web Audio API), so there are no audio files to license.
- Team logos and player photos are not included, because those are copyrighted. Teams appear as colour badges with their short code,
  and players as monogram portraits.

## Run it on your computer (VS Code)

You need **Node.js 20 or newer** ([nodejs.org](https://nodejs.org), LTS version).

1. Unzip the project and open the `ipl-arena` folder in VS Code (**File > Open Folder**).
2. Open a terminal in VS Code (**Terminal > New Terminal**).
3. Install everything (one time):
   ```bash
   npm install
   ```
4. Create your settings file: copy `.env.example` to `.env`, then set `ADMIN_PASSWORD` to a password you choose.
   (On Windows: `copy .env.example .env`. On Mac or Linux: `cp .env.example .env`.)
5. Start the app:
   ```bash
   npm run dev
   ```
6. Open **http://localhost:5173** in your browser.

Leave the terminal running while you play. Press `Ctrl + C` in the terminal to stop.

### Play with friends on the same Wi-Fi
`npm run dev` also prints a **Network** address such as `http://192.168.1.20:5173`. Friends on the same Wi-Fi can
open that address. To play with friends anywhere, deploy it (see below).

### Production mode on one computer
```bash
npm run build
npm start
```
Then open http://localhost:4000. The server hosts both the website and the live auction.

## How to run an auction

1. **Admin:** go to `/admin/login` (there's an "Auctioneer login" link on the home page). Log in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`.
2. **Create a room.** You get a 6-character code. Share it.
3. **Friends** create an account, enter the code on the home page and pick a franchise. Each team can have only one owner.
4. In the lobby the admin sets the countdown (6 or 10 seconds), bid increments, purse, squad limits (13 to 22 by default),
   the overseas limit and the **set order**. Each player is placed in the first set that fits them, so nobody appears twice.
5. **Start the auction.** Open a set, then bring out players one at a time (or choose a specific player).
6. Every valid bid resets the clock to the full countdown. When it reaches zero, bidding closes and the admin confirms **Sold** or **Unsold**.
   The admin can also sell early, mark unsold, skip, pause and resume.
7. When every set is done, run a **final round** to re-auction unsold and skipped players.
8. **Complete auction.** This is blocked until every team has the minimum squad. Everyone then sees the rankings, charts and awards, and can
   download the results as Excel or PDF. The admin can reopen any past auction from **Past auctions**.

Managers can press **B** to bid. Click **Turn on sound** for the countdown ticks, the final-3-seconds buzz, bid chimes and the hammer.

## Rules the server enforces

- Only the admin account can run auctions or reach admin pages. It is set from `.env` and cannot be created through the website.
- Bids are checked on the server: right amount, enough purse (keeping enough to fill the minimum squad), squad not full,
  overseas limit, and not already the highest bidder. If two bids arrive together, only one is accepted.
- The countdown runs on the server. Browsers only display it, using a measured clock offset so everyone sees the same time.
- A player can only be sold once, to one team. Purses can only change through accepted sales.
- If someone's internet drops, they reconnect automatically and get the current state back.

## How the squad scores work

Each player gets a batting and a bowling rating from their IPL 2024, 2025 and 2026 numbers (2026 counts 50%, 2025 30%, 2024 20%).
Batting uses runs per innings, strike rate and average. Bowling uses wickets per match, economy and average. A consistency
measure counts the share of matches with a useful contribution. Team score out of 100:

| Part | Weight | What it measures |
|---|---|---|
| Batting | 30% | best 7 batting ratings, compared with the best possible from the player pool |
| Bowling | 30% | best 6 bowling ratings, compared the same way |
| All-rounders | 15% | best 3 players rated 25+ with both bat and ball |
| Balance | 25% | keeper and backup keeper, 5+ batters, 3 pace and 2 spin options, 4+ overseas, depth, regular players |

Money spent plays no part in the score. Code: `server/src/lib/ratings.js` and `server/src/analytics.js`.
*Historical IPL performance does not guarantee future match results.*

## Updating the player data

`server/data/players.json` is generated. To refresh it after a new IPL season:

1. Download `ipl_json.zip` from https://cricsheet.org/downloads/ and unzip it.
2. Add any new players to `scripts/player-bios.txt` (name as written in the scorecards, plus bio details).
3. Update `RATING_SEASONS` and `SEASON_WEIGHTS` in `server/src/lib/ratings.js` to the latest three seasons.
4. Run `npm run build:players -- <path-to-unzipped-folder>`.
5. In the admin dashboard, open **Player database** and choose **Reset to bundled data**.

Admins can also edit bio details and base prices, add players and import players as JSON from the dashboard.

## Tests

```bash
npm test
```
This runs a full auction over real connections. It covers logins, room codes, team locking, simultaneous bids, timer reset and expiry,
sold, unsold, skip and pause, purse and overseas limits, set order, completion, history and the Excel export.

## Deploying online (later)

The live auction needs a server that **stays running** and holds one clock per room. Vercel's free plan closes live connections every
5 minutes, so the simplest setup is:

- **Server + website on Render** (or Railway or Fly.io): one Node web service.
  Build command `npm install && npm run build`, start command `npm start`.
  Set `NODE_ENV=production`, `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `MONGODB_URI`, and `CLIENT_ORIGIN` = your site address.
- **Database on MongoDB Atlas** (free M0 cluster). Allow access from anywhere (`0.0.0.0/0`) or from your host's addresses, and copy the connection string into `MONGODB_URI`.
- **Optional, website on Vercel:** deploy the `client` folder as a Vite project with `VITE_API_URL` set to the server's address,
  and add the Vercel address to the server's `CLIENT_ORIGIN`.

See `docs/DATABASE.md` for the data model.

## Project structure

```
ipl-arena/
├── client/                 React website
│   └── src/
│       ├── pages/          Landing, login, room, admin dashboard, history
│       ├── components/     Auction stage, lobby, admin desk, results, player profile
│       └── lib/            API, session, Socket.IO hook, sound engine, PDF export
├── server/
│   ├── data/players.json   Generated player database
│   ├── src/
│   │   ├── auction/        Engine (clock, bids, sets), money rules, set definitions
│   │   ├── lib/ratings.js  Player rating formulas
│   │   ├── analytics.js    Post-auction rankings
│   │   ├── auth.js         Admin and manager login, JWT
│   │   ├── routes.js       REST API
│   │   ├── socket.js       Real-time events
│   │   └── store.js        MongoDB or local-file storage
│   └── test/               End-to-end auction test
├── scripts/                Player data builder and bio sheet
└── docs/DATABASE.md        Schema
```

## Credits

Match data: [Cricsheet](https://cricsheet.org), Open Data Commons Attribution License.
IPL, franchise names and colours belong to their owners. This is a fan project for playing with friends.
