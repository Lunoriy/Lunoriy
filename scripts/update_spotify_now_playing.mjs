import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const clientId = process.env.SPOTIFY_CLIENT_ID;
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
const refreshToken = process.env.SPOTIFY_REFRESH_TOKEN;

if (!clientId || !clientSecret || !refreshToken) {
  throw new Error("SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, and SPOTIFY_REFRESH_TOKEN are required.");
}

const tokenResponse = await fetch("https://accounts.spotify.com/api/token", {
  method: "POST",
  headers: {
    Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    "Content-Type": "application/x-www-form-urlencoded",
  },
  body: new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  }),
});
if (!tokenResponse.ok) {
  throw new Error(`Spotify token refresh failed: ${tokenResponse.status} ${tokenResponse.statusText}`);
}
const tokenData = await tokenResponse.json();
if (!tokenData.access_token) {
  throw new Error("Spotify token refresh response did not contain an access token.");
}

const playbackResponse = await fetch("https://api.spotify.com/v1/me/player/currently-playing", {
  headers: { Authorization: `Bearer ${tokenData.access_token}` },
});
if (playbackResponse.status !== 204 && !playbackResponse.ok) {
  throw new Error(`Spotify currently-playing request failed: ${playbackResponse.status} ${playbackResponse.statusText}`);
}

let status = "NOT PLAYING";
let title = "Nothing playing";
let subtitle = "Start playback to see it here";
let artwork = "";
let artworkType = "";
let isPlaying = false;

if (playbackResponse.status === 200) {
  const playback = await playbackResponse.json();
  const item = playback.item;
  if (item) {
    const artists = item.artists?.map(({ name }) => name).join(", ") || item.show?.name || "";
    const album = item.album?.name || item.show?.name || "";
    title = item.name || "Unknown track";
    subtitle = [artists, album].filter(Boolean).join(" · ") || "Spotify";
    isPlaying = Boolean(playback.is_playing);
    status = isPlaying ? "PLAYING NOW" : "PAUSED";

    const imageUrl = item.album?.images?.[0]?.url || item.images?.[0]?.url;
    if (imageUrl) {
      const imageResponse = await fetch(imageUrl);
      if (!imageResponse.ok) {
        throw new Error(`Spotify artwork request failed: ${imageResponse.status} ${imageResponse.statusText}`);
      }
      artworkType = imageResponse.headers.get("content-type")?.split(";")[0] || "";
      if (!["image/jpeg", "image/png", "image/webp"].includes(artworkType)) {
        throw new Error(`Unsupported Spotify artwork type: ${artworkType || "unknown"}`);
      }
      artwork = Buffer.from(await imageResponse.arrayBuffer()).toString("base64");
    }
  }
}

const escapeXml = (value) => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&apos;");
const truncate = (value, limit) => {
  const chars = Array.from(value);
  return chars.length > limit ? `${chars.slice(0, limit - 3).join("")}...` : value;
};
const artworkElement = artwork
  ? `<image x="12" y="14" width="64" height="64" preserveAspectRatio="xMidYMid slice" clip-path="url(#cover)" href="data:${artworkType};base64,${artwork}"/>`
  : `<rect x="12" y="14" width="64" height="64" rx="5" class="placeholder"/>`;
const equalizer = isPlaying
  ? `<g class="equalizer">
      <rect x="330" y="42" width="3" height="11" rx="1.5"><animate attributeName="height" values="5;14;8;12;5" dur="1.2s" repeatCount="indefinite"/><animate attributeName="y" values="45.5;41;44;42;45.5" dur="1.2s" repeatCount="indefinite"/></rect>
      <rect x="337" y="42" width="3" height="11" rx="1.5"><animate attributeName="height" values="12;6;14;8;12" dur="1s" repeatCount="indefinite"/><animate attributeName="y" values="42;45;41;44;42" dur="1s" repeatCount="indefinite"/></rect>
      <rect x="344" y="42" width="3" height="11" rx="1.5"><animate attributeName="height" values="8;13;5;14;8" dur="1.4s" repeatCount="indefinite"/><animate attributeName="y" values="44;41.5;45.5;41;44" dur="1.4s" repeatCount="indefinite"/></rect>
    </g>`
  : "";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="92" viewBox="0 0 360 92" role="img" aria-label="${escapeXml(`${status}: ${title} - ${subtitle}`)}">
  <defs>
    <clipPath id="cover"><rect x="12" y="14" width="64" height="64" rx="5"/></clipPath>
    <style>
      .status { fill: #73777d; font: 9px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 1.4px; }
      .title { fill: #24272b; font: 13px ui-monospace, SFMono-Regular, Menlo, monospace; }
      .subtitle { fill: #777c82; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace; }
      .placeholder { fill: #e6e7e8; }
      .equalizer { fill: #555b61; }
      @media (prefers-color-scheme: dark) {
        .title { fill: #f0f0f0; }
        .subtitle { fill: #a0a4a9; }
        .placeholder { fill: #24272b; }
        .equalizer { fill: #d7d9dc; }
      }
    </style>
  </defs>
  ${artworkElement}
  <text x="90" y="30" class="status">${escapeXml(status)}</text>
  <text x="90" y="52" class="title">${escapeXml(truncate(title, 33))}</text>
  <text x="90" y="72" class="subtitle">${escapeXml(truncate(subtitle, 41))}</text>
  ${equalizer}
</svg>`;

const readme = await readFile("README.md", "utf8");
const imagePattern = /<img src="(?:https:\/\/spotify-github-profile\.kittinanx\.com\/api\/view\?[^"]*|assets\/spotify-now-playing\.svg(?:\?v=[^"]*)?)" alt="Now playing" loading="lazy">/;
if (!imagePattern.test(readme)) {
  throw new Error("README does not contain the expected Now Playing image.");
}

const version = createHash("sha256").update(svg).digest("hex").slice(0, 12);
const updatedReadme = readme.replace(
  imagePattern,
  `<img src="assets/spotify-now-playing.svg?v=${version}" width="100%" alt="Now playing" loading="lazy">`,
);

await mkdir("assets", { recursive: true });
await Promise.all([
  writeFile("assets/spotify-now-playing.svg", svg),
  writeFile("README.md", updatedReadme),
]);
