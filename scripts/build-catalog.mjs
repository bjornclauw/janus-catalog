import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WIDGETS = path.join(ROOT, "widgets");
const OUTPUT = path.join(ROOT, "catalog.json");

const hash = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const widgets = [];

for (const dir of fs.readdirSync(WIDGETS, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const folder = path.join(WIDGETS, dir.name);
  const manifestFile = path.join(folder, "widget.json");
  if (!fs.existsSync(manifestFile)) continue;
  const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
  const { $schema, ...metadata } = manifest;
  const files = (manifest.files ?? []).map(relative => {
    const full = path.join(folder, ...relative.split("/"));
    return {
      path: `widgets/${manifest.id}/${relative}`,
      sha256: hash(full),
      size: fs.statSync(full).size
    };
  });

  widgets.push({
    ...metadata,
    installPath: `widgets/${manifest.id}`,
    files,
    ...(manifest.readme ? { readme: `widgets/${manifest.id}/${manifest.readme}` } : {}),
    ...(manifest.screenshot ? { screenshot: `widgets/${manifest.id}/${manifest.screenshot}` } : {})
  });
}

widgets.sort((left, right) => left.title.localeCompare(right.title));

const catalog = { "$schema": "schema/catalog.schema.json", schemaVersion: 1, widgets };
fs.writeFileSync(OUTPUT, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Wrote catalog.json with ${widgets.length} widget${widgets.length === 1 ? "" : "s"}.`);
