import { mkdir, writeFile } from "node:fs/promises";

const response = await fetch("https://github.com/users/Lunoriy/contributions");
if (!response.ok) {
  throw new Error(`GitHub contributions request failed: ${response.status}`);
}

const html = await response.text();
const totalMatch = html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1]?.match(/([\d,]+)\s*contributions/i);
const cells = Array.from(
  html.matchAll(/<td[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="([0-4])"[^>]*>/g),
  ([, date, level]) => ({ date, level: Number(level) }),
).sort((a, b) => a.date.localeCompare(b.date));

if (!totalMatch || cells.length === 0) {
  throw new Error("GitHub contribution data could not be parsed.");
}

const total = Number(totalMatch[1].replaceAll(",", ""));
const dayMs = 24 * 60 * 60 * 1000;
const dateValue = (date) => Date.parse(`${date}T00:00:00Z`);
const activeDates = new Set(cells.filter(({ level }) => level > 0).map(({ date }) => date));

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

const today = new Date();
today.setUTCHours(0, 0, 0, 0);
const todayIso = today.toISOString().slice(0, 10);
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

const chartLeft = 24;
const chartRight = 744;
const chartTop = 42;
const chartBottom = 132;
const chartHeight = chartBottom - chartTop;
const monthLabels = new Map();
const cumulativeLevels = [];
let cumulativeActivity = 0;
const levelValues = [0, 1, 2.5, 4.5, 7];
for (const [index, { date, level }] of cells.entries()) {
  cumulativeActivity += levelValues[level];
  cumulativeLevels.push(cumulativeActivity);
  const monthKey = date.slice(0, 7);
  if (!monthLabels.has(monthKey)) monthLabels.set(monthKey, index);
}

const maximumActivity = cumulativeActivity || 1;
const points = cumulativeLevels.map((value, index) => ({
  x: chartLeft + index * (chartRight - chartLeft) / (cumulativeLevels.length - 1),
  y: chartBottom - value / maximumActivity * chartHeight,
}));
const linePath = points.map(({ x, y }, index) =>
  `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`
).join(" ");
const areaPath = `${linePath} L${chartRight},${chartBottom} L${chartLeft},${chartBottom} Z`;
const pathLength = points.slice(1).reduce((length, point, index) => {
  const previous = points[index];
  return length + Math.hypot(point.x - previous.x, point.y - previous.y);
}, 0).toFixed(2);
const monthText = [...monthLabels.entries()].map(([monthKey, index]) => {
  const date = `${monthKey}-01`;
  const month = new Date(`${date}T00:00:00Z`).toLocaleString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
  const x = chartLeft + index * (chartRight - chartLeft) / (cumulativeLevels.length - 1);
  return `  <text x="${x.toFixed(2)}" y="20" class="label">${month}</text>`;
}).join("\n");

const activitySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="160" viewBox="0 0 760 160" role="img" aria-label="Animated cumulative GitHub activity graph, ${total} contributions in the last year">
  <style>
    .label { fill: #8c8c8c; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .grid { stroke: #393c40; stroke-width: 1; opacity: .3; }
    .area { fill: #8c8c8c; }
    .line { fill: none; stroke: #ffffff; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .marker { fill: #ffffff; }
    @media (prefers-color-scheme: light) {
      .label { fill: #6b7076; }
      .area { fill: #393c40; }
      .line { stroke: #393c40; }
      .marker { fill: #393c40; }
    }
  </style>
  <text x="0" y="20" class="label">CUMULATIVE ACTIVITY</text>
${monthText}
  <text x="${chartRight}" y="20" text-anchor="end" class="label">${total.toLocaleString("en-US")} contributions / year</text>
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
  { label: "CONTRIBUTIONS / YEAR", value: total.toLocaleString("en-US") },
  { label: "CURRENT STREAK", value: formatDays(currentStreak) },
  { label: "LONGEST / YEAR", value: formatDays(longestStreak) },
];
const metricSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="96" viewBox="0 0 760 96" role="img" aria-label="${total} contributions, current streak ${formatDays(currentStreak)}, longest streak ${formatDays(longestStreak)}">
  <style>
    .label { fill: #8c8c8c; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 1.4px; }
    .value { fill: #ffffff; font: 28px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .divider { stroke: #393c40; stroke-width: 1; }
    @media (prefers-color-scheme: light) {
      .label { fill: #6b7076; }
      .value { fill: #393c40; }
    }
  </style>
  <line x1="253" y1="14" x2="253" y2="82" class="divider"/>
  <line x1="507" y1="14" x2="507" y2="82" class="divider"/>
${metrics.map(({ label, value }, index) => {
  const x = 126 + index * 254;
  const delay = (index * 0.35).toFixed(2);
  return `  <g opacity="0"><animate attributeName="opacity" from="0" to="1" begin="${delay}s" dur="0.8s" fill="freeze"/><text x="${x}" y="38" text-anchor="middle" class="label">${label}</text><text x="${x}" y="72" text-anchor="middle" class="value">${value}</text></g>`;
}).join("\n")}
</svg>`;

await mkdir("assets", { recursive: true });
await Promise.all([
  writeFile("assets/profile-activity.svg", activitySvg),
  writeFile("assets/profile-streak.svg", metricSvg),
]);
