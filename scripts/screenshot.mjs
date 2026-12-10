import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WIDGETS = path.join(ROOT, "widgets");
const DEFAULT_WIDTH = 760;
const DEFAULT_WAIT = 800;

const args = process.argv.slice(2);
const get = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const id = get("--id") ?? args.find(argument => !argument.startsWith("--"));
const themeArg = get("--theme") ?? "both";
const width = Number(get("--width") ?? DEFAULT_WIDTH);
const wait = Number(get("--wait") ?? DEFAULT_WAIT);

if (!id || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id)) {
  console.error("Usage: npm run screenshot -- --id weather [--theme both|light|dark] [--width 760] [--wait 800]");
  process.exit(1);
}
if (!["both", "light", "dark"].includes(themeArg)) {
  console.error("--theme must be both, light or dark.");
  process.exit(1);
}
if (!Number.isFinite(width) || width < 320 || width > 2000) {
  console.error("--width must be between 320 and 2000.");
  process.exit(1);
}
if (!Number.isFinite(wait) || wait < 0 || wait > 30000) {
  console.error("--wait must be between 0 and 30000 milliseconds.");
  process.exit(1);
}

const themes = themeArg === "both" ? ["light", "dark"] : [themeArg];

const folder = path.join(WIDGETS, id);
const manifestFile = path.join(folder, "widget.json");
if (!fs.existsSync(manifestFile)) {
  console.error(`widgets/${id}/widget.json is missing.`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));

function read(relative) {
  return fs.readFileSync(path.join(folder, ...relative.split("/")), "utf8");
}

function parseConfig(example) {
  const config = {};
  const lines = String(example ?? "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (const line of lines.slice(1)) {
    const split = line.indexOf(":");
    if (split < 1) continue;
    const key = line.slice(0, split).trim();
    let value = line.slice(split + 1).trim();
    if (/^".*"$/.test(value) || /^'.*'$/.test(value)) value = value.slice(1, -1);
    else if (/^-?\d+(?:\.\d+)?$/.test(value)) value = Number(value);
    else if (value === "true" || value === "false") value = value === "true";
    config[key] = value;
  }
  return config;
}

function htmlParts(html) {
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? html;
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(match => match[1]);
  const links = [...html.matchAll(/<link\b[^>]*>/gi)]
    .filter(tag => /\brel\s*=\s*["'][^"']*stylesheet/i.test(tag[0]))
    .map(tag => tag[0].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1])
    .filter(value => value && value.startsWith("./"))
    .map(value => value.slice(2));
  const scripts = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const src = match[1].match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    if (src && src.startsWith("./")) scripts.push(read(src.slice(2)));
    else if (!src && match[2].trim()) scripts.push(match[2]);
  }
  const markup = body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  return { markup, styles, links, scripts };
}

const isOpenUi = fs.existsSync(path.join(folder, "index.openui"));
const parts = isOpenUi ? null : htmlParts(read("index.html"));
if (parts && parts.links.some(link => !fs.existsSync(path.join(folder, ...link.split("/"))))) {
  console.error("A stylesheet in index.html does not exist.");
  process.exit(1);
}
const css = parts ? [...parts.links.map(read), ...parts.styles, read("style.css")].join("\n") : "";
const js = parts ? [...parts.scripts, read("script.js")].join("\n;\n") : "";
const config = parseConfig(manifest.block?.example);

const PALETTES = {
  dark: {
    background: "#1e1e1e",
    text: "#dadada",
    muted: "#a0a0a0",
    faint: "#777777",
    border: "#3a3a3a",
    secondary: "#262626",
    accent: "#8b5cf6"
  },
  light: {
    background: "#ffffff",
    text: "#222222",
    muted: "#666666",
    faint: "#999999",
    border: "#dddddd",
    secondary: "#f2f2f2",
    accent: "#7c3aed"
  }
};

