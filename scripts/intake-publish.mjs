// Copy a checked submission from the build job's artifact into the working tree.
// The artifact came from a job that ran contributor code, so it is checked against a whitelist first.
//   node scripts/intake-publish.mjs --stage stage
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ID_RE } from "./intake-lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const stage = path.resolve(args[args.indexOf("--stage") + 1] ?? "stage");

const result = JSON.parse(fs.readFileSync(path.join(stage, "result.json"), "utf8"));
if (!result.ok) {
  console.log("not-ok");
  process.exit(0);
}
if (!ID_RE.test(result.id)) throw new Error(`Bad widget id in the result: ${result.id}`);

const source = path.join(stage, "widgets", result.id);
const ALLOWED = /^(?:index\.html|style\.css|script\.js|index\.openui|widget\.json|README\.md|CHANGELOG\.md|screenshot-(?:light|dark)\.png|assets\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.(?:js|css))$/;
const files = [];
const walk = dir => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symbolic link in the submission: ${entry.name}`);
    if (entry.isDirectory()) walk(full);
    else files.push(path.relative(source, full).split(path.sep).join("/"));
  }
};
walk(source);
const rejected = files.filter(name => !ALLOWED.test(name));
if (rejected.length) throw new Error(`Unexpected files in the submission: ${rejected.join(", ")}`);
if (fs.readdirSync(path.join(stage, "widgets")).some(name => name !== result.id)) throw new Error("The submission contains more than one widget folder.");

const target = path.join(ROOT, "widgets", result.id);
fs.rmSync(target, { recursive: true, force: true });
for (const name of files) {
  const out = path.join(target, ...name.split("/"));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.copyFileSync(path.join(source, ...name.split("/")), out);
}
console.log(`ok ${result.id}`);
