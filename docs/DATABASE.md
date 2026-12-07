# IPL ARENA database schema

The server stores data in MongoDB when `MONGODB_URI` is set, and in JSON files under
`server/.data/` otherwise. Both use the same collections and document shapes.
Money is always whole **lakh** (1 crore = 100 lakh).

## `admins`
Exactly one document, `_id: "super-admin"`. Created from `ADMIN_USERNAME` / `ADMIN_PASSWORD`
when the server starts. No API can create a second admin.

| field | type | notes |
|---|---|---|
| `_id` | string | always `super-admin` |
| `username` | string | lower-case |
| `passwordHash` | string | bcrypt, cost 12 |
| `updatedAt` | ISO date | |

## `users` (team managers)
| field | type | notes |
|---|---|---|
| `_id` | string (UUID) | |
| `username` / `usernameLower` | string | unique index on `usernameLower` |
| `displayName` | string | shown in rooms |
| `passwordHash` | string | bcrypt, cost 10 |
| `role` | `"manager"` | |
| `createdAt` | ISO date | |

## `players`
Seeded from `server/data/players.json` (built by `scripts/build-players.mjs` from Cricsheet data).
The admin can edit bio fields and base price. Statistics are read-only.

| field | type | notes |
|---|---|---|
| `_id` | string | Cricsheet person id (or `custom-…` for admin-added players) |
| `name`, `nationality`, `dateOfBirth`, `age` | | `null` when not available |
| `overseas`, `capped` | boolean | |
| `category` | string | Capped Indian, Uncapped Indian, Overseas |
| `role`, `roleCode` | string | BAT, BOWL, AR, WK |
| `battingStyle`, `bowlingStyle`, `bowlingType` | string | `bowlingType` is `pace`, `spin` or `null` |
| `basePrice` | number (lakh) | |
| `iplExperience` | `{ matches, seasons, firstSeason, lastSeason }` | all IPL seasons |
| `previousTeams` | string[] | in the order first played |
| `stats.career` | season-shaped object | all IPL seasons combined |
| `stats.seasons["2024"|"2025"|"2026"]` | `{ matches, usefulMatches, teams, bat{…}, bowl{…}, field{…} }` | missing season = did not play |
| `rating` | `{ batting, bowling, allRound, consistency, overall, recentMatches, limitedData }` | see `server/src/lib/ratings.js` |

## `rooms` (active auctions)
One document per room, `_id` = room code. Saved after every change so a server restart
can restore it (any player mid-bidding is paused on restart).

| field | notes |
|---|---|
| `code`, `name`, `status` | status: `lobby`, `live`, `completed` |
| `config` | `timerSeconds` (6 or 10), `incrementMode` (`ipl`/`fixed`), `fixedIncrement`, `purse`, `teamPurses`, `minSquad`, `maxSquad`, `maxOverseas`, `minPlayerPrice`, `setOrder`, `includedSets` |
| `participants` | map userId → `{ name, teamCode, online, joinedAt, lastSeen }` |
| `teams` | map team code → `{ ownerId, ownerName, startPurse, purse, players: [{ playerId, price, overseas, roleCode }] }` |
| `pool` | map playerId → `{ setId, status: pending/sold/unsold/skipped, soldTo, price }`. A player appears once. |
| `lot` | the player on stage: `{ playerId, basePrice, currentBid, leader, bids[], phase: bidding/closed, endsAt, remainingMs }` |
| `currentSet`, `completedSets`, `finalRounds`, `paused` | auction progress |
| `bidLog`, `events`, `chat`, `lastResult` | history shown in the room |
| `historyId` | set when the auction completes |

## `auctions` (permanent history)
Written once when an auction completes, never changed afterwards. Separate from `rooms`,
so deleting a room keeps its results.

| field | notes |
|---|---|
| `_id` | `<roomCode>-<timestamp>` |
| `roomCode`, `roomName`, `createdAt`, `startedAt`, `completedAt`, `config` | |
| `participants` | `[{ userId, name, teamCode }]` |
| `teams` | `[{ code, name, ownerName, startPurse, purseLeft, spent, players[] }]` |
| `sold`, `unsold` | player lists with prices |
| `totalBids`, `bidLog`, `events` | full audit trail |
| `analysis` | rankings, scores, awards, value picks, method and disclaimer |
