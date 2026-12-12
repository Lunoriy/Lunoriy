const privateToken = process.env.PRIVATE_GITHUB_TOKEN;
const token = privateToken || process.env.GITHUB_TOKEN;
const headers = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Version": "2022-11-28",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};
const eventsEndpoint = privateToken
  ? "https://api.github.com/users/Lunoriy/events?per_page=100"
  : "https://api.github.com/users/Lunoriy/events/public?per_page=100";

if (!privateToken) {
  console.warn("PRIVATE_GITHUB_TOKEN is missing; private commits will not be included.");
}

const commits = [];
const shortMessage = (message) => {
  const firstLine = String(message || "update").split("\n")[0].trim();
  return `${Array.from(firstLine).slice(0, 10).join("")}..`;
};

for (let page = 1; page <= 10 && commits.length < 25; page += 1) {
  const eventsResponse = await fetch(`${eventsEndpoint}&page=${page}`, { headers });
  if (!eventsResponse.ok) throw new Error(`GitHub events failed: ${eventsResponse.status}`);
  const events = await eventsResponse.json();
  if (!Array.isArray(events)) throw new Error("GitHub events returned an invalid response.");
  if (events.length === 0) break;

  for (const event of events) {
    if (commits.length >= 25) break;
    if (event.type !== "PushEvent") continue;

    const before = event.payload?.before;
    const head = event.payload?.head;
    const repoName = event.repo?.name;
    if (!before || !head || !repoName) {
      console.warn("A push event is missing commit range data and was skipped.");
      continue;
    }

    const isPrivate = event.public === false;
    const isNewBranch = /^0+$/.test(before);
    const comparePath = isNewBranch
      ? `https://api.github.com/repos/${repoName}/commits/${head}`
      : `https://api.github.com/repos/${repoName}/compare/${before}...${head}`;
    const compareResponse = await fetch(comparePath, { headers });
    if (!compareResponse.ok) {
      throw new Error(`Commit lookup failed: ${compareResponse.status}`);
    }
    const comparison = await compareResponse.json();
    const pushedCommits = isNewBranch
      ? [comparison]
      : comparison.commits;
    if (!Array.isArray(pushedCommits)) {
      throw new Error("GitHub commit comparison returned an invalid response.");
    }

    const repoLabel = isPrivate ? "private" : repoName.replace(/^Lunoriy\//, "");
    for (const commit of [...pushedCommits].reverse()) {
      commits.push(`${repoLabel}  /  ${shortMessage(commit.commit?.message)}`);
      if (commits.length >= 25) break;
    }
  }
}

const tickerItems = privateToken
  ? commits
  : ["private commits: add PRIVATE_GITHUB_TOKEN", ...commits];
if (!tickerItems.length) tickerItems.push("no recent commits");
const escapeXml = (value) => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;");
const items = tickerItems.map(escapeXml).join("     ·     ");
const sequence = `${items}     ·     `;
const repeated = `${sequence}${items}     ·     `;
const sequenceWidth = Math.ceil(Array.from(sequence).length * 7.8);
const duration = Math.max(36, sequenceWidth / 30).toFixed(1);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="60" viewBox="0 0 760 60" role="img" aria-label="Latest ${commits.length} GitHub commits">
  <animate attributeName="opacity" from="0" to="1" begin="0s" dur="1.8s" fill="freeze"/>
  <defs>
    <clipPath id="clip"><rect width="760" height="60" rx="0"/></clipPath>
    <style>
      .ticker { fill: #ffffff; }
      .ticker-label { fill: #8c8c8c; font: 10px ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing: 1.5px; }
      @media (prefers-color-scheme: light) {
        .ticker { fill: #393c40; }
        .ticker-label { fill: #6b7076; }
      }
    </style>
  </defs>
  <text class="ticker-label" x="0" y="14">LATEST ${commits.length} COMMITS</text>
  <g clip-path="url(#clip)">
    <g>
      <animateTransform attributeName="transform" type="translate" from="0 0" to="-${sequenceWidth} 0" dur="${duration}s" repeatCount="indefinite"/>
      <text class="ticker" x="0" y="46" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" letter-spacing="0.4">
      <animate attributeName="opacity" from="0" to="1" begin="0s" dur="1.8s" fill="freeze"/>
      ${repeated.trimEnd()}
      </text>
    </g>
  </g>
</svg>`;

await import("node:fs/promises").then(({ mkdir, writeFile }) =>
  mkdir("assets", { recursive: true }).then(() => writeFile("assets/commit-ticker-25.svg", svg))
);
