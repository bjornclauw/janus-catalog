// Intake of widget submissions: parse the issue form, check the bundle, build the widget files.
// Pure functions only, so they can be tested. Every problem is a plain sentence plus how to fix it.
import { CATEGORY_NAMES } from "./categories.mjs";

export const ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
export const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
export const BUNDLE_MAX_FILES = 40;
export const BUNDLE_MAX_BYTES = 400_000;
const ASSET_FILE = /^assets\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.(?:js|css)$/;
const CLASSIC = ["index.html", "style.css", "script.js"];
const SIDE_FILES = new Set(["widget.json"]);
const LICENSES = new Set(["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "MPL-2.0", "GPL-3.0-only", "GPL-3.0-or-later", "LGPL-3.0-only", "CC0-1.0", "CC-BY-4.0", "Unlicense", "0BSD"]);

/** @typedef {{ where: string, problem: string, fix?: string }} Problem */
const problem = (where, text, fix) => ({ where, problem: text, ...(fix ? { fix } : {}) });

const FIELD = {
  bundle: "Widget bundle",
  title: "Title",
  description: "Description",
  category: "Category",
  license: "License",
  tags: "Tags",
  example: "Example block",
  notes: "Notes for the README",
  rights: "Confirmation"
};
export const FORM_LABELS = FIELD;

/** GitHub issue forms render as `### Label` sections. */
export function parseIssueForm(body) {
  const sections = {};
  const parts = String(body ?? "").replace(/\r\n/g, "\n").split(/^### +/m).slice(1);
  for (const part of parts) {
    const newline = part.indexOf("\n");
    const label = (newline === -1 ? part : part.slice(0, newline)).trim();
    const value = (newline === -1 ? "" : part.slice(newline + 1)).trim();
    sections[label] = value === "_No response_" ? "" : value;
  }
  return sections;
}

export function readForm(sections) {
  const get = key => sections[FIELD[key]] ?? "";
  return {
    bundle: get("bundle"),
    title: get("title").trim(),
    description: get("description").replace(/\s+/g, " ").trim(),
    category: get("category").trim(),
    license: get("license").trim(),
    tags: get("tags"),
    example: get("example"),
    notes: get("notes"),
    rights: /^- \[[xX]\]/m.test(get("rights"))
  };
}

/** Remove the ```json fence GitHub adds around a textarea with `render: json`. */
export function unfence(text) {
  const trimmed = String(text ?? "").trim();
  const fenced = /^(`{3,}|~{3,})[a-zA-Z]*\n([\s\S]*?)\n\1\s*$/.exec(trimmed);
  return (fenced ? fenced[2] : trimmed).trim();
}

function describeJsonError(text, error) {
  const message = String(error?.message ?? "");
  const position = /position (\d+)/.exec(message)?.[1];
  const explicit = /line (\d+) column (\d+)/.exec(message);
  let line;
  let column;
  if (explicit) {
    line = Number(explicit[1]);
    column = Number(explicit[2]);
  } else if (position !== undefined) {
    const before = text.slice(0, Number(position));
    line = before.split("\n").length;
    column = before.length - before.lastIndexOf("\n");
  }
  const lines = text.split("\n");
  const excerpt = line ? (lines[line - 1] ?? "").trim().slice(0, 100) : "";
  return { line, column, excerpt };
}

const ATTACHMENT_URL = /^https:\/\/(?:github\.com\/user-attachments\/files\/\d+\/[A-Za-z0-9._%-]+|gist\.githubusercontent\.com\/[A-Za-z0-9._%/-]+)$/;

/**
 * Issue bodies are capped at 65,536 characters, so a large bundle can be attached as a text file.
 * Returns { url } for an accepted link, { rejected } for a link we will not fetch, or null for inline text.
 */
export function findBundleUrl(rawText) {
  const text = unfence(rawText);
  if (text.startsWith("{")) return null;
  const markdown = /^\[[^\]]*\]\((https?:\/\/[^)\s]+)\)$/.exec(text);
  const candidate = markdown ? markdown[1] : /^https?:\/\/\S+$/.test(text) ? text : null;
  if (!candidate) return null;
  return ATTACHMENT_URL.test(candidate) ? { url: candidate } : { rejected: candidate };
}

export const URL_REJECTED = candidate => problem(FIELD.bundle, `The link ${candidate} is not accepted.`, "Attach the bundle as a `.txt` file to this issue by dragging it into the bundle box, or paste the JSON itself. Only files attached to the issue (github.com/user-attachments) and raw gist links are fetched.");

/** Parse and check the bundle text. Returns `{ bundle, problems }`; bundle is null when it cannot be used. */
export function checkBundle(rawText) {
  const where = FIELD.bundle;
  const problems = [];
  const text = unfence(rawText);
  if (!text) {
    return { bundle: null, problems: [problem(where, "The bundle field is empty.", "Paste the whole bundle: in Janus open Manage widgets and press Copy bundle on your widget, or use Copy for Janus on a widget page of the catalogue.")] };
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const { line, column, excerpt } = describeJsonError(text, error);
    const where2 = line ? ` Near line ${line}, column ${column}${excerpt ? `: \`${excerpt}\`` : ""}.` : "";
    let fix = "Copy the bundle again with Copy bundle and paste it unchanged.";
    if (/[“”‘’]/.test(text)) fix = "The text contains curly quotes (like “ ”). They usually come from a word processor or chat app. Copy the bundle straight from Janus instead.";
    else if (!/[}\]]\s*$/.test(text)) fix = "The text looks cut off at the end. Make sure you copied all of it; very long pastes can get truncated by some apps.";
    else if (/,\s*[}\]]/.test(text)) fix = "There is a trailing comma before a closing bracket. JSON does not allow that.";
    return { bundle: null, problems: [problem(where, `The bundle is not valid JSON.${where2}`, fix)] };
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { bundle: null, problems: [problem(where, "The bundle must be one JSON object, starting with `{`.", "Copy the bundle again with Copy bundle in Janus.")] };
  }
  if (data.janusWidget !== 1) {
    return { bundle: null, problems: [problem(where, 'This is JSON, but not a Janus widget bundle: `"janusWidget": 1` is missing.', "Use Copy bundle in Janus (Manage widgets) or Copy for Janus on the catalogue. Do not paste the widget code itself; the bundle wraps all files in one text.")] };
  }

  const id = typeof data.id === "string" ? data.id : "";
  if (!ID_RE.test(id)) {
    problems.push(problem(where, `The widget id ${id ? `"${id}"` : "is missing and"} is not allowed.`, "Use 1 to 48 lowercase letters, digits, `-` or `_`, starting with a letter or digit (for example `reading-list`). Rename the widget folder in Janus and copy the bundle again."));
  }
  const rawFiles = data.files;
  if (!rawFiles || typeof rawFiles !== "object" || Array.isArray(rawFiles)) {
    problems.push(problem(where, 'The bundle has no "files" object.', "Copy the bundle again with Copy bundle in Janus."));
    return { bundle: null, problems };
  }

  const files = {};
  const names = Object.keys(rawFiles);
  if (!names.length) problems.push(problem(where, "The bundle contains no files.", "A widget needs `index.html`, `style.css` and `script.js`, or one `index.openui`."));
  if (names.length > BUNDLE_MAX_FILES) problems.push(problem(where, `The bundle has ${names.length} files; the limit is ${BUNDLE_MAX_FILES}.`, "Remove files the widget does not use."));
  let bytes = 0;
  for (const name of names) {
    const content = rawFiles[name];
    if (typeof content !== "string") {
      problems.push(problem(where, `The file \`${name}\` is not text.`, "Every file in a bundle is a text string. Images and other binary files are not supported; use inline SVG or CSS instead."));
      continue;
    }
    if (SIDE_FILES.has(name)) continue;
    if (!CLASSIC.includes(name) && name !== "index.openui" && !ASSET_FILE.test(name)) {
      problems.push(problem(where, `The file \`${name}\` is not allowed.`, "Allowed: `index.html`, `style.css`, `script.js`, `index.openui` and `assets/<name>.js` or `assets/<name>.css` (letters, digits, `.`, `_`, `-`; names up to 64 characters). Remove other files or put their contents into one of these."));
      continue;
    }
    bytes += Buffer.byteLength(content);
    files[name] = content;
  }
  if (bytes > BUNDLE_MAX_BYTES) {
    problems.push(problem(where, `The files add up to ${Math.round(bytes / 1000)} KB; the limit is ${Math.round(BUNDLE_MAX_BYTES / 1000)} KB.`, "Remove unused code or large embedded data."));
  }

  const hasOpenUi = "index.openui" in files;
  const missing = CLASSIC.filter(name => !(name in files));
  if (hasOpenUi && missing.length < CLASSIC.length) {
    problems.push(problem(where, "The bundle mixes an OpenUI program (`index.openui`) with HTML, CSS or JavaScript files.", "A widget is either an OpenUI program (`index.openui` only) or HTML, CSS and JavaScript. Remove one set."));
  } else if (!hasOpenUi && missing.length && names.length) {
    problems.push(problem(where, `The widget is missing ${missing.map(name => `\`${name}\``).join(", ")}.`, "A widget needs `index.html`, `style.css` and `script.js` (they may be nearly empty), or one `index.openui`."));
  }
  if (hasOpenUi && Object.keys(files).some(name => name.startsWith("assets/"))) {
    problems.push(problem(where, "An OpenUI widget cannot have an assets folder.", "Remove the `assets/` files from the bundle."));
  }

  let version = typeof data.version === "string" ? data.version.trim() : "";
  if (!version && typeof rawFiles["widget.json"] === "string") {
    try {
      const meta = JSON.parse(rawFiles["widget.json"]);
      if (typeof meta?.version === "string") version = meta.version.trim();
    } catch {
      // The side file is optional; ignore a broken one.
    }
  }
  if (!version) version = "1.0.0";
  if (!SEMVER_RE.test(version)) {
    problems.push(problem(where, `The version "${version}" is not a version number.`, "Use three numbers such as `1.0.0` or `1.2.3`. Change `version` in the bundle (or `widget.json` in Janus) and copy it again."));
  }

  if (problems.length) return { bundle: null, problems };
  return { bundle: { id, version, files }, problems };
}

/** Parse "key: value" lines of an example block, after the first (id) line. */
export function exampleConfig(example) {
  const config = [];
  for (const line of String(example).split(/\r?\n/).slice(1)) {
    const split = line.indexOf(":");
    if (split < 1) continue;
    const key = line.slice(0, split).trim();
    let value = line.slice(split + 1).trim();
    if (!/^[A-Za-z_$][\w$-]*$/.test(key)) continue;
    let type = "string";
    if (/^-?\d+(?:\.\d+)?$/.test(value)) type = "number";
    else if (value === "true" || value === "false") type = "boolean";
    if (/^".*"$|^'.*'$/.test(value)) value = value.slice(1, -1);
    config.push({ key, type, example: value });
  }
  return config;
}

/** Check the form fields. Returns `{ meta, problems }`. */
export function checkForm(form, id) {
  const problems = [];
  const need = (key, ok, text, fix) => {
    if (!ok) problems.push(problem(FIELD[key], text, fix));
  };
  need("rights", form.rights, "The confirmation box is not ticked.", "Tick the box to confirm you wrote the widget or have the right to share it under the license you chose.");
  need("title", form.title.length > 0 && form.title.length <= 80, form.title ? `The title is ${form.title.length} characters; the limit is 80.` : "The title is empty.", "Give the widget a short name such as `Reading list`.");
  need("description", form.description.length > 0 && form.description.length <= 300, form.description ? `The description is ${form.description.length} characters; the limit is 300.` : "The description is empty.", "Describe in one or two sentences what the widget shows or does.");
  need("category", CATEGORY_NAMES.includes(form.category), `The category "${form.category}" is not one of the allowed ones.`, `Pick one of: ${CATEGORY_NAMES.join(", ")}.`);
  need("license", LICENSES.has(form.license), `The license "${form.license}" is not accepted.`, `Pick one of: ${[...LICENSES].join(", ")}. The catalogue does not accept unlicensed code.`);

  const tags = [];
  for (const raw of form.tags.split(/[,\n]/).map(tag => tag.trim().toLowerCase()).filter(Boolean)) {
    if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(raw)) {
      problems.push(problem(FIELD.tags, `The tag "${raw}" is not allowed.`, "Tags are lowercase letters, digits and `-`, up to 32 characters, separated by commas."));
    } else if (!tags.includes(raw)) tags.push(raw);
  }
  if (tags.length > 12) problems.push(problem(FIELD.tags, `There are ${tags.length} tags; the limit is 12.`, "Keep the most useful ones."));

  const example = form.example.trim() || id || "";
  const first = example.split(/\r?\n/)[0].trim();
  if (id && first !== id) {
    problems.push(problem(FIELD.example, `The first line of the example block is "${first}", but the widget id is "${id}".`, `Start the example with the widget id, then one \`key: value\` per line:\n\`\`\`\n${id}\nkey: value\n\`\`\``));
  }
  return { meta: { tags, example }, problems };
}

