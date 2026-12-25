// The topic taxonomy. Each topic has the words that identify it, and where to look for more of it.
// `strong` words identify the topic alone. `weak` words only add weight.
const T = (id, name, group, strong, o = {}) => ({ id, name, group, strong, weak: o.weak || [], related: o.related || [], devto: o.devto, hn: o.hn || name, arxiv: o.arxiv });

export const TOPICS = [
  T('java', 'Java', 'Languages', ['java', 'jvm', 'openjdk', 'jdk', 'project loom', 'virtual threads', 'graalvm', 'hotspot'], { weak: ['garbage collector', 'maven', 'gradle'], related: ['spring', 'performance', 'concurrency'], devto: 'java', hn: 'Java' }),
  T('spring', 'Spring Boot', 'Backend', ['spring boot', 'spring framework', 'spring security', 'spring data', 'hibernate', 'jpa', 'springboot'], { related: ['java', 'api', 'microservices'], devto: 'springboot', hn: 'Spring Boot' }),
  T('javascript', 'JavaScript', 'Languages', ['javascript', 'ecmascript', 'node.js', 'nodejs', 'deno', 'bun', 'v8'], { weak: ['npm', 'js'], related: ['typescript', 'react', 'web'], devto: 'javascript' }),
  T('typescript', 'TypeScript', 'Languages', ['typescript', 'tsc', 'tsconfig'], { related: ['javascript', 'react'], devto: 'typescript' }),
  T('python', 'Python', 'Languages', ['python', 'cpython', 'django', 'fastapi', 'numpy', 'pypi'], { weak: ['pandas', 'flask'], related: ['ml'], devto: 'python' }),
  T('go', 'Go', 'Languages', ['golang', 'goroutine', 'goroutines', 'go 1.\\d+', 'in go', 'go compiler', 'go runtime'], { related: ['concurrency', 'distributed'], devto: 'go', hn: 'golang' }),
  T('rust', 'Rust', 'Languages', ['rust', 'rustc', 'borrow checker', 'tokio', 'rustlang'], { weak: ['cargo'], related: ['systems', 'performance'], devto: 'rust' }),
  T('cpp', 'C and C++', 'Languages', ['c\\+\\+', 'clang', 'gcc', 'libstdc\\+\\+', 'c\\+\\+2\\d', 'undefined behavior', 'in c'], { related: ['systems', 'performance'], devto: 'cpp', hn: 'C++' }),
  T('react', 'React', 'Frontend', ['react', 'reactjs', 'next.js', 'nextjs', 'react server components', 'react compiler', 'react hooks'], { weak: ['jsx', 'redux'], related: ['javascript', 'typescript', 'web'], devto: 'react', hn: 'React' }),
  T('web', 'Web platform', 'Frontend', ['css', 'html', 'webassembly', 'wasm', 'web platform', 'frontend', 'front-end', 'web components', 'service worker', 'core web vitals', 'webgpu', 'chromium', 'firefox', 'webkit'], { weak: ['browser', 'dom', 'web'], related: ['javascript', 'react'], devto: 'webdev', hn: 'CSS' }),
  T('databases', 'Databases', 'Data', ['database', 'databases', 'sql', 'mysql', 'sqlite', 'mongodb', 'b-tree', 'lsm', 'query planner', 'duckdb', 'clickhouse', 'dynamodb', 'cassandra', 'transaction isolation', 'mvcc'], { weak: ['index', 'query', 'transactions', 'schema'], related: ['postgres', 'distributed', 'storage'], devto: 'database', hn: 'database', arxiv: 'cs.DB' }),
  T('postgres', 'PostgreSQL', 'Data', ['postgres', 'postgresql', 'pgvector', 'psql', 'autovacuum', 'pgbouncer'], { related: ['databases'], devto: 'postgres', hn: 'Postgres' }),
  T('storage', 'Caching and storage', 'Data', ['redis', 'valkey', 'memcached', 'object storage', 'storage engine', 'cache invalidation', 'caching', 'rocksdb', 'nvme'], { weak: ['cache', 's3', 'storage'], related: ['databases', 'performance'], devto: 'redis', hn: 'caching' }),
  T('streaming', 'Kafka and data pipelines', 'Data', ['kafka', 'flink', 'data pipeline', 'data pipelines', 'event sourcing', 'change data capture', 'cdc', 'message queue', 'rabbitmq', 'apache spark', 'airflow'], { weak: ['streaming', 'etl', 'queue'], related: ['distributed', 'microservices'], devto: 'kafka', hn: 'Kafka' }),
  T('distributed', 'Distributed systems', 'Systems', ['distributed system', 'distributed systems', 'consensus', 'raft', 'paxos', 'cap theorem', 'crdt', 'crdts', 'eventual consistency', 'replication', 'sharding', 'linearizability', 'jepsen', 'fault tolerance', 'fault-tolerant'], { weak: ['distributed', 'consistency', 'cluster', 'latency'], related: ['architecture', 'databases', 'streaming'], devto: 'distributedsystems', hn: 'distributed systems', arxiv: 'cs.DC' }),
  T('architecture', 'System design', 'Systems', ['system design', 'software architecture', 'domain-driven design', 'event-driven', 'hexagonal architecture', 'scalability', 'rate limiter', 'rate limiting', 'load balancer', 'load balancing', 'monolith'], { weak: ['architecture', 'scale', 'scaling', 'scaled', 'design'], related: ['distributed', 'microservices'], devto: 'systemdesign', hn: 'software architecture' }),
  T('microservices', 'Microservices', 'Backend', ['microservice', 'microservices', 'service mesh', 'istio', 'saga pattern', 'grpc'], { weak: ['services'], related: ['architecture', 'kubernetes', 'api'], devto: 'microservices' }),
  T('api', 'API design', 'Backend', ['rest api', 'graphql', 'openapi', 'api design', 'webhook', 'webhooks', 'idempotency', 'idempotent', 'api gateway'], { weak: ['api', 'apis', 'http', 'endpoint', 'backend'], related: ['microservices', 'security'], devto: 'api', hn: 'API' }),
  T('kubernetes', 'Kubernetes and containers', 'Platform', ['kubernetes', 'k8s', 'docker', 'containerd', 'helm chart', 'container runtime', 'ebpf'], { weak: ['container', 'containers', 'pod', 'pods'], related: ['cloud', 'devops'], devto: 'kubernetes', hn: 'Kubernetes' }),
  T('cloud', 'Cloud', 'Platform', ['aws', 'azure', 'google cloud', 'gcp', 'serverless', 'aws lambda', 'terraform', 'cloudflare workers'], { weak: ['cloud', 'ec2', 's3'], related: ['kubernetes', 'devops'], devto: 'aws', hn: 'AWS' }),
  T('devops', 'CI/CD and DevOps', 'Platform', ['devops', 'ci/cd', 'jenkins', 'github actions', 'continuous integration', 'continuous delivery', 'gitops', 'platform engineering'], { weak: ['deploy', 'deployment', 'deployments', 'pipeline', 'build'], related: ['kubernetes', 'sre'], devto: 'devops', hn: 'GitHub Actions' }),
  T('sre', 'Reliability and observability', 'Platform', ['observability', 'opentelemetry', 'prometheus', 'grafana', 'postmortem', 'post-mortem', 'incident report', 'sre', 'site reliability', 'outage', 'distributed tracing', 'chaos engineering'], { weak: ['incident', 'monitoring', 'metrics', 'logging', 'reliability'], related: ['devops', 'distributed'], devto: 'observability', hn: 'postmortem' }),
  T('security', 'Security', 'Systems', ['security', 'vulnerability', 'vulnerabilities', 'cve', 'cryptography', 'oauth', 'zero-day', 'exploit', 'supply chain attack', 'passkeys', 'jwt', 'malware', 'encryption', 'xss'], { weak: ['authentication', 'auth', 'attack', 'tls'], related: ['api', 'networking'], devto: 'security', hn: 'vulnerability', arxiv: 'cs.CR' }),
  T('networking', 'Networking', 'Systems', ['tcp', 'udp', 'quic', 'http/3', 'http/2', 'dns', 'bgp', 'networking', 'wireguard', 'congestion control', 'websocket', 'websockets'], { weak: ['network', 'packet', 'packets', 'proxy', 'latency'], related: ['systems', 'performance'], devto: 'networking', hn: 'TCP', arxiv: 'cs.NI' }),
  T('systems', 'Operating systems', 'Systems', ['linux', 'linux kernel', 'operating system', 'operating systems', 'io_uring', 'syscall', 'syscalls', 'file system', 'filesystem', 'virtual memory', 'scheduler', 'hypervisor', 'assembly', 'risc-v', 'firmware'], { weak: ['kernel', 'memory', 'cpu', 'process'], related: ['cpp', 'rust', 'performance'], devto: 'linux', hn: 'Linux kernel', arxiv: 'cs.OS' }),
  T('performance', 'Performance', 'Systems', ['performance engineering', 'profiling', 'profiler', 'flame graph', 'flamegraph', 'simd', 'cache line', 'tail latency', 'benchmark', 'benchmarks', 'zero-copy', 'memory leak'], { weak: ['performance', 'faster', 'optimization', 'optimizing', 'latency', 'throughput', 'speed'], related: ['systems', 'concurrency'], devto: 'performance', hn: 'performance' }),
  T('concurrency', 'Concurrency', 'Systems', ['concurrency', 'lock-free', 'mutex', 'race condition', 'deadlock', 'structured concurrency', 'coroutines', 'multithreading', 'async/await', 'memory model', 'data race'], { weak: ['parallel', 'async', 'threads', 'thread', 'locks'], related: ['performance', 'java', 'go'], devto: 'concurrency' }),
  T('compilers', 'Compilers and languages', 'Computer science', ['compiler', 'compilers', 'llvm', 'type system', 'programming language', 'interpreter', 'parser', 'jit', 'type inference', 'static analysis', 'functional programming', 'haskell', 'ocaml', 'zig'], { weak: ['syntax', 'language'], related: ['rust', 'cpp'], devto: 'compilers', hn: 'compiler', arxiv: 'cs.PL' }),
  T('algorithms', 'Algorithms', 'Computer science', ['algorithm', 'algorithms', 'data structure', 'data structures', 'dynamic programming', 'hash table', 'hash map', 'bloom filter', 'leetcode', 'binary search', 'big o', 'graph theory'], { weak: ['sorting', 'tree', 'graph', 'hashing'], related: ['performance', 'databases'], devto: 'algorithms', hn: 'data structure', arxiv: 'cs.DS' }),
  T('llm', 'LLMs and AI agents', 'AI', ['llm', 'llms', 'large language model', 'large language models', 'gpt', 'chatgpt', 'claude', 'gemini', 'rag', 'retrieval-augmented', 'ai agent', 'ai agents', 'prompt engineering', 'mcp', 'model context protocol', 'openai', 'anthropic', 'agentic', 'fine-tuning', 'transformer', 'transformers', 'coding agent', 'coding agents'], { weak: ['ai', 'agent', 'agents', 'prompt', 'inference', 'tokens'], related: ['ml'], devto: 'llm', hn: 'LLM', arxiv: 'cs.CL' }),
  T('ml', 'Machine learning', 'AI', ['machine learning', 'deep learning', 'neural network', 'neural networks', 'pytorch', 'tensorflow', 'reinforcement learning', 'embeddings', 'diffusion model', 'computer vision', 'gradient descent', 'recommender system', 'recommendation system'], { weak: ['training', 'model', 'models', 'ai', 'dataset'], related: ['llm', 'python'], devto: 'machinelearning', hn: 'machine learning', arxiv: 'cs.LG' }),
  T('mobile', 'Mobile', 'Frontend', ['android', 'ios', 'swift', 'swiftui', 'kotlin', 'flutter', 'react native', 'jetpack compose'], { weak: ['mobile', 'app'], related: ['react', 'java'], devto: 'mobile', hn: 'Android' }),
  T('testing', 'Testing and code quality', 'Practice', ['unit test', 'unit tests', 'unit testing', 'tdd', 'test-driven', 'property-based testing', 'fuzzing', 'code review', 'refactoring', 'clean code', 'technical debt', 'tech debt', 'integration tests'], { weak: ['test', 'tests', 'testing', 'bug', 'bugs', 'debugging'], related: ['devops'], devto: 'testing', hn: 'software testing', arxiv: 'cs.SE' }),
  T('career', 'Engineering craft', 'Practice', ['staff engineer', 'engineering manager', 'software engineer', 'software engineering', 'engineering culture', 'open source', 'developer productivity', 'technical writing', 'career'], { weak: ['engineering', 'team', 'teams', 'developer', 'developers'], related: ['testing', 'architecture'], devto: 'career', hn: 'software engineering' }),
];

