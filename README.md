# Dev Daily

A customised dev feed for me to check on topics of my interest. It collects tech articles, blogs, videos, reels and papers, and learns which ones to put first. Every account also has notes and a scratchpad.

## Run it

You need Node 22.13 or newer. There is nothing to install.

```
npm start
```

Open http://127.0.0.1:4321, create an account and pick your background. The first items arrive within a minute.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the server and restarts it when a file changes |
| `npm test` | Runs the tests |
| `npm run check-sources` | Reads every source once and lists which ones work |
| `npm run copy-to-postgres` | Copies your data into a PostgreSQL database |

Settings are environment variables:

| Name | Default | Meaning |
| --- | --- | --- |
| `PORT` | `4321` | Port to listen on |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` to accept other devices |
| `DB_PATH` | `data/devdaily.db` | The SQLite file with all accounts, notes and items |
| `DATABASE_URL` | not set | A `postgres://` address. When set, the app uses PostgreSQL instead of SQLite |
| `ALLOW_SIGNUP` | `true` | Set to `false` to stop new accounts after the first one |
| `SECURE_COOKIE` | `false` | Set to `true` when the app is served over HTTPS |

## How the feed is ranked

The code is in `server/recommendations/rank-items.js`. Each item gets a score from these parts:

| Part | Weight | What it measures |
| --- | --- | --- |
| Relevance | 0.28 | Match with the topics you know or are learning, and topics close to them |
| Quality | 0.26 | Whether other people vouched for the item: see below |
| Behaviour | 0.24 | What you opened, finished, saved, noted, or rated. It fades with a half-life of 45 days |
| Depth | 0.09 | How close the item is to the depth you asked for. In topics you know, beginner pieces lose more |
| Freshness | 0.08 | Deep items age more slowly than news. Items from the collection don't age |
| Exploration | 0.05 | A small daily shuffle that favours topics it knows little about |

**Quality** (`estimate-quality.js`) comes from votes on Hacker News, reactions on DEV, or the source itself for blogs and channels that were picked by hand. Items below a minimum stay out of the feed. That holds back most DEV posts and all new arXiv papers, which still show under Papers.

**The collection** (`server/collection/`) holds about 1,600 videos and articles that Hacker News kept coming back to over the years. They fill two of every three places, and something new takes the third. You can turn the collection off in Settings, like any other source.

Items you keep scrolling past sink. A last pass spreads out sources and topics. Topics and depth are worked out from words in the title, summary and tags (`server/recommendations/detect-topics.js`), so there is no model or API key involved while the app runs.

## Moving to PostgreSQL

The app uses SQLite, a relational database in one file. The same SQL runs on PostgreSQL, so moving takes three steps:

1. Run `npm install pg`.
2. Stop the app, then run `DATABASE_URL=postgres://user:password@host/name npm run copy-to-postgres` with the address of an empty database.
3. Start the app with the same `DATABASE_URL`.

All SQL is in `server/database/`. To change a table, add a step to the end of `migrations.js`. Both databases apply new steps when the app starts. To run the API tests on PostgreSQL, set `TEST_DATABASE_URL` to a database that may be emptied.

## Where things are

| Folder | What is there |
| --- | --- |
| `server/start.js` | Starts everything |
| `server/routes/` | What each API address does: accounts, feed, notes, sources |
| `server/database/` | Tables, migrations and all queries |
| `server/recommendations/` | Topics, depth, ranking and deep dives |
| `server/sources/` | The list of sources, how each kind is read, and the half-hourly refresh |
| `server/accounts/` | Passwords and sessions |
| `client/scripts/pages/` | One file for each page |
| `client/scripts/components/` | Parts that pages share, such as `content-item.js`, `layout-toggle.js` and `notes-panel.js` |
| `client/styles/` | Styles. `content-items.css` holds both the list and the tile layout |
| `scripts/` | Commands you run by hand |
| `tests/` | Automated tests |

To add your own video player, start with the `file` provider in `client/scripts/components/video-player.js`.

## Known limits

- Reels are YouTube Shorts. Instagram and TikTok have no public feed to read.
- The feed is English only (`server/sources/detect-english.js`).
- Passwords can't be reset yet, because accounts have no email address.
