// Shared look of the generated graphics: letters as outlines and the colours of the page.
import { readFile } from "node:fs/promises";

const { em, glyphs } = JSON.parse(await readFile(new URL("./letters.json", import.meta.url), "utf8"));
export const color = { white: "#f0f3f6", gray: "#8b949e" };
/** The same picture with dark letters, for the light theme of GitHub. */
export const light = (svg) => svg.replaceAll(color.white, "#1f2328");

const known = (value) => Array.from(String(value)).filter((c) => glyphs[c]);
export const width = (value, size, track = 0) => known(value).reduce((sum, c) => sum + glyphs[c][0] * size / em + track, 0);

/** Text as outlines, so it looks the same on every computer. */
export const text = (value, x, y, size, fill, { anchor = "start", track = 0 } = {}) => {
  const k = size / em;
  const total = width(value, size, track) - track;
  let at = (x - (anchor === "end" ? total : anchor === "middle" ? total / 2 : 0)) / k;
  const parts = known(value).map((c) => {
    const part = glyphs[c][1] && `<path transform="translate(${at.toFixed(0)} 0)" d="${glyphs[c][1]}"/>`;
    at += glyphs[c][0] + track / k;
    return part;
  });
  return `<g fill="${fill}" transform="translate(0 ${y}) scale(${k.toFixed(5)} ${(-k).toFixed(5)})">${parts.join("")}</g>`;
};

/** Long text: every letter is defined once and only placed after that. */
export const line = (pieces, y, size) => {
  const k = size / em;
  const used = [...new Set(pieces.flatMap(([value]) => known(value)))].filter((c) => glyphs[c][1]);
  const id = (c) => `g${c.codePointAt(0)}`;
  let at = 0;
  const body = pieces.map(([value, fill]) => `<g fill="${fill}">${known(value).map((c) => {
    const part = glyphs[c][1] ? `<use href="#${id(c)}" x="${at}"/>` : "";
    at += glyphs[c][0];
    return part;
  }).join("")}</g>`).join("");
  return {
    defs: used.map((c) => `<path id="${id(c)}" d="${glyphs[c][1]}"/>`).join(""),
    body: `<g transform="translate(0 ${y}) scale(${k.toFixed(5)} ${(-k).toFixed(5)})">${body}</g>`,
    width: at * k,
  };
};