export const TOPIC = new Map(TOPICS.map((t) => [t.id, t]));

// Ready-made backgrounds offered at sign-up.
export const PRESETS = [
  { id: 'java-fullstack', name: 'Java backend and React', know: ['java', 'spring', 'react', 'javascript', 'postgres', 'api'], learn: ['architecture', 'distributed', 'devops', 'performance', 'kubernetes'] },
  { id: 'frontend', name: 'Frontend', know: ['javascript', 'typescript', 'react', 'web'], learn: ['performance', 'testing', 'api'] },
  { id: 'platform', name: 'Platform and SRE', know: ['kubernetes', 'cloud', 'devops', 'sre'], learn: ['networking', 'systems', 'distributed', 'go'] },
  { id: 'ai', name: 'AI and ML', know: ['python', 'ml'], learn: ['llm', 'algorithms', 'performance', 'streaming'] },
  { id: 'systems', name: 'Systems', know: ['cpp', 'systems', 'rust'], learn: ['compilers', 'performance', 'networking', 'databases'] },
];

const edge = (w) => `(?<![\\p{L}\\p{N}_+#])(?:${w})(?![\\p{L}\\p{N}_+#])`;
const plain = (w) => w.replace(/\./g, (m, i) => (w[i - 1] === '\\' || w[i + 1] === '\\' ? m : '\\.'));
const matchers = TOPICS.map((t) => ({
  id: t.id,
  strong: new RegExp(edge(t.strong.map(plain).join('|')), 'giu'),
  weak: t.weak.length ? new RegExp(edge(t.weak.map(plain).join('|')), 'giu') : null,
}));
const distinct = (text, re) => new Set((text.match(re) || []).map((s) => s.toLowerCase())).size;

