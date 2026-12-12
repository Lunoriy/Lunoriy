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

const response = await fetch(eventsEndpoint, { headers });
if (!response.ok) throw new Error(`GitHub events failed: ${response.status}`);

const events = await response.json();
const commits = [];
const shortMessage = (message) => {
  const firstLine = String(message || "update").split("\n")[0].trim();
  return `${Array.from(firstLine).slice(0, 4).join("")}...`;
};

for (const event of events) {
  if (event.type !== "PushEvent" || !event.payload?.commits) continue;
  const isPrivate = event.public === false;
  const repo = isPrivate ? "private" : event.repo.name.replace(/^Lunoriy\//, "");
  for (const commit of [...event.payload.commits].reverse()) {
    commits.push(`${repo}  /  ${shortMessage(commit.message)}`);
  }
}

const tickerItems = privateToken
  ? commits.slice(0, 25)
  : ["private commits: add PRIVATE_GITHUB_TOKEN", ...commits.slice(0, 25)];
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
const duration = Math.max(24, sequenceWidth / 45).toFixed(1);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="48" viewBox="0 0 760 48" role="img" aria-label="Latest 25 GitHub commits">
  <defs>
    <clipPath id="clip"><rect width="760" height="48" rx="0"/></clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <text x="0" y="31" textLength="${sequenceWidth * 2}" lengthAdjust="spacing" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" letter-spacing="0.4">
      <animate attributeName="x" from="0" to="-${sequenceWidth}" dur="${duration}s" repeatCount="indefinite"/>
      ${repeated}
    </text>
  </g>
</svg>`;

await import("node:fs/promises").then(({ mkdir, writeFile }) =>
  mkdir("assets", { recursive: true }).then(() => writeFile("assets/commit-ticker.svg", svg))
);
