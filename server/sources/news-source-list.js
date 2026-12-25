// Where the News page looks, on top of the blogs in source-list.js.
// 'news' only writes about tech. 'generalnews' also covers other things, so its stories are checked first.
// Neither goes into the main feed, unless another source carries the same story.
const tech = (ref, title, ...hints) => ({ type: 'news', ref, title, depth: 0.5, hints });
const general = (ref, title) => ({ type: 'generalnews', ref, title, depth: 0.4, hints: [] });

export const NEWS_SOURCES = [
  // What developers are voting for. "before" is the month before last month, to tell what is new talk.
  { type: 'hnnews', ref: 'day', title: 'Hacker News: today', depth: 0.5, hints: [] },
  { type: 'hnnews', ref: 'week', title: 'Hacker News: this week', depth: 0.5, hints: [] },
  { type: 'hnnews', ref: 'month', title: 'Hacker News: this month', depth: 0.5, hints: [] },
  { type: 'hnnews', ref: 'before', title: 'Hacker News: the month before', depth: 0.5, hints: [] },
  { type: 'newprojects', ref: 'week', title: 'GitHub: new projects taking off', depth: 0.5, hints: [] },

  // Newsrooms
  general('https://techcrunch.com/feed/', 'TechCrunch'),
  general('https://feeds.arstechnica.com/arstechnica/index', 'Ars Technica'),
  general('https://www.theverge.com/rss/index.xml', 'The Verge'),
  general('https://www.wired.com/feed/rss', 'Wired'),
  general('https://www.engadget.com/rss.xml', 'Engadget'),
  general('https://www.technologyreview.com/feed/', 'MIT Technology Review'),
  general('https://www.theguardian.com/uk/technology/rss', 'The Guardian: Technology'),
  general('https://feeds.bbci.co.uk/news/technology/rss.xml', 'BBC: Technology'),
  general('https://www.404media.co/rss/', '404 Media'),
  general('https://spectrum.ieee.org/feeds/feed.rss', 'IEEE Spectrum'),
  tech('https://www.theregister.com/headlines.atom', 'The Register'),
  tech('https://venturebeat.com/feed/', 'VentureBeat'),
  tech('https://www.tomshardware.com/feeds/all', 'Tom’s Hardware', 'hardware'),

  // Developers, infrastructure and open source
  tech('https://thenewstack.io/feed/', 'The New Stack'),
  tech('https://lwn.net/headlines/rss', 'LWN', 'systems'),
  tech('https://www.phoronix.com/rss.php', 'Phoronix', 'systems'),
  tech('https://github.blog/feed/', 'GitHub Blog'),
  tech('https://aws.amazon.com/blogs/aws/feed/', 'AWS News Blog', 'cloud'),
  tech('https://devblogs.microsoft.com/feed/', 'Microsoft Developer Blogs'),
  tech('https://kubernetes.io/feed.xml', 'Kubernetes Blog', 'kubernetes'),
  tech('https://nodejs.org/en/feed/blog.xml', 'Node.js Blog', 'javascript'),
  tech('https://blog.rust-lang.org/feed.xml', 'Rust Blog', 'rust'),
  tech('https://go.dev/blog/feed.atom', 'Go Blog', 'go'),
  tech('https://www.postgresql.org/news.rss', 'PostgreSQL News', 'postgres'),

  // Security
  tech('https://www.bleepingcomputer.com/feed/', 'BleepingComputer', 'security'),
  tech('https://feeds.feedburner.com/TheHackersNews', 'The Hacker News', 'security'),
  tech('https://krebsonsecurity.com/feed/', 'Krebs on Security', 'security'),

  // AI labs
  tech('https://openai.com/news/rss.xml', 'OpenAI', 'llm'),
  tech('https://deepmind.google/blog/rss.xml', 'Google DeepMind', 'ml'),
  tech('https://huggingface.co/blog/feed.xml', 'Hugging Face', 'ml'),
];