/**
 * Who may submit this id. A new id is always fine. An existing widget can be updated by its
 * author or a maintainer, with a higher version.
 */
export function checkOwnership({ existing, bundle, author, association, sameFiles }) {
  const where = FIELD.bundle;
  if (!existing) return { mode: "new", problems: [] };
  const maintainer = ["OWNER", "MEMBER", "COLLABORATOR"].includes(String(association).toUpperCase());
  const owner = String(existing.author?.github ?? "").toLowerCase();
  const problems = [];
  if (!maintainer && owner !== String(author).toLowerCase()) {
    problems.push(problem(where, `A widget with the id "${bundle.id}" already exists${owner ? ` and belongs to @${owner}` : ""}.`, "Choose another id for a new widget. To change the existing one, ask its author or a maintainer to submit the update."));
    return { mode: "update", problems };
  }
  if (sameFiles) {
    problems.push(problem(where, `This bundle is identical to the published "${bundle.id}" ${existing.version}.`, "Nothing would change. Edit the widget first, raise the version, then copy the bundle again."));
  } else if (compareVersions(bundle.version, existing.version) <= 0) {
    problems.push(problem(where, `The version is ${bundle.version}, but "${bundle.id}" is already published as ${existing.version} and the code differs.`, `Raise \`version\` above ${existing.version} (for example in \`widget.json\` in Janus), then copy the bundle again.`));
  }
  return { mode: "update", problems };
}

