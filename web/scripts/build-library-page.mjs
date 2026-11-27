// Writes web/library/index.html: every haiku in the Compose library on one
// page, with its mood, for reading through.
//
// Usage: node scripts/build-library-page.mjs
//   Moods come from library-preview/batch.jsonl, the file the library was
//   built from; the haiku themselves come from src/library-data.js.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { LIBRARY } from "../src/library-data.js";

const WEB = new URL("../", import.meta.url);
const rows = readFileSync(new URL("library-preview/batch.jsonl", WEB), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const moodOf = new Map(rows.map((r) => [JSON.stringify(r.words), r.mood]));
const haiku = LIBRARY.map((lines) => ({ lines: lines.map((l) => l.join(" ")), mood: moodOf.get(JSON.stringify(lines)) ?? "" }));
const count = (m) => haiku.filter((h) => h.mood === m).length;

const escape = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const items = haiku.map((h, i) => `<li class="${h.mood}"><span class="n">${i + 1}</span><p>${h.lines.map(escape).join("<br>")}</p><small>${h.mood}</small></li>`).join("\n");

const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>haikai · the library</title>
<style>
  :root { --ivory: 245 235 204; --serif: ui-serif, "New York", "Iowan Old Style", Georgia, serif; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; padding: 34px 20px 80px; background: linear-gradient(#32080c, #170407 60%, #100305) fixed; color: rgb(var(--ivory)); font-family: var(--serif); }
  main { max-width: 640px; margin: 0 auto; }
  h1 { margin: 0; text-align: center; font-weight: 400; font-style: italic; font-size: 24px; letter-spacing: 2px; }
  h1 a { color: inherit; text-decoration: none; }
  .sub { margin: 4px 0 24px; text-align: center; font-size: 12px; letter-spacing: 3px; text-transform: uppercase; color: rgb(var(--ivory) / 0.45); }
  nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-bottom: 22px; }
  nav button { padding: 6px 14px; border: 1px solid rgb(var(--ivory) / 0.2); border-radius: 16px; background: none; color: rgb(var(--ivory) / 0.7); font: italic 14px var(--serif); cursor: pointer; }
  nav button em { font-style: normal; color: rgb(var(--ivory) / 0.4); margin-left: 4px; }
  nav button[aria-pressed="true"] { background: rgb(var(--ivory) / 0.12); color: rgb(var(--ivory)); }
  ol { list-style: none; margin: 0; padding: 0; }
  li { position: relative; padding: 16px 0 16px 52px; border-top: 1px solid rgb(var(--ivory) / 0.09); border-left: 2px solid transparent; }
  li.tender { border-left-color: rgb(150 180 210 / 0.5); }
  li.romantic { border-left-color: rgb(226 180 120 / 0.55); }
  li.sensual { border-left-color: rgb(200 80 90 / 0.6); }
  li .n { position: absolute; left: 6px; top: 18px; width: 34px; text-align: right; font-size: 12px; color: rgb(var(--ivory) / 0.35); font-variant-numeric: tabular-nums; }
  li p { margin: 0; font-size: 19px; line-height: 1.45; font-style: italic; }
  li small { display: block; margin-top: 6px; font-size: 12px; color: rgb(var(--ivory) / 0.38); }
  body[data-mood="tender"] li:not(.tender), body[data-mood="romantic"] li:not(.romantic), body[data-mood="sensual"] li:not(.sensual) { display: none; }
</style>
<main>
  <h1><a href="/">haikai</a></h1>
  <p class="sub">the ${haiku.length} haiku behind Compose</p>
  <nav>
    <button data-mood="" aria-pressed="true">all<em>${haiku.length}</em></button>
    <button data-mood="tender" aria-pressed="false">tender<em>${count("tender")}</em></button>
    <button data-mood="romantic" aria-pressed="false">romantic<em>${count("romantic")}</em></button>
    <button data-mood="sensual" aria-pressed="false">sensual<em>${count("sensual")}</em></button>
  </nav>
  <ol>
${items}
  </ol>
</main>
<script>
  for (const b of document.querySelectorAll("nav button")) b.onclick = () => {
    document.body.dataset.mood = b.dataset.mood;
    for (const o of document.querySelectorAll("nav button")) o.setAttribute("aria-pressed", String(o === b));
  };
</script>
</html>
`;
mkdirSync(new URL("library/", WEB), { recursive: true });
writeFileSync(new URL("library/index.html", WEB), html);
console.log(`wrote library/index.html with ${haiku.length} haiku`);
