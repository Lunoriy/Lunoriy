import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { color, text } from "./show.mjs";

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

const chartLeft = 60;
const chartRight = 1340;
const chartTop = 70;
const chartBottom = 370;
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
  monthLabels.push({ x, month });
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
    y: chartBottom - value / maximumActivity * (chartHeight - 20),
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
// the first month is only a rest, its name would run into the next one
const monthText = monthLabels
  .filter(({ x }, index) => index === monthLabels.length - 1 || monthLabels[index + 1].x - x > 80)
  .map(({ x, month }) => text(month, x, chartBottom + 40, 25, color.gray)).join("\n");

const activitySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="424" viewBox="0 0 1400 424" role="img" aria-label="Cumulative GitHub activity, ${graphTotal} contributions in the last three months">
  <defs>
    <linearGradient id="stroke" gradientUnits="userSpaceOnUse" x1="${chartLeft}" y1="0" x2="${chartRight}" y2="0"><stop offset=".55" stop-color="${color.blue}"/><stop offset=".78" stop-color="${color.violet}"/><stop offset="1" stop-color="${color.red}"/></linearGradient>
  </defs>
  ${text("Last three months", chartLeft, 34, 29, color.gray, { track: 0.8 })}
  ${text(`${graphTotal.toLocaleString("en-US")} contributions`, chartRight, 34, 29, color.red, { anchor: "end", track: 0.8 })}
${monthText}
  <path d="M${chartLeft} ${chartBottom}H${chartRight}" stroke="${color.gray}" stroke-opacity=".4" stroke-width="2"/>
  <path d="${areaPath}" fill="url(#stroke)" opacity=".22"/>
  <path d="${linePath}" fill="none" stroke="url(#stroke)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${pathLength}">
    <animate attributeName="stroke-dashoffset" from="${pathLength}" to="0" dur="4s" calcMode="spline" keyTimes="0;1" keySplines=".4 0 .2 1"/>
  </path>
  <circle cx="${chartRight}" cy="${points.at(-1).y.toFixed(2)}" r="10" fill="${color.red}"><animate attributeName="r" values="10;14;10" dur="2.4s" repeatCount="indefinite"/></circle>
</svg>`;

const formatDays = (days) => `${days} day${days === 1 ? "" : "s"}`;
const metrics = [
  { label: "contributions this year", value: total.toLocaleString("en-US"), fill: color.violet },
  { label: "days in a row", value: String(currentStreak), fill: color.red },
  { label: "longest streak in days", value: String(longestStreak), fill: color.blue },
];
const metricSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="230" viewBox="0 0 1400 230" role="img" aria-label="${total} contributions, current streak ${formatDays(currentStreak)}, longest streak ${formatDays(longestStreak)}">
${metrics.map(({ label, value, fill }, index) => {
  const x = [60, 700, 1340][index];
  const anchor = ["start", "middle", "end"][index];
  return `  ${text(value, x, 138, 140, fill, { anchor })}${text(label, x, 194, 29, color.gray, { anchor, track: 0.8 })}`;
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
