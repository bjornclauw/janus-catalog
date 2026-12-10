// Turn an issue-form submission into widgets/<id>/. Two stages, run by .github/workflows/submit.yml:
//   node scripts/intake.mjs parse  --body-file body.md --author login --association MEMBER --result out/result.json
//   node scripts/intake.mjs shots  --result out/result.json
// The bundle is data: it is parsed, checked and scanned, never executed here.
// Problems go into result.json as plain sentences for the contributor; the exit code stays 0.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scanWidget } from "./scan.mjs";
import {
  FORM_LABELS, buildManifest, buildReadme, checkBundle, checkForm, checkOwnership,
  URL_REJECTED, findBundleUrl, friendlyValidation, parseIssueForm, readForm
} from "./intake-lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const stage = args[0];
const get = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const resultFile = path.resolve(get("--result") ?? "intake-out/result.json");

function saveResult(result) {
  fs.mkdirSync(path.dirname(resultFile), { recursive: true });
  fs.writeFileSync(resultFile, `${JSON.stringify(result, null, 2)}\n`);
}

function readFolder(folder) {
  const files = {};
  if (!fs.existsSync(folder)) return files;
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files[path.relative(folder, full).split(path.sep).join("/")] = fs.readFileSync(full);
    }
  };
  walk(folder);
  return files;
}

function writeFolder(folder, files) {
  fs.rmSync(folder, { recursive: true, force: true });
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(folder, ...name.split("/"));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}

function runValidate(id) {
  const run = spawnSync(process.execPath, [path.join(ROOT, "scripts", "validate.mjs"), "--only", id, "--no-review"], { cwd: ROOT, encoding: "utf8" });
  if (run.status === 0) return [];
  const problems = [];
  try {
    const report = JSON.parse(fs.readFileSync(path.join(ROOT, "reports", "validation.json"), "utf8"));
    for (const error of report.errors) problems.push(friendlyValidation(error, id));
    for (const widget of report.widgets) {
      for (const item of widget.findings.filter(finding => finding.level === "error")) {
        problems.push(friendlyValidation(`${item.file}${item.line ? `:${item.line}` : ""}: ${item.message}`.replace(/^/, ""), id));
      }
    }
  } catch {
    problems.push({ where: "Validation", problem: (run.stderr || run.stdout || "The checks failed.").trim().slice(0, 500) });
  }
  const parsed = problems.some(item => item.problem.startsWith("script.js has a syntax error"));
  const unique = problems.filter((item, index) => problems.findIndex(other => other.problem === item.problem) === index
    && !(parsed && item.problem.startsWith("A script file has a syntax error")));
  return unique.length ? unique : [{ where: "Validation", problem: "The checks failed for a reason that could not be read.", fix: "A maintainer will take a look." }];
}