export function compareVersions(a, b) {
  const parse = value => String(value).split("-")[0].split(".").map(Number);
  const [x, y] = [parse(a), parse(b)];
  for (let index = 0; index < 3; index += 1) {
    if ((x[index] ?? 0) !== (y[index] ?? 0)) return (x[index] ?? 0) - (y[index] ?? 0);
  }
  const pre = value => (String(value).includes("-") ? 0 : 1);
  return pre(a) - pre(b);
}

export function buildManifest({ bundle, form, meta, author, previous }) {
  const config = exampleConfig(meta.example).map(({ key, type }) => ({ key, type }));
  return {
    $schema: "../../schema/widget.schema.json",
    id: bundle.id,
    title: form.title,
    description: form.description,
    author: previous?.author ?? { name: author, github: author, url: `https://github.com/${author}` },
    license: form.license,
    version: bundle.version,
    janusApi: "1",
    category: form.category,
    tags: meta.tags,
    official: previous?.official ?? false,
    files: Object.keys(bundle.files).sort(),
    readme: "README.md",
    block: { example: meta.example, config },
    capabilities: {}
  };
}

const ACCESS_LABELS = {
  vaultRead: "Reads notes and files in your vault",
  vaultWrite: "Creates or changes notes and files",
  vaultDelete: "Deletes notes or files",
  vaultMove: "Moves or renames notes or files",
  frontmatterWrite: "Changes note properties",
  blockConfig: "Rewrites its own block settings",
  navigation: "Opens notes",
  network: "Connects to the internet",
  externalNavigation: "Opens web pages",
  storage: "Stores data in the browser",
  clipboard: "Uses the clipboard",
  downloads: "Downloads files",
  geolocation: "Reads your location",
  media: "Uses the camera or microphone",
  devices: "Talks to hardware devices",
  credentials: "Uses stored credentials",
  workers: "Runs background workers",
  notifications: "Shows notifications",
  peerToPeer: "Opens peer-to-peer connections",
  hostAccess: "Reaches Obsidian or the system directly, past the Janus API",
  filesystem: "Touches the computer's filesystem",
  shell: "Runs system commands"
};
export const accessLabel = flag => ACCESS_LABELS[flag] ?? flag;

