import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { scanWidget, CAPABILITY_FLAGS, hostOf } from "./scan.mjs";
import { CATEGORIES } from "./categories.mjs";
import { widgetHash } from "./review-hash.mjs";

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
  const reviewFile = path.join(ROOT, "reviews", `${manifest.id}.json`);
  const review = fs.existsSync(reviewFile) ? JSON.parse(fs.readFileSync(reviewFile, "utf8")) : null;
  const files = (manifest.files ?? []).map(relative => {
    const full = path.join(folder, ...relative.split("/"));
    return {
      path: `widgets/${manifest.id}/${relative}`,
      sha256: hash(full),
      size: fs.statSync(full).size
    };
  });

  const scanned = scanWidget(folder, manifest);
  const declared = manifest.capabilities ?? {};
  const declaredHosts = (declared.network ?? []).map(hostOf).filter(Boolean);
  const network = scanned.detected.includes("network") || declaredHosts.length > 0;
  const capabilities = {};
  for (const flag of CAPABILITY_FLAGS) {
    if (flag === "network") continue;
    capabilities[flag] = scanned.detected.includes(flag) || declared[flag] === true;
  }
  capabilities.network = network
    ? [...new Set([...scanned.hosts, ...declaredHosts])].sort()
    : [];
  const declaredExtras = CAPABILITY_FLAGS.filter(flag => flag !== "network"
    && declared[flag] === true && !scanned.detected.includes(flag));

  // Automated audit shown on the site: counts, findings and whether the review still matches the files.
  const count = level => scanned.findings.filter(item => item.level === level).length;
  const audit = {
    scanner: 1,
    high: count("high"),
    warn: count("warn"),
    info: count("info"),
    findings: scanned.findings.slice(0, 60).map(({ level, code, message, file, line }) => ({
      level, code, message, file, ...(line ? { line } : {})
    })),
    files: files.length,
    bytes: files.reduce((total, file) => total + file.size, 0),
    reviewMatchesCode: Boolean(review) && review.codeHash === widgetHash(folder, manifest)
  };

  const { capabilities: _declared, screenshots: localScreenshots, ...rest } = metadata;
  const screenshots = Object.fromEntries(Object.entries(localScreenshots ?? {})
    .map(([theme, file]) => [theme, `widgets/${manifest.id}/${file}`]));
  widgets.push({
    ...rest,
    capabilities,
    audit,
    ...(declaredExtras.length ? { declaredCapabilities: declaredExtras } : {}),
    installPath: `widgets/${manifest.id}`,
    files,
    ...(review ? { review } : {}),
    ...(manifest.readme ? { readme: `widgets/${manifest.id}/${manifest.readme}` } : {}),
    ...(Object.keys(screenshots).length ? { screenshots } : {})
  });
}

widgets.sort((left, right) => left.title.localeCompare(right.title));

const catalog = { "$schema": "schema/catalog.schema.json", schemaVersion: 1, categories: CATEGORIES, widgets };
fs.writeFileSync(OUTPUT, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Wrote catalog.json with ${widgets.length} widget${widgets.length === 1 ? "" : "s"}.`);