/** Returns {topicId: weight}, with weights from 0 to 1. Title matches count far more than body matches. */
export function classify(title, summary = '', tags = [], hints = []) {
  const tagText = tags.join(' , ');
  const out = {};
  for (const m of matchers) {
    let s = 0.7 * Math.min(2, distinct(title, m.strong)) + 0.5 * Math.min(1, distinct(tagText, m.strong)) + 0.3 * Math.min(2, distinct(summary, m.strong));
    if (m.weak) s += 0.15 * Math.min(2, distinct(title, m.weak)) + 0.05 * Math.min(2, distinct(summary, m.weak));
    // A hint means "this source is about X". Alone it is weaker than a title match.
    if (hints.includes(m.id)) s += 0.35;
    if (s >= 0.3) out[m.id] = Math.round(Math.min(1, s) * 100) / 100;
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 5));
}

const DEEP = /(?<![\p{L}])(internals?|deep[- ]dive|under the hood|how we (?:built|scaled|migrated|reduced|made|run|use)|from scratch|post-?mortem|root cause|implement(?:ing|ation)|architecture|benchmark(?:s|ing)?|formal(?:ly)?|verification|lessons (?:learned|from)|in[- ]depth|explained|anatomy|design of|building an?|trade-?offs?|debugging|reverse engineering|lecture|paper|proof|optimi[sz](?:ing|ation)|theory)(?![\p{L}])/giu;
const SHALLOW = /(?<![\p{L}])(top \d+|\d+ (?:best|tips|tools|ways|reasons|things|tricks|projects|websites)|beginners?|getting started|cheat ?sheet|in \d+ (?:minutes|seconds|min)|you should know|you need to know|must[- ]know|announc(?:ing|ement)|now available|sponsored|giveaway|hello world|roadmap|quick tip|disruption|degraded|roundup|weekly|changelog)(?![\p{L}])/giu;

