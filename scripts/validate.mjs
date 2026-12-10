import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scanWidget, CAPABILITY_FLAGS, hostOf } from "./scan.mjs";
import { widgetHash } from "./review-hash.mjs";
import { CATEGORY_NAMES } from "./categories.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WIDGETS = path.join(ROOT, "widgets");
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const CLASSIC_FILES = ["index.html", "style.css", "script.js"];
const OPENUI_FILE = "index.openui";
const METADATA_FILES = new Set(["widget.json", "README.md", "CHANGELOG.md"]);

const argv = process.argv.slice(2);
const ONLY = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : null;
// The review record is written by a maintainer after intake, so submissions are checked without it.
const NO_REVIEW = argv.includes("--no-review");

const errors = [];
const fail = (file, message) => errors.push(`${path.relative(ROOT, file)}: ${message}`);

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    fail(file, `invalid JSON: ${error.message}`);
    return null;
  }
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function safeRelative(value) {
  return typeof value === "string"
    && value.length > 0
    && !value.startsWith("/")
    && !value.startsWith("\\")
    && !value.includes("\\")
    && !value.split("/").some(part => part === "." || part === ".." || part === "");
}

function checkAssetTags(html, folder) {
  const tagRe = /<(script|link)\b[^>]*>/gi;
  for (const match of html.matchAll(tagRe)) {
    const tag = match[0];
    const name = match[1].toLowerCase();
    if (/\btype\s*=\s*["']module["']/i.test(tag)) {
      fail(folder, "ES module scripts are not supported");
    }
    const attr = name === "script" ? "src" : "href";
    const value = tag.match(new RegExp(`\\b${attr}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1];
    if (!value) continue;
    if (name === "link" && !/\brel\s*=\s*["'][^"']*stylesheet/i.test(tag)) continue;
    if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(value) || /^[a-z][a-z0-9+.-]*:/i.test(value)) {
      fail(folder, `remote asset is not allowed: ${value}`);
      continue;
    }
    if (!value.startsWith("./")) {
      fail(folder, `local asset must use ./ inside the widget folder: ${value}`);
      continue;
    }
    const relative = value.slice(2).split("?")[0].split("#")[0];
    if (!safeRelative(relative)) {
      fail(folder, `unsafe asset path: ${value}`);
      continue;
    }
    const asset = path.join(folder, ...relative.split("/"));
    if (!fs.existsSync(asset) || !fs.statSync(asset).isFile()) {
      fail(folder, `asset not found: ${value}`);
    }
  }
}

if (!fs.existsSync(WIDGETS)) {
  console.error("widgets/ is missing");
  process.exit(1);
}

const ids = new Set();
const reports = [];
const dirs = fs.readdirSync(WIDGETS, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
  .filter(name => !ONLY || name === ONLY)
  .sort();

for (const dir of dirs) {
  const folder = path.join(WIDGETS, dir);
  const manifestFile = path.join(folder, "widget.json");
  if (!fs.existsSync(manifestFile)) {
    fail(folder, "widget.json is missing");
    continue;
  }
  const manifest = readJson(manifestFile);
  if (!manifest) continue;

  if (!ID_RE.test(manifest.id ?? "")) fail(manifestFile, "id must match ^[a-z0-9][a-z0-9_-]{0,47}$");
  if (manifest.id !== dir) fail(manifestFile, `id "${manifest.id}" must match the folder "${dir}"`);
  if (ids.has(manifest.id)) fail(manifestFile, `duplicate id: ${manifest.id}`);
  ids.add(manifest.id);

  for (const field of ["title", "description", "license", "category"]) {
    if (typeof manifest[field] !== "string" || !manifest[field].trim()) fail(manifestFile, `${field} is required`);
  }
  if (!CATEGORY_NAMES.includes(manifest.category)) {
    fail(manifestFile, `category must be one of: ${CATEGORY_NAMES.join(", ")}`);
  }
  if (!SEMVER_RE.test(manifest.version ?? "")) fail(manifestFile, "version must be semver");
  if (manifest.janusApi !== "1") fail(manifestFile, "janusApi must be \"1\"");
  if (typeof manifest.official !== "boolean") fail(manifestFile, "official must be a boolean");
  if (!Array.isArray(manifest.tags)) fail(manifestFile, "tags must be an array");
  if (!manifest.author || typeof manifest.author.name !== "string" || !manifest.author.name) {
    fail(manifestFile, "author.name is required");
  }

  const files = Array.isArray(manifest.files) ? manifest.files : [];
  if (!files.length) fail(manifestFile, "files must list the widget files");
  const isOpenUi = files.includes(OPENUI_FILE);
  if (isOpenUi && files.some(file => CLASSIC_FILES.includes(file) || file.startsWith("assets/"))) {
    fail(manifestFile, "an OpenUI widget lists index.openui only (no index.html, style.css, script.js or assets)");
  }
  for (const required of isOpenUi ? [OPENUI_FILE] : CLASSIC_FILES) {
    if (!files.includes(required)) fail(manifestFile, `files must include ${required}`);
    if (!fs.existsSync(path.join(folder, required))) fail(folder, `${required} is missing`);
  }
  for (const file of files) {
    if (!safeRelative(file)) {
      fail(manifestFile, `unsafe file path: ${file}`);
      continue;
    }
    const full = path.join(folder, ...file.split("/"));
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) fail(folder, `listed file not found: ${file}`);
  }

  const readme = manifest.readme || "README.md";
  if (!safeRelative(readme) || !fs.existsSync(path.join(folder, ...readme.split("/")))) {
    fail(folder, "README.md is missing");
  }
  const screenshots = manifest.screenshots;
  if (screenshots !== undefined) {
    if (!screenshots || typeof screenshots !== "object" || Array.isArray(screenshots)) {
      fail(manifestFile, "screenshots must be an object with light and/or dark files");
    } else {
      for (const [theme, file] of Object.entries(screenshots)) {
        if (!["light", "dark"].includes(theme)) {
          fail(manifestFile, `unknown screenshot theme: ${theme}`);
        } else if (!safeRelative(file) || !fs.existsSync(path.join(folder, ...file.split("/")))) {
          fail(folder, `screenshot not found: ${file}`);
        }
      }
    }
  }
  const shotFiles = Object.values(manifest.screenshots ?? {});

  const actualRuntime = walk(folder)
    .map(file => path.relative(folder, file).split(path.sep).join("/"))
    .filter(file => !METADATA_FILES.has(file))
    .filter(file => file !== readme && !shotFiles.includes(file))
    .filter(file => !/^screenshot(?:-(?:light|dark))?\.(?:png|jpe?g|webp|gif|svg)$/i.test(file));
  for (const file of actualRuntime) {
    if (!files.includes(file)) fail(manifestFile, `runtime file is not listed: ${file}`);
  }

  if (!manifest.block || typeof manifest.block.example !== "string" || !manifest.block.example.trim()) {
    fail(manifestFile, "block.example is required");
  }
  const capabilities = manifest.capabilities;
  if (capabilities !== undefined) {
    if (!capabilities || typeof capabilities !== "object" || Array.isArray(capabilities)) {
      fail(manifestFile, "capabilities must be an object when present");
    } else {
      for (const [key, value] of Object.entries(capabilities)) {
        if (key === "network") {
          if (!Array.isArray(value) || value.some(url => typeof url !== "string" || !hostOf(url))) {
            fail(manifestFile, "capabilities.network must be an array of absolute http(s) URLs");
          }
        } else if (!CAPABILITY_FLAGS.includes(key)) {
          fail(manifestFile, `unknown capability: ${key}`);
        } else if (typeof value !== "boolean") {
          fail(manifestFile, `capability ${key} must be a boolean`);
        }
      }
    }
  }

  if (!isOpenUi) {
    try {
      execFileSync(process.execPath, ["--check", path.join(folder, "script.js")], { stdio: "pipe" });
    } catch (error) {
      fail(folder, `script.js does not parse: ${error.stderr?.toString().trim() || error.message}`);
    }
    checkAssetTags(fs.readFileSync(path.join(folder, "index.html"), "utf8"), folder);
  }

  const scanned = scanWidget(folder, manifest);
  const findings = scanned.findings;
  const highCount = findings.filter(finding => finding.level === "high").length;
  const reviewFile = path.join(ROOT, "reviews", `${manifest.id || dir}.json`);
  let review = null;
  if (NO_REVIEW) {
    // Skipped on request.
  } else if (!fs.existsSync(reviewFile)) {
    fail(reviewFile, "review is missing; a maintainer must run npm run review for this version");
  } else {
    review = readJson(reviewFile);
    if (review) {
      if (review.id !== manifest.id) fail(reviewFile, "review id must match the widget");
      if (review.version !== manifest.version) fail(reviewFile, "review version must match widget.json");
      if (review.status !== "reviewed") fail(reviewFile, "review status must be reviewed");
      if (review.codeHash !== widgetHash(folder, manifest)) fail(reviewFile, "review hash does not match the current runtime files");
      if (!Number.isInteger(review.highSignals) || review.highSignals < highCount) {
        fail(reviewFile, `review must acknowledge ${highCount} high signal${highCount === 1 ? "" : "s"} (highSignals is ${review.highSignals ?? "missing"})`);
      }
    }
  }
  reports.push({ id: manifest.id || dir, findings, review, highCount, detected: scanned.detected, hosts: scanned.hosts });
}

const reportDir = path.join(ROOT, "reports");
fs.mkdirSync(reportDir, { recursive: true });
const reportJson = { errors, widgets: reports };
fs.writeFileSync(path.join(reportDir, "validation.json"), `${JSON.stringify(reportJson, null, 2)}\n`);

const levelLabel = level => ({ error: "ERROR", high: "HIGH", warn: "WARN", info: "INFO" })[level] || level.toUpperCase();
const markdown = [
  "# Janus catalogue validation",
  "",
  errors.length ? `Structure: **${errors.length} error(s)**` : "Structure: **pass**",
  "",
  "| Widget | Errors | High | Ack | Warnings | Info | Review |",
  "| --- | ---: | ---: | ---: | ---: | ---: | --- |"
];
for (const report of reports) {
  const count = level => report.findings.filter(item => item.level === level).length;
  markdown.push(`| ${report.id} | ${count("error")} | ${count("high")} | ${report.review?.highSignals ?? "-"} | ${count("warn")} | ${count("info")} | ${report.review?.status ?? "missing"} |`);
}
markdown.push("", "High and warning findings are review signals, not proof of malicious code.", "");
for (const error of errors) markdown.push(`- **ERROR** ${error}`);
markdown.push("", "## Access detected in the source", "");
for (const report of reports) {
  const access = [...report.detected];
  if (report.hosts.length && report.detected.includes("network")) access.push(`network: ${report.hosts.join(", ")}`);
  markdown.push(`- **${report.id}**: ${access.length ? access.join(", ") : "no privileged access detected"}`);
}
markdown.push("");
for (const report of reports) {
  for (const item of report.findings) {
    markdown.push(`- **${levelLabel(item.level)}** ${report.id}/${item.file}${item.line ? `:${item.line}` : ""} — ${item.message}`);
  }
}
const markdownText = `${markdown.join("\n")}\n`;
fs.writeFileSync(path.join(reportDir, "validation.md"), markdownText);

const counts = reports.flatMap(report => report.findings).reduce((acc, item) => {
  acc[item.level] = (acc[item.level] || 0) + 1;
  return acc;
}, {});
const findingErrors = counts.error || 0;
const reviewed = reports.filter(report => report.review?.status === "reviewed").length;

if (errors.length || findingErrors) {
  console.error(`Catalogue validation failed (${errors.length} structure, ${findingErrors} code error${findingErrors === 1 ? "" : "s"}).`);
  for (const error of errors) console.error(`- ${error}`);
  for (const report of reports) {
    for (const item of report.findings.filter(finding => finding.level === "error")) {
      console.error(`- ${report.id}/${item.file}${item.line ? `:${item.line}` : ""}: ${item.message}`);
    }
  }
  process.exit(1);
}

console.log(`Validated ${dirs.length} widget${dirs.length === 1 ? "" : "s"}; ${reviewed} reviewed.`);
console.log(`Signals: ${counts.high || 0} high, ${counts.warn || 0} warning, ${counts.info || 0} info.`);
const totalAccess = reports.reduce((acc, report) => acc + report.detected.length, 0);
console.log(`Access flags detected: ${totalAccess}.`);
console.log(`Report: ${path.relative(ROOT, path.join(reportDir, "validation.md"))}`);