export function buildReadme({ manifest, form, detected, hosts }) {
  const lines = [`# ${manifest.title}`, "", manifest.description, ""];
  if (form.notes.trim()) lines.push(form.notes.trim(), "");
  const config = manifest.block.config;
  if (config.length) {
    lines.push("## Config", "", "| Key | Type |", "| --- | --- |", ...config.map(item => `| \`${item.key}\` | ${item.type} |`), "");
  }
  lines.push("## Access", "");
  if (detected.length) {
    for (const flag of detected) lines.push(`- ${accessLabel(flag)}${flag === "network" && hosts.length ? ` (${hosts.join(", ")})` : ""}`);
  } else {
    lines.push("The scan found no vault, network or system access.");
  }
  lines.push("", "Detected from the source by the catalogue scan; see the audit on the widget page.", "", "## Install", "",
    "Open the widget page in the catalogue, press **Copy for Janus**, then in Obsidian run **Janus: Install widget** and paste.", "",
    "````markdown", "```janus", manifest.block.example, "```", "````", "");
  return `${lines.join("\n")}`;
}

/** Turn a raw validate.mjs message into a sentence for the contributor. */
export function friendlyValidation(raw, id) {
  const text = String(raw).replace(new RegExp(`^widgets/${id}(?:/[^:]*)?: `), "").trim();
  const rules = [
    [/^remote asset is not allowed: (.+)$/, (_m, url) => problem("Code", `The HTML loads a remote file: ${url}`, "Remote scripts and styles are not allowed. Download the file, put it in `assets/` and reference it as `./assets/<name>.js` or `./assets/<name>.css`.")],
    [/^local asset must use \.\/ inside the widget folder: (.+)$/, (_m, url) => problem("Code", `The asset path "${url}" is not relative to the widget folder.`, "Start local files with `./assets/`, for example `./assets/chart.js`.")],
    [/^asset not found: (.+)$/, (_m, url) => problem("Code", `The HTML references ${url}, but that file is not in the bundle.`, "Add the file to `assets/` in the widget folder and copy the bundle again.")],
    [/^unsafe asset path: (.+)$/, (_m, url) => problem("Code", `The asset path "${url}" is not allowed.`, "Use a plain path inside the widget folder, without `..`.")],
    [/^ES module scripts are not supported$/, () => problem("Code", "The HTML uses `<script type=\"module\">`.", "Widget scripts are classic scripts. Remove `type=\"module\"` and `import`/`export` statements.")],
    [/^script\.js does not parse: ([\s\S]+)$/, (_m, detail) => {
      const line = /script\.js:(\d+)/.exec(detail)?.[1];
      const reason = /SyntaxError: (.+)/.exec(detail)?.[1] ?? "it could not be parsed";
      return problem("Code", `script.js has a syntax error${line ? ` on line ${line}` : ""}: ${reason}.`, "Fix the syntax error in `script.js` and copy the bundle again.");
    }],
    [/^(?:[^:]+:\d+: )?cannot parse script: (.+)$/, (_m, detail) => problem("Code", `A script file has a syntax error: ${detail}`, "Fix the syntax error and copy the bundle again.")]
  ];
  for (const [pattern, make] of rules) {
    const match = pattern.exec(text);
    if (match) return make(...match);
  }
  return problem("Validation", text);
}