function themeCss(theme) {
  const palette = PALETTES[theme];
  return `
:root, .theme-${theme} {
  --background-primary: ${palette.background};
  --background-primary-alt: ${palette.background};
  --background-secondary: ${palette.secondary};
  --background-secondary-alt: ${palette.secondary};
  --background-modifier-border: ${palette.border};
  --background-modifier-hover: rgba(127, 127, 127, 0.15);
  --background-modifier-active: rgba(127, 127, 127, 0.22);
  --text-normal: ${palette.text};
  --text-muted: ${palette.muted};
  --text-faint: ${palette.faint};
  --text-accent: ${palette.accent};
  --text-on-accent: #ffffff;
  --text-error: #ef4444;
  --text-success: #22c55e;
  --interactive-accent: ${palette.accent};
  --interactive-accent-hover: ${palette.accent};
  --interactive-normal: ${palette.secondary};
  --color-red: #ef4444;
  --color-orange: #f97316;
  --color-yellow: #eab308;
  --color-green: #22c55e;
  --color-cyan: #06b6d4;
  --color-blue: #3b82f6;
  --color-purple: #a855f7;
  --color-pink: #ec4899;
  --font-text: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-interface: var(--font-text);
  --font-monospace: "Cascadia Code", "SFMono-Regular", Consolas, monospace;
  --radius-s: 4px;
  --radius-m: 8px;
  --radius-l: 12px;
  color-scheme: ${theme};
}
html, body { display: block; margin: 0; padding: 0; }
body { background: var(--background-primary); color: var(--text-normal); font-family: var(--font-text); }
#shot { box-sizing: border-box; width: ${width}px; padding: 24px; background: var(--background-primary); color: var(--text-normal); }
#widget { width: 100%; }
`;
}

const mock = `
const __state = new Map();
const __config = ${JSON.stringify(config)};
// The preview ignores config deletions. Without a re-render, deleting a key
// mid-render makes widgets like weather skip their first load.
const __today = () => new Date().toLocaleDateString("en-CA");
const janus = {
  context: { widget: ${JSON.stringify(id)}, sourcePath: "Preview.md", config: __config },
  block: { setConfig: async patch => {
    let changed = false;
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) continue;
      if (__config[key] !== value) { __config[key] = value; changed = true; }
    }
    return changed;
  } },
  onUnload: () => () => {},
  vault: {
    listNotes: async () => [],
    listFiles: () => [],
    read: async () => "",
    readMany: async paths => paths.map(path => ({ path, content: "" })),
    readJSON: async () => null,
    stat: () => ({ exists: false, type: "file", size: 0, mtime: 0, ctime: 0 }),
    exists: () => false,
    create: async path => ({ path, created: true, bytes: 0 }),
    write: async path => ({ path, created: false, bytes: 0 }),
    append: async path => ({ path, created: false, bytes: 0 }),
    prepend: async path => ({ path, created: false, bytes: 0 }),
    createFolder: async path => ({ path }),
    move: async (path, newPath) => ({ path, newPath }),
    delete: async () => false,
    writeJSON: async path => ({ path, created: false, bytes: 0 }),
    getResourcePath: path => path,
    process: async (path, callback) => ({ path, created: false, bytes: String(callback("")).length })
  },
  frontmatter: { get: () => ({}), update: async () => ({}) },
  navigation: { open: async () => true },
  dates: { today: __today },
  events: { on: () => () => {} },
  state: {
    get: key => __state.get(key),
    set: (key, value) => { __state.set(key, value); return true; },
    delete: key => __state.delete(key),
    clear: () => { const size = __state.size; __state.clear(); return size; }
  },
  metadata: { tags: () => [], aliases: () => [], headings: () => [], links: () => [], backlinks: () => [] },
  notify: () => true,
  confirm: async () => false
};
`;

function buildHtml(theme) {
  return `<!doctype html>
<html class="theme-${theme}">
<head>
  <meta charset="utf-8">
  <base href="/widget/">
  <style>${themeCss(theme)}\n${css}</style>
</head>
<body class="theme-${theme}">
  <div id="shot"><div id="widget">${parts.markup}</div></div>
  <script>${mock}</script>
  <script>new Function("janus", "root", "host", "document", "window", ${JSON.stringify(js)})(janus, document, document.body, document, window);</script>
</body>
</html>`;
}

