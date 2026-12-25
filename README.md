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
| `npm run refresh` | Reads every source once and lists which ones work |

Settings are environment variables:

| Name | Default | Meaning |
| --- | --- | --- |
| `PORT` | `4321` | Port to listen on |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` to accept other devices |
| `DB_PATH` | `data/devdaily.db` | The SQLite file with all accounts, notes and items |
| `ALLOW_SIGNUP` | `true` | Set to `false` to stop new accounts after the first one |
| `SECURE_COOKIE` | `false` | Set to `true` when the app is served over HTTPS |

## How the feed is ranked

The code is in `src/recommend.js`. Each item gets a score from these parts:

| Part | Weight | What it measures |
| --- | --- | --- |
| Relevance | 0.34 | Match with the topics you know or are learning, and topics close to them |
| Behaviour | 0.24 | What you opened, finished, saved, noted, or rated. It fades with a half-life of 45 days |
| Depth | 0.16 | How close the item is to the depth you asked for. In topics you know, beginner pieces lose more |
| Freshness | 0.14 | Deep items age more slowly than news |
| Popularity | 0.07 | Points or views |
| Exploration | 0.05 | A small daily shuffle that favours topics it knows little about |

Items you keep scrolling past sink. A last pass spreads out sources and topics. Topics and depth are worked out from words in the title, summary and tags (`src/topics.js`), so there is no model or API key involved.

## Layout

| Path | What is there |
| --- | --- |
| `src/sources.js` | The built-in sources, and one adapter for each kind (RSS, YouTube, Hacker News, DEV, arXiv) |
| `src/topics.js` | Topics, sign-up presets, topic matching and depth scoring |
| `src/ingest.js` | Reads the sources every 30 minutes and stores items |
| `src/recommend.js` | Profile and ranking |
| `src/app.js` | Web server and API |
| `public/player.js` | Video players. YouTube is built in, and the `file` provider is the place for your own player |

## Known limits

- Reels are YouTube Shorts. Instagram and TikTok have no public feed to read.
- The feed is English only (`src/language.js`).
- Passwords can't be reset yet, because accounts have no email address.
