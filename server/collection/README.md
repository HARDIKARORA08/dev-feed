# The Hacker News favourites

Videos and articles that people on Hacker News kept recommending to each other, collected in December 2026.

- **Videos** (`recommended-videos.json`): YouTube videos that at least three different people linked to in comments, in at least three different months. `quality` grows with the number of months in which a comment recommended the video. That is judged by phrases such as "great talk", so it is an estimate. `quote` is one sentence from the comment at `comment`.
- **Articles** (`recommended-articles.json`): mostly pages that earned 80 or more points on Hacker News in at least two separate periods, 200 days or longer each. Topics with few of those, such as Kubernetes, are filled up with single stories that earned 200 points or more. `times` is the number of periods.

The topics of the videos were chosen from their titles by Claude and not by watching them. News, product launches and code repositories were left out of the articles. The idea comes from [HackerTube](https://hackertube.org/). None of its data is used here: everything was gathered from the public [Hacker News search API](https://hn.algolia.com/api).

## Must learn

`must-learn.json` lists the base topics that every developer should know. Claude chose them, and picked one to five items for each from the two lists above. About 155 classics were added to the lists for this, some of them with fewer than 80 points.

- `level`: 1 for the basics, 2 for what builds on them, 3 for advanced topics.
- `everyone`: shown to everybody. Without it, a topic is only for people who picked one of its `topics`.
- `items`: addresses that must also be in one of the two lists.

To add a topic, add a line here, and add its items to the lists if they aren't there yet. `npm test` checks that they match.