function runOpenUi() {
  const janusRepo = process.env.JANUS_REPO;
  const pack = process.env.OPENUI_PACK;
  if (!janusRepo || !pack) {
    console.error("OpenUI screenshots need JANUS_REPO (an obsidian-janus checkout with npm ci done) and OPENUI_PACK (the folder with pack.json and render.js).");
    process.exit(1);
  }
  const configText = String(manifest.block?.example ?? "").split(/\r?\n/).slice(1).join("\n");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "janus-shot-"));
  try {
    for (const theme of themes) {
      const themeFile = path.join(tmp, `${theme}.css`);
      fs.writeFileSync(themeFile, themeCss(theme));
      const run = spawnSync(process.execPath, [
        path.join(janusRepo, "scripts", "openui-preview.mjs"),
        "--program", path.join(folder, "index.openui"),
        "--pack", pack,
        "--out", path.join(folder, `screenshot-${theme}.png`),
        "--theme-css", themeFile,
        "--config", configText,
        "--width", String(width),
        "--wait", String(wait)
      ], { cwd: janusRepo, encoding: "utf8", env: process.env });
      process.stdout.write(run.stdout ?? "");
      if (run.status !== 0) {
        console.error(run.stderr || "The OpenUI preview failed.");
        process.exit(1);
      }
      console.log(`Wrote widgets/${id}/screenshot-${theme}.png (${theme}, ${width}px, OpenUI).`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (isOpenUi) {
  runOpenUi();
  updateManifest();
  process.exit(0);
}

const MIME = {
  ".css": "text/css",
  ".html": "text/html",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

const server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  if (url.pathname.startsWith("/preview/")) {
    const theme = url.pathname.slice("/preview/".length);
    if (!PALETTES[theme]) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(buildHtml(theme));
    return;
  }
  if (!url.pathname.startsWith("/widget/")) {
    response.writeHead(404);
    response.end();
    return;
  }
  const relative = decodeURIComponent(url.pathname.slice("/widget/".length));
  const file = path.resolve(folder, relative);
  if (!file.startsWith(folder) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(response);
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
try {
  for (const theme of themes) {
    const context = await browser.newContext({
      colorScheme: theme,
      deviceScaleFactor: 2,
      viewport: { width: width + 120, height: 1400 },
      geolocation: { latitude: Number(config.latitude ?? 51.05), longitude: Number(config.longitude ?? 3.72) },
      permissions: ["geolocation"],
      locale: "en-GB"
    });
    const page = await context.newPage();
    page.on("pageerror", error => console.warn(`Widget error: ${error.message}`));
    page.on("console", message => {
      if (message.type() === "error") console.warn(`Console: ${message.text()}`);
    });
    page.on("requestfailed", request => {
      console.warn(`Request failed: ${request.url()} ${request.failure()?.errorText ?? ""}`);
    });
    await page.goto(`http://127.0.0.1:${port}/preview/${theme}`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    // Widgets that fetch can report busy state; wait for it to clear when present.
    await page.waitForFunction(() => {
      const app = document.querySelector("#app");
      return !app || app.getAttribute("aria-busy") === "false";
    }, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(wait);
    await page.evaluate(() => document.fonts.ready);
    const shot = page.locator("#shot");
    if (!(await shot.count())) throw new Error("The preview did not render #shot.");
    await shot.screenshot({ path: path.join(folder, `screenshot-${theme}.png`) });
    console.log(`Wrote widgets/${id}/screenshot-${theme}.png (${theme}, ${width}px).`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

updateManifest();

function updateManifest() {
  const generated = Object.fromEntries(themes.map(theme => [theme, `screenshot-${theme}.png`]));
  const existing = manifest.screenshots ?? {};
  const merged = {};
  for (const theme of ["light", "dark"]) {
    const value = generated[theme] ?? existing[theme];
    if (value) merged[theme] = value;
  }
  const objectText = `{\n${Object.entries(merged).map(([theme, file]) => `    "${theme}": "${file}"`).join(",\n")}\n  }`;
  let text = fs.readFileSync(manifestFile, "utf8");
  const before = text;
  text = text.replace(/,\s*\n\s*"screenshot"\s*:\s*"[^"]*"\s*(?=\n})/, "");
  text = text.replace(/\n\s*"screenshot"\s*:\s*"[^"]*",?/, "");
  if (/"screenshots"\s*:/.test(text)) {
    text = text.replace(/("screenshots"\s*:\s*)\{[\s\S]*?\n  \}/, `$1${objectText}`);
  } else {
    text = text.replace(/\n}\s*$/, `,\n  "screenshots": ${objectText}\n}\n`);
  }
  if (text !== before) {
    fs.writeFileSync(manifestFile, text);
    console.log(`Set "screenshots" in widgets/${id}/widget.json.`);
  }
}
