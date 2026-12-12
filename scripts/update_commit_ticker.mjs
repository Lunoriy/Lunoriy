const token = process.env.GITHUB_TOKEN;
const headers = token
  ? { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Version": "2022-11-28" }
  : { Accept: "application/vnd.github+json", "X-GitHub-Version": "2022-11-28" };

const response = await fetch("https://api.github.com/users/Lunoriy/events/public?per_page=100", { headers });
if (!response.ok) throw new Error(`GitHub events failed: ${response.status}`);

const events = await response.json();
const commits = [];
for (const event of events) {
  if (event.type !== "PushEvent" || !event.payload?.commits) continue;
  const repo = event.repo.name.replace(/^Lunoriy\//, "");
  for (const commit of event.payload.commits) {
    const message = String(commit.message || "update").split("\n")[0].trim();
    commits.push(`${repo}  /  ${message}`);
  }
}

const unique = [...new Set(commits)].slice(0, 10);
if (!unique.length) unique.push("no recent public commits");
const escapeXml = (value) => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;");
const items = unique.map((item) => escapeXml(item.slice(0, 72))).join("     ·     ");
const repeated = `${items}     ·     ${items}`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="48" viewBox="0 0 760 48" role="img" aria-label="Recent GitHub commits">
  <defs>
    <clipPath id="clip"><rect width="760" height="48" rx="0"/></clipPath>
  </defs>
  <rect width="760" height="48" fill="#121212"/>
  <rect x="0" y="0" width="760" height="1" fill="#2b2b2b"/>
  <rect x="0" y="47" width="760" height="1" fill="#2b2b2b"/>
  <g clip-path="url(#clip)">
    <text y="31" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" letter-spacing="0.4">
      <animate attributeName="x" from="760" to="-760" dur="24s" repeatCount="indefinite"/>
      ${repeated}
    </text>
  </g>
</svg>`;

await import("node:fs/promises").then(({ mkdir, writeFile }) =>
  mkdir("assets", { recursive: true }).then(() => writeFile("assets/commit-ticker.svg", svg))
);
