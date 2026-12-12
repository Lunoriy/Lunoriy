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
const firstDate = dateValue(cells[0].date);
const firstSunday = firstDate - new Date(firstDate).getUTCDay() * dayMs;
const weeks = Math.floor((dateValue(cells.at(-1).date) - firstSunday) / (7 * dayMs)) + 1;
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

const graphX = 37;
const graphY = 38;
const cellSize = 10;
const cellGap = 3;
const cellStep = cellSize + cellGap;
const monthLabels = new Map();
const graphCells = cells.map(({ date, level }, index) => {
  const timestamp = dateValue(date);
  const week = Math.floor((timestamp - firstSunday) / (7 * dayMs));
  const row = new Date(timestamp).getUTCDay();
  const monthKey = date.slice(0, 7);
  if (!monthLabels.has(monthKey)) monthLabels.set(monthKey, { date, week });

  const x = graphX + week * cellStep;
  const y = graphY + row * cellStep;
  const delay = (index * 0.018).toFixed(3);
  return `  <g opacity="0"><animate attributeName="opacity" from="0" to="1" begin="${delay}s" dur="0.28s" fill="freeze"/><rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2" class="level-${level}"/></g>`;
}).join("\n");

const monthText = [...monthLabels.values()].map(({ date, week }) => {
  const month = new Date(`${date}T00:00:00Z`).toLocaleString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
  return `  <text x="${graphX + week * cellStep}" y="20" class="label">${month}</text>`;
}).join("\n");

const activitySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="140" viewBox="0 0 760 140" role="img" aria-label="GitHub contributions in the last year">
  <style>
    .label { fill: #8c8c8c; font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .level-0 { fill: #16191d; }
    .level-1 { fill: #393c40; }
    .level-2 { fill: #6a6e73; }
    .level-3 { fill: #a7aaae; }
    .level-4 { fill: #ffffff; }
    @media (prefers-color-scheme: light) {
      .label { fill: #6b7076; }
      .level-0 { fill: #ebedf0; }
      .level-1 { fill: #c6cbd1; }
      .level-2 { fill: #8c929a; }
      .level-3 { fill: #595f68; }
      .level-4 { fill: #24292f; }
    }
  </style>
  <text x="0" y="20" class="label">${total.toLocaleString("en-US")} contributions / last year</text>
${monthText}
${graphCells}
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
