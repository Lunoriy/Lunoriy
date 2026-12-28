import { color, line, text } from "./show.mjs";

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
      commits.push([repoLabel, shortMessage(commit.commit?.message)]);
      if (commits.length >= 25) break;
    }
  }
}

const tickerItems = privateToken
  ? commits
  : [["private commits", "add PRIVATE_GITHUB_TOKEN"], ...commits];
if (!tickerItems.length) tickerItems.push(["no recent commits", ""]);
const shades = [color.violet, color.red, color.blue, color.orange, color.pink];
const shadeOf = new Map();
for (const [repo] of tickerItems) if (!shadeOf.has(repo)) shadeOf.set(repo, shades[shadeOf.size % shades.length]);
const track = line(tickerItems.flatMap(([repo, message]) => [[`${repo}  `, shadeOf.get(repo)], [`${message}      `, color.gray]]), 82, 27);
const copies = Math.ceil(1400 / track.width) + 1;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="104" viewBox="0 0 1400 104" role="img" aria-label="Latest ${commits.length} GitHub commits">
  <defs>${track.defs}<g id="track">${track.body}</g></defs>
  ${text(`Latest ${commits.length} commits`, 60, 28, 25, color.gray, { track: 0.8 })}
  <g>
    <animateTransform attributeName="transform" type="translate" from="0 0" to="${(-track.width).toFixed(1)} 0" dur="${Math.max(36, track.width / 55).toFixed(1)}s" repeatCount="indefinite"/>
    ${Array.from({ length: copies }, (_, i) => `<use href="#track" x="${(60 + i * track.width).toFixed(1)}"/>`).join("")}
  </g>
</svg>`;

await import("node:fs/promises").then(({ mkdir, writeFile }) =>
  mkdir("assets", { recursive: true }).then(() => writeFile("assets/commit-ticker-25.svg", svg))
);