async function loadBundleText(text) {
  const link = findBundleUrl(text);
  if (!link) return { text };
  if (link.rejected) return { problems: [URL_REJECTED(link.rejected)] };
  try {
    const response = await fetch(link.url, { redirect: "follow", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    if (body.length > 1_000_000) throw new Error("the file is larger than 1 MB");
    return { text: body };
  } catch (error) {
    return { problems: [{ where: "Widget bundle", problem: `The attached bundle could not be downloaded (${error.message}).`, fix: "Attach the file again, or paste the JSON into the box." }] };
  }
}

async function parseStage() {
  const body = fs.readFileSync(get("--body-file"), "utf8");
  const author = (get("--author") ?? "").replace(/[^A-Za-z0-9-]/g, "");
  const association = get("--association") ?? "NONE";
  const fail = problems => saveResult({ ok: false, problems });

  const sections = parseIssueForm(body);
  if (!(FORM_LABELS.bundle in sections)) {
    return fail([{ where: "Issue", problem: "This issue was not created from the widget submission form.", fix: "Open a new issue with **Submit a widget** (Issues, New issue) and fill in the form." }]);
  }
  if (!author) return fail([{ where: "Issue", problem: "The issue author could not be determined.", fix: "A maintainer will take a look." }]);

  const form = readForm(sections);
  const loaded = await loadBundleText(form.bundle);
  const { bundle, problems } = loaded.problems ? { bundle: null, problems: loaded.problems } : checkBundle(loaded.text);
  const formCheck = checkForm(form, bundle?.id ?? null);
  if (!bundle) return fail([...problems, ...formCheck.problems]);

  const folder = path.join(ROOT, "widgets", bundle.id);
  const before = readFolder(folder);
  let previous = null;
  if (before["widget.json"]) {
    try {
      previous = JSON.parse(before["widget.json"].toString("utf8"));
    } catch {
      previous = null;
    }
  }
  const sameFiles = previous !== null && Object.entries(bundle.files).every(([name, content]) => before[name]?.toString("utf8") === content)
    && Object.keys(before).filter(name => /^(?:index\.|style\.|script\.|assets\/)/.test(name)).length === Object.keys(bundle.files).length;

  const ownership = checkOwnership({ existing: previous, bundle, author, association, sameFiles });
  if (ownership.problems.length) return fail([...formCheck.problems, ...ownership.problems]);

  // Check the code even when the form has problems, so the contributor sees everything at once.
  const lenient = formCheck.problems.length > 0;
  const useForm = lenient ? { ...form, title: form.title || "Widget", description: form.description || "Widget", category: "Display", license: "MIT" } : form;
  const useMeta = lenient ? { tags: [], example: bundle.id } : formCheck.meta;
  const manifest = buildManifest({ bundle, form: useForm, meta: useMeta, author, previous });
  const scratch = { ...before };
  const runtime = Object.fromEntries(Object.entries(bundle.files).map(([name, content]) => [name, Buffer.from(content)]));
  // Update: keep README and anything else the maintainers added; replace runtime files.
  const keep = Object.fromEntries(Object.entries(before).filter(([name]) => !/^(?:index\.|style\.css$|script\.js$|assets\/|widget\.json$|screenshot-)/.test(name)));
  writeFolder(folder, { ...keep, ...runtime, "widget.json": Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`) });

  const scan = scanWidget(folder, manifest);
  if (!keep["README.md"]) {
    fs.writeFileSync(path.join(folder, "README.md"), buildReadme({ manifest, form: useForm, detected: scan.detected, hosts: scan.hosts }));
  }

  const validation = runValidate(bundle.id);
  if (validation.length || lenient) {
    if (Object.keys(scratch).length) writeFolder(folder, scratch);
    else fs.rmSync(folder, { recursive: true, force: true });
    return fail([...formCheck.problems, ...validation]);
  }

  saveResult({
    ok: true,
    id: bundle.id,
    mode: ownership.mode,
    title: manifest.title,
    version: manifest.version,
    openui: "index.openui" in bundle.files,
    problems: [],
    warnings: [],
    audit: { detected: scan.detected, hosts: scan.hosts, findings: scan.findings }
  });
  console.log(`Prepared widgets/${bundle.id} (${ownership.mode}).`);
}

function shotsStage() {
  const result = JSON.parse(fs.readFileSync(resultFile, "utf8"));
  if (!result.ok) return;
  const run = spawnSync(process.execPath, [path.join(ROOT, "scripts", "screenshot.mjs"), "--id", result.id], { cwd: ROOT, encoding: "utf8" });
  const output = `${run.stdout}\n${run.stderr}`.trim();
  if (run.status !== 0) {
    const detail = output.split("\n").filter(Boolean).slice(-6).join("\n").slice(0, 900);
    if (result.openui) {
      result.ok = false;
      result.problems = [{
        where: "Widget bundle",
        problem: `The OpenUI program could not be rendered, so no screenshots were made:\n\`\`\`\n${detail}\n\`\`\``,
        fix: "Open the widget in Janus and fix the error shown there (the OpenUI program must render with the official component pack), then copy the bundle again."
      }];
    } else {
      result.warnings.push({
        where: "Screenshots",
        problem: `Screenshots could not be generated automatically:\n\`\`\`\n${detail}\n\`\`\``,
        fix: "Widgets that need real vault data may not render in the preview. A maintainer can add screenshots by hand."
      });
    }
  } else {
    const warned = output.split("\n").filter(line => /^(?:Widget error|Console|Request failed)/.test(line)).slice(0, 4);
    if (warned.length) {
      result.warnings.push({ where: "Screenshots", problem: `The preview reported:\n\`\`\`\n${warned.join("\n")}\n\`\`\``, fix: "Usually harmless (the preview has no real vault or network), but check the widget still works in Janus." });
    }
  }
  const validation = result.ok ? runValidate(result.id) : [];
  if (validation.length) {
    result.ok = false;
    result.problems = validation;
  }
  saveResult(result);
}

if (stage === "parse") await parseStage();
else if (stage === "shots") shotsStage();
else {
  console.error("Usage: node scripts/intake.mjs parse|shots ...");
  process.exit(2);
}