/** Estimates how deep an item goes, from 0 (a quick tip) to 1 (a paper or an internals write-up). */
export function depthOf({ kind, title, summary = '', minutes = 0, sourceDepth = 0.5 }) {
  let d = sourceDepth;
  d += 0.16 * Math.min(2, distinct(title, DEEP)) + 0.04 * Math.min(2, distinct(summary, DEEP));
  d -= 0.2 * Math.min(2, distinct(title, SHALLOW));
  if (minutes) d += minutes >= 15 ? 0.15 : minutes >= 8 ? 0.08 : minutes <= 3 ? -0.12 : 0;
  if (kind === 'reel') d = Math.min(d, 0.35);
  if (kind === 'paper') d = Math.max(d, 0.85);
  return Math.round(Math.max(0.05, Math.min(1, d)) * 100) / 100;
}

const STOP = new Set('a an and are as at be been but by can could did do does for from get had has have how i if in into is it its just like made make may more most my new no not now of on one or our out over own say should so some than that the their them then there these they this those to too up us use used using very via was we were what when where which who why will with would you your show ask hn video part guide tutorial introduction learn best first real way ways work works need want know every about without after before still being also here'.split(' '));
/** The distinctive words in a text, for the learned part of the profile. */
export function terms(text) {
  const words = (text.toLowerCase().match(/[\p{L}][\p{L}\p{N}+#.-]{2,}/gu) || []).map((w) => w.replace(/[.-]+$/, '')).filter((w) => w.length > 2 && !STOP.has(w));
  return [...new Set(words)].slice(0, 24);
}
