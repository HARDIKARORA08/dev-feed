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

The feed takes turns between three lists, so each fills a third of the places:

1. **For you.** What fits you best, from any year.
2. **Must learn.** The base topics that every developer should know, such as TCP/IP, hash tables and database indexes. `server/collection/must-learn.json` lists 106 of them. Most are for everyone, and the rest only show up when you picked their field. The feed shows the best article or video for each. Once you open it, or ask for less of it, that topic is covered and the next one takes its place.
3. **New.** What came out in the last 30 days. Names that are suddenly in the headlines, found by the News page, move one item each to the front, even outside your topics.

Must learn and New are also filters above the feed. When a list runs out, the others fill its places. The code is in `server/recommendations/`: `rank-items.js` and `must-learn.js`.

For you and New score each item on these parts. New gives more weight to quality and freshness, and less to behaviour:

| Part | Weight | What it measures |
| --- | --- | --- |
| Relevance | 0.28 | Match with the topics you know or are learning, and topics close to them |
| Quality | 0.26 | Whether other people vouched for the item: see below |
| Behaviour | 0.24 | What you opened, finished, saved, noted, or rated. It fades with a half-life of 45 days |
| Depth | 0.09 | How close the item is to the depth you asked for. In topics you know, beginner pieces lose more |
| Freshness | 0.08 | Deep items age more slowly than news. Items from the collection don't age |
| Exploration | 0.05 | A small daily shuffle that favours topics it knows little about |

**Quality** (`estimate-quality.js`) comes from votes on Hacker News, reactions on DEV, or the source itself for blogs and channels that were picked by hand. Items below a minimum stay out of the feed. That holds back most DEV posts and all new arXiv papers, which still show under Papers.

**The collection** (`server/collection/`) holds about 1,750 videos and articles that Hacker News kept coming back to over the years. The must-learn items are part of it. You can turn the collection off in Settings, like any other source, and the must-learn list goes with it.

Items you keep scrolling past sink. A last pass spreads out sources and topics. Topics and depth are worked out from words in the title, summary and tags (`server/recommendations/detect-topics.js`), so there is no model or API key involved while the app runs.

## How the News page works

The News page shows what happened today, this week or this month. The code is in `server/news/`.

1. **Sources.** `server/sources/news-source-list.js` lists the newsrooms, developer and security sites, AI labs, Hacker News and new GitHub projects. The blogs from the main feed count too. General newsrooms are checked first, so that only tech stories pass (`is-tech-news.js`).
2. **One story, once.** `group-stories.js` puts articles about the same event together and shows who else covered it.
3. **Order.** `rank-stories.js` weighs how big a story is (0.38), how well it matches your topics (0.36), what you opened and rated before (0.14), and how new it is (0.12). Big stories outside your topics still get through.
4. **Buzzing.** `find-buzz.js` compares headlines with the month before the period and picks up to four names or phrases that are suddenly on several sites. Today's page shows the buzz of the week, because one day has too few headlines. It prefers ones outside your topics.

News stays out of the main feed, and is deleted after 70 days unless you saved, opened or noted it.

## How search works

The field at the top of every page searches titles, summaries, authors, sources and topics. Press `/` to jump to it. A panel shows the best matches while you type, and Enter opens the full results. The code is in `server/search/`.

1. **Your collection first.** `match-query.js` wants every word to match. The name of a topic, such as "distributed systems", also finds items about it that never use those words. The order comes from where the words are, then quality, your topics and age.
2. **Then further.** Pressing Enter also sends the words to Hacker News (articles and videos from all years) and arXiv (computer science papers), in `live-search.js`. Nothing about you is sent. The same words are looked up at most once an hour.
3. **What it finds stays out of the feed.** You can save, note and rate it like anything else. Results more than 400 days old are deleted 30 days after the last search that found them, unless you did.

There is no search of YouTube itself, because that needs an API key. Videos come from your channels, the collection and Hacker News.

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
| `server/routes/` | What each API address does: accounts, feed, news, notes, search, sources |
| `server/database/` | Tables, migrations and all queries |
| `server/news/` | The News page: grouping, ranking and buzz |
| `server/recommendations/` | Topics, depth, ranking and deep dives |
| `server/search/` | Search: matching, order and the live sites |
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
