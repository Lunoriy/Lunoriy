import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const token = process.env.PRIVATE_GITHUB_TOKEN;
if (!token) {
  throw new Error("PRIVATE_GITHUB_TOKEN is required to include private contribution data.");
}

const dayMs = 24 * 60 * 60 * 1000;
const today = new Date();
today.setUTCHours(0, 0, 0, 0);
const todayIso = today.toISOString().slice(0, 10);
const yearStart = new Date(Date.UTC(today.getUTCFullYear() - 1, today.getUTCMonth(), 1));
const lastDayOfYearStartMonth = new Date(Date.UTC(
  yearStart.getUTCFullYear(),
  yearStart.getUTCMonth() + 1,
  0,
)).getUTCDate();
yearStart.setUTCDate(Math.min(today.getUTCDate(), lastDayOfYearStartMonth));
const yearStartIso = yearStart.toISOString().slice(0, 10);
const graphqlQuery = `
  query ProfileContributions($from: DateTime!, $to: DateTime!) {
    viewer {
      login
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }
`;
const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    query: graphqlQuery,
    variables: {
      from: `${yearStartIso}T00:00:00Z`,
      to: new Date(today.getTime() + dayMs - 1).toISOString(),
    },
  }),
});
if (!response.ok) {
  throw new Error(`GitHub contributions request failed: ${response.status} ${response.statusText}`);
}

const payload = await response.json();
if (payload.errors?.length) {
  throw new Error(`GitHub contributions query failed: ${payload.errors.map(({ message }) => message).join("; ")}`);
}

if (payload.data?.viewer?.login?.toLowerCase() !== "lunoriy") {
  throw new Error(`GitHub token must authenticate as Lunoriy; received ${payload.data?.viewer?.login ?? "no user"}.`);
}

const calendar = payload.data.viewer.contributionsCollection?.contributionCalendar;
if (!calendar || !Number.isInteger(calendar.totalContributions)) {
  throw new Error("GitHub contribution calendar data could not be parsed.");
}

const total = calendar.totalContributions;
const cells = calendar.weeks.flatMap(({ contributionDays }) => contributionDays)
  .filter(({ date }) => date >= yearStartIso && date <= todayIso)
  .map(({ date, contributionCount }) => {
    if (!Number.isInteger(contributionCount)) {
      throw new Error(`Contribution count could not be parsed for ${date}.`);
    }
    return { date, contributions: contributionCount };
  })
  .sort((a, b) => a.date.localeCompare(b.date));

if (cells.length === 0) {
  throw new Error("GitHub contribution days could not be parsed.");
}
const calculatedTotal = cells.reduce((sum, { contributions }) => sum + contributions, 0);
if (calculatedTotal !== total) {
  throw new Error(`GitHub contribution counts do not match the calendar total (${calculatedTotal} vs ${total}).`);
}

const dateValue = (date) => Date.parse(`${date}T00:00:00Z`);
const activeDates = new Set(cells.filter(({ contributions }) => contributions > 0).map(({ date }) => date));

let longestStreak = 0;
let streak = 0;
let previousDate = null;
for (const date of activeDates) {
  if (previousDate !== null && dateValue(date) - dateValue(previousDate) === dayMs) {
    streak += 1;
  } else {
    streak = 1;
  }
  longestStreak = Math.max(longestStreak, streak);
  previousDate = date;
}

const graphStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 3, 1));
const lastDayOfStartMonth = new Date(Date.UTC(
  graphStart.getUTCFullYear(),
  graphStart.getUTCMonth() + 1,
  0,
)).getUTCDate();
graphStart.setUTCDate(Math.min(today.getUTCDate(), lastDayOfStartMonth));
const graphStartIso = graphStart.toISOString().slice(0, 10);
const graphCells = cells.filter(({ date }) => date >= graphStartIso && date <= todayIso);
const graphTotal = graphCells.reduce((sum, { contributions }) => sum + contributions, 0);
const yesterdayIso = new Date(today.getTime() - dayMs).toISOString().slice(0, 10);
let currentDate = activeDates.has(todayIso)
  ? todayIso
  : activeDates.has(yesterdayIso)
    ? yesterdayIso
    : null;
let currentStreak = 0;
while (currentDate && activeDates.has(currentDate)) {
  currentStreak += 1;
  currentDate = new Date(dateValue(currentDate) - dayMs).toISOString().slice(0, 10);
}