const mdProblem = item => `- **${item.where}:** ${item.problem}${item.fix ? `\n  ${item.fix.includes("\n") ? `How to fix: ${item.fix}`.replace(/\n/g, "\n  ") : `How to fix: ${item.fix}`}` : ""}`;

/** Markdown for the issue comment. */
export function renderReport(result, { prUrl = "" } = {}) {
  const lines = [];
  if (!result.ok) {
    lines.push("### The widget was not added yet", "", "Something in the submission needs a change. Edit this issue (the `...` menu, Edit) to fix it. The check runs again automatically.", "");
    for (const item of result.problems) lines.push(mdProblem(item));
    lines.push("", "Need help? Reply here and a maintainer will look.");
    return lines.join("\n");
  }
  lines.push(`### ${result.mode === "update" ? "Update" : "Widget"} \`${result.id}\` checked`, "");
  lines.push(prUrl ? `A pull request is ready for review: ${prUrl}` : "A pull request will be opened for review.", "");
  lines.push("A maintainer will read the code and approve it. The widget appears in the catalogue once it is merged.", "");
  const audit = result.audit ?? { detected: [], hosts: [], findings: [] };
  lines.push("**What the scan found in your code**", "");
  if (audit.detected.length) {
    for (const flag of audit.detected) lines.push(`- ${accessLabel(flag)}${flag === "network" && audit.hosts.length ? ` (${audit.hosts.join(", ")})` : ""}`);
  } else lines.push("- No vault, network or system access.");
  const notes = audit.findings.filter(item => item.level === "high" || item.level === "warn");
  if (notes.length) {
    lines.push("", "**Points a reviewer will look at**", "");
    for (const item of notes.slice(0, 12)) lines.push(`- ${item.level === "high" ? "High" : "Note"}: ${item.file}${item.line ? `:${item.line}` : ""} ${item.message}`);
  }
  if (result.warnings?.length) {
    lines.push("", "**Heads-up**", "");
    for (const item of result.warnings) lines.push(mdProblem(item));
  }
  return lines.join("\n");
}
