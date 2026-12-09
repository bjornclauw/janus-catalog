import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const SITE = path.join(ROOT, "site");

if (!fs.existsSync(path.join(ROOT, "catalog.json"))) {
  console.error("catalog.json is missing; run npm run catalog first.");
  process.exit(1);
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const entry of fs.readdirSync(SITE, { withFileTypes: true })) {
  fs.cpSync(path.join(SITE, entry.name), path.join(DIST, entry.name), { recursive: true });
}

fs.copyFileSync(path.join(ROOT, "catalog.json"), path.join(DIST, "catalog.json"));
fs.cpSync(path.join(ROOT, "widgets"), path.join(DIST, "widgets"), { recursive: true });
fs.cpSync(path.join(ROOT, "types"), path.join(DIST, "types"), { recursive: true });

// One zip per widget so the install action does not depend on git or on a
// vault path the site cannot know.
const walk = dir => {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
};
const widgetsDist = path.join(DIST, "widgets");
for (const entry of fs.readdirSync(widgetsDist, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const id = entry.name;
  const folder = path.join(widgetsDist, id);
  const entries = {};
  for (const file of walk(folder)) {
    const relative = path.relative(folder, file).split(path.sep).join("/");
    if (relative.startsWith(".") || /^screenshot-(?:light|dark)\.png$/.test(relative)) continue;
    entries[`${id}/${relative}`] = fs.readFileSync(file);
  }
  fs.writeFileSync(path.join(widgetsDist, `${id}.zip`), zipSync(entries, { level: 6 }));

  // One JSON text for Janus: install widget. The user pastes it; Janus never downloads it.
  const meta = JSON.parse(fs.readFileSync(path.join(folder, "widget.json"), "utf8"));
  const files = {};
  for (const [name, content] of Object.entries(entries)) {
    const relative = name.slice(id.length + 1);
    if (relative === "README.md") continue;
    files[relative] = content.toString("utf8");
  }
  fs.writeFileSync(
    path.join(widgetsDist, `${id}.janus.json`),
    JSON.stringify({ janusWidget: 1, id, version: meta.version, files })
  );
}

// GitHub Pages caches assets briefly; version them so a deploy is not masked
// by a stale app.js or stylesheet in an open tab.
const digest = relative => crypto.createHash("sha256")
  .update(fs.readFileSync(path.join(DIST, relative)))
  .digest("hex")
  .slice(0, 10);
const versions = { "app.js": digest("app.js"), "styles.css": digest("styles.css") };
for (const entry of fs.readdirSync(DIST)) {
  if (!entry.endsWith(".html")) continue;
  const file = path.join(DIST, entry);
  let html = fs.readFileSync(file, "utf8");
  for (const [asset, version] of Object.entries(versions)) {
    html = html.split(`./${asset}`).join(`./${asset}?v=${version}`);
  }
  fs.writeFileSync(file, html);
}

fs.writeFileSync(path.join(DIST, ".nojekyll"), "");
console.log("Built dist/.");