const chartLeft = 50;
const chartRight = 710;
const chartTop = 52;
const chartBottom = 132;
const chartHeight = chartBottom - chartTop;
const firstWeek = new Date(dateValue(graphStartIso));
firstWeek.setUTCDate(firstWeek.getUTCDate() - firstWeek.getUTCDay());
const lastWeek = new Date(today);
lastWeek.setUTCDate(lastWeek.getUTCDate() - lastWeek.getUTCDay());
const weeklyActivity = [];
for (const weekStart = new Date(firstWeek); weekStart <= lastWeek; weekStart.setUTCDate(weekStart.getUTCDate() + 7)) {
  weeklyActivity.push({
    date: weekStart.toISOString().slice(0, 10),
    contributions: 0,
  });
}
const weeklyActivityByDate = new Map(weeklyActivity.map((week, index) => [week.date, index]));
for (const { date, contributions } of graphCells) {
  const weekStart = new Date(dateValue(date));
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
  const weekIndex = weeklyActivityByDate.get(weekStart.toISOString().slice(0, 10));
  if (weekIndex !== undefined) weeklyActivity[weekIndex].contributions += contributions;
}

const monthLabels = [];
const startDate = new Date(dateValue(graphStartIso));
const monthCursor = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), 1));
while (monthCursor <= today) {
  const labelDate = monthCursor < startDate ? graphStartIso : monthCursor.toISOString().slice(0, 10);
  const month = new Date(`${labelDate}T00:00:00Z`).toLocaleString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
  const elapsedDays = (dateValue(labelDate) - dateValue(graphStartIso)) / dayMs;
  const rangeDays = (dateValue(todayIso) - dateValue(graphStartIso)) / dayMs || 1;
  const x = chartLeft + elapsedDays / rangeDays * (chartRight - chartLeft);
  monthLabels.push(`  <text x="${x.toFixed(2)}" y="40" class="label">${month}</text>`);
  monthCursor.setUTCMonth(monthCursor.getUTCMonth() + 1);
}

const weeklyLevels = [];
let cumulativeActivity = 0;
for (const week of weeklyActivity) {
  cumulativeActivity += week.contributions;
  weeklyLevels.push(cumulativeActivity);
}

const maximumActivity = cumulativeActivity || 1;
const weekStep = (chartRight - chartLeft) / weeklyLevels.length;
const points = [
  { x: chartLeft, y: chartBottom },
  ...weeklyLevels.map((value, index) => ({
    x: chartLeft + (index + 1) * weekStep,
    y: chartBottom - value / maximumActivity * (chartHeight - 12),
  })),
];
const linePath = points.map(({ x, y }, index) =>
  `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`
).join(" ");
const areaPath = `${linePath} L${chartRight},${chartBottom} L${chartLeft},${chartBottom} Z`;
const pathLength = points.slice(1).reduce((length, point, index) => {
  const previous = points[index];
  return length + Math.hypot(point.x - previous.x, point.y - previous.y);
}, 0).toFixed(2);
const monthText = monthLabels.join("\n");

const activitySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="160" viewBox="0 0 760 160" role="img" aria-label="Animated cumulative GitHub activity graph, ${graphTotal} contributions in the last three months">
  <animate attributeName="opacity" from="0" to="1" begin="0s" dur="1.8s" fill="freeze"/>
  <style>
    .label { fill: #8c8c8c; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .count { fill: #ffffff; font: 14px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .grid { stroke: #393c40; stroke-width: 1; opacity: .3; }
    .area { fill: #8c8c8c; }
    .line { fill: none; stroke: #ffffff; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .marker { fill: #ffffff; }
    @media (prefers-color-scheme: light) {
      .label { fill: #6b7076; }
      .count { fill: #393c40; }
      .area { fill: #393c40; }
      .line { stroke: #393c40; }
      .marker { fill: #393c40; }
    }
  </style>
  <text x="${chartLeft}" y="18" class="label">CUMULATIVE ACTIVITY / LAST 3 MONTHS</text>
${monthText}
  <text x="${chartRight}" y="20" text-anchor="end" class="count">${graphTotal.toLocaleString("en-US")} contributions</text>
  <line x1="${chartLeft}" y1="${chartTop}" x2="${chartRight}" y2="${chartTop}" class="grid"/>
  <line x1="${chartLeft}" y1="${(chartTop + chartBottom) / 2}" x2="${chartRight}" y2="${(chartTop + chartBottom) / 2}" class="grid"/>
  <line x1="${chartLeft}" y1="${chartBottom}" x2="${chartRight}" y2="${chartBottom}" class="grid"/>
  <path d="${areaPath}" class="area" opacity="0">
    <animate attributeName="opacity" from="0" to="0.2" begin="0.5s" dur="9s" fill="freeze"/>
  </path>
  <path d="${linePath}" class="line" stroke-dasharray="${pathLength}" stroke-dashoffset="${pathLength}">
    <animate attributeName="stroke-dashoffset" from="${pathLength}" to="0" begin="0s" dur="12s" fill="freeze"/>
    <animate attributeName="stroke-width" values="2;2.5;2" begin="12s" dur="6s" repeatCount="indefinite"/>
  </path>
  <circle r="3" class="marker" opacity="0">
    <animateMotion path="${linePath}" begin="12s" dur="26s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0;1;0.35;1" begin="12s" dur="2.8s" repeatCount="indefinite"/>
  </circle>
</svg>`;

const formatDays = (days) => `${days} day${days === 1 ? "" : "s"}`;
const metrics = [
  {
    label: "CONTRIBUTIONS / YEAR",
    value: total.toLocaleString("en-US"),
    icon: '<path d="M11 5v8c0 3 2 5 5 5h5c3 0 5 2 5 5v7"/><circle cx="11" cy="5" r="3"/><circle cx="11" cy="25" r="3"/><circle cx="26" cy="30" r="3"/>',
  },
  {
    label: "CURRENT STREAK",
    value: formatDays(currentStreak),
    icon: '<path d="M20 4c-2 7-10 9-10 18a10 10 0 0 0 20 0c0-5-3-9-8-13 0 4-2 6-4 8-2-4 0-8 2-13Z"/><path d="M20 19c-2 3-4 5-4 8a4 4 0 0 0 8 0c0-2-1-4-4-8Z"/>',
  },
  {
    label: "LONGEST / YEAR",
    value: formatDays(longestStreak),
    icon: '<rect x="7" y="8" width="26" height="24" rx="3"/><path d="M13 5v6m14-6v6M7 15h26M13 21h5m5 0h4m-14 6h5"/>',
  },
];
const metricSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="104" viewBox="0 0 760 104" role="img" aria-label="${total} contributions, current streak ${formatDays(currentStreak)}, longest streak ${formatDays(longestStreak)}">
  <animate attributeName="opacity" from="0" to="1" begin="0.2s" dur="1.8s" fill="freeze"/>
  <style>
    .label { fill: #8c8c8c; font: 9px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 1px; }
    .value { fill: #ffffff; font: 24px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .icon { fill: none; stroke: #d0d0d0; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .divider { stroke: #393c40; stroke-width: 1; }
    @media (prefers-color-scheme: light) {
      .label { fill: #6b7076; }
      .value { fill: #393c40; }
      .icon { stroke: #393c40; }
    }
  </style>
  <line x1="253" y1="16" x2="253" y2="88" class="divider"/>
  <line x1="507" y1="16" x2="507" y2="88" class="divider"/>
${metrics.map(({ label, value, icon }, index) => {
  const center = 126 + index * 254;
  const delay = (index * 0.35).toFixed(2);
  return `  <g opacity="0"><animate attributeName="opacity" from="0" to="1" begin="${delay}s" dur="0.8s" fill="freeze"/><g transform="translate(${center - 94} 34)" class="icon">${icon}</g><text x="${center + 24}" y="42" text-anchor="middle" class="label">${label}</text><text x="${center + 24}" y="72" text-anchor="middle" class="value">${value}</text></g>`;
}).join("\n")}
</svg>`;

await mkdir("assets", { recursive: true });
let readme = await readFile("README.md", "utf8");
for (const [name, svg] of [
  ["profile-streak", metricSvg],
  ["profile-activity", activitySvg],
]) {
  const source = new RegExp(`src="assets/${name}\\.svg(?:\\?v=[^"]*)?"`);
  if (!source.test(readme)) {
    throw new Error(`README does not reference assets/${name}.svg.`);
  }
  const version = createHash("sha256").update(svg).digest("hex").slice(0, 12);
  readme = readme.replace(source, `src="assets/${name}.svg?v=${version}"`);
}

await Promise.all([
  writeFile("assets/profile-activity.svg", activitySvg),
  writeFile("assets/profile-streak.svg", metricSvg),
  writeFile("README.md", readme),
]);
