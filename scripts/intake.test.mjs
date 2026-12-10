import test from "node:test";
import assert from "node:assert/strict";
import {
  checkBundle, checkForm, findBundleUrl, checkOwnership, compareVersions, exampleConfig,
  friendlyValidation, parseIssueForm, readForm, renderReport, unfence
} from "./intake-lib.mjs";

const bundle = (extra = {}) => JSON.stringify({
  janusWidget: 1, id: "clock", version: "1.0.0",
  files: { "index.html": "<div></div>", "style.css": "", "script.js": "" }, ...extra
});

test("parseIssueForm reads sections and treats _No response_ as empty", () => {
  const sections = parseIssueForm("### Widget bundle\n\n```json\n{}\n```\n\n### Tags\n\n_No response_\n\n### Confirmation\n\n- [X] ok\n");
  assert.equal(sections["Tags"], "");
  const form = readForm(sections);
  assert.equal(form.rights, true);
  assert.equal(unfence(form.bundle), "{}");
});

test("checkBundle accepts a good bundle and a fenced one", () => {
  assert.equal(checkBundle(bundle()).bundle.id, "clock");
  assert.equal(checkBundle(`\`\`\`json\n${bundle()}\n\`\`\``).bundle.version, "1.0.0");
  const openui = checkBundle(JSON.stringify({ janusWidget: 1, id: "a", files: { "index.openui": "root = Stack([])", "widget.json": "{\"version\":\"2.1.0\"}" } }));
  assert.equal(openui.bundle.version, "2.1.0");
  assert.deepEqual(Object.keys(openui.bundle.files), ["index.openui"]);
});

test("checkBundle explains JSON problems", () => {
  assert.match(checkBundle("").problems[0].problem, /empty/);
  const curly = checkBundle('{"janusWidget": 1, “id”: "x"}');
  assert.match(curly.problems[0].fix, /curly quotes/);
  const cut = checkBundle('{"janusWidget": 1, "id": "x", "files": {');
  assert.match(cut.problems[0].fix, /cut off/);
  const comma = checkBundle('{"janusWidget": 1,\n "id": "x",\n}');
  assert.match(comma.problems[0].problem, /line 3/);
  assert.match(comma.problems[0].fix, /trailing comma/);
  assert.match(checkBundle("[1]").problems[0].problem, /one JSON object/);
  assert.match(checkBundle('{"id": "x"}').problems[0].problem, /janusWidget/);
});

test("checkBundle lists every structural problem", () => {
  const result = checkBundle(JSON.stringify({ janusWidget: 1, id: "Bad Id", version: "one", files: { "index.html": "x", "evil.exe": "y", "assets/a.js": 3 } }));
  const text = result.problems.map(item => item.problem).join("\n");
  assert.match(text, /widget id "Bad Id"/);
  assert.match(text, /`evil\.exe` is not allowed/);
  assert.match(text, /`assets\/a\.js` is not text/);
  assert.match(text, /missing `style\.css`, `script\.js`/);
  assert.match(text, /version "one"/);
  const mixed = checkBundle(JSON.stringify({ janusWidget: 1, id: "m", files: { "index.openui": "x", "script.js": "y" } }));
  assert.match(mixed.problems[0].problem, /mixes an OpenUI program/);
});

test("checkForm names each wrong field", () => {
  const form = { title: "", description: "x".repeat(301), category: "Nope", license: "WTFPL", tags: "Good, BAD tag", example: "other\nkey: 1", rights: false, notes: "" };
  const { problems } = checkForm(form, "clock");
  const where = problems.map(item => item.where);
  for (const field of ["Confirmation", "Title", "Description", "Category", "License", "Tags", "Example block"]) assert.ok(where.includes(field), field);
  const ok = checkForm({ ...form, title: "T", description: "d", category: "Display", license: "MIT", tags: "a, b", example: "", rights: true }, "clock");
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.meta.example, "clock");
});

test("checkOwnership guards existing widgets", () => {
  const existing = { version: "1.0.0", author: { github: "alice" } };
  const b = version => ({ id: "clock", version });
  assert.equal(checkOwnership({ existing: null, bundle: b("1.0.0"), author: "x", association: "NONE" }).mode, "new");
  assert.match(checkOwnership({ existing, bundle: b("2.0.0"), author: "mallory", association: "NONE" }).problems[0].problem, /belongs to @alice/);
  assert.deepEqual(checkOwnership({ existing, bundle: b("1.1.0"), author: "Alice", association: "NONE" }).problems, []);
  assert.deepEqual(checkOwnership({ existing, bundle: b("1.1.0"), author: "bob", association: "MEMBER" }).problems, []);
  assert.match(checkOwnership({ existing, bundle: b("1.0.0"), author: "alice", association: "NONE" }).problems[0].problem, /already published as 1\.0\.0/);
  assert.match(checkOwnership({ existing, bundle: b("1.0.0"), author: "alice", association: "NONE", sameFiles: true }).problems[0].problem, /identical/);
});

test("versions compare and example config is typed", () => {
  assert.ok(compareVersions("1.2.0", "1.1.9") > 0);
  assert.ok(compareVersions("1.0.0-beta", "1.0.0") < 0);
  assert.deepEqual(exampleConfig("w\nn: 3\nflag: true\nname: \"x\"\n???"), [
    { key: "n", type: "number", example: "3" },
    { key: "flag", type: "boolean", example: "true" },
    { key: "name", type: "string", example: "x" }
  ]);
});

test("friendlyValidation rewrites validator messages", () => {
  assert.match(friendlyValidation("remote asset is not allowed: https://a.test/x.js", "w").problem, /remote file/);
  assert.match(friendlyValidation("widgets/w: asset not found: ./assets/a.js", "w").problem, /not in the bundle/);
  assert.match(friendlyValidation("script.js does not parse: /x/widgets/w/script.js:4\nlet x = ;\n^\nSyntaxError: Unexpected token ';'", "w").problem, /line 4: Unexpected token/);
  assert.equal(friendlyValidation("something else", "w").problem, "something else");
});

test("renderReport shows problems with fixes and the audit on success", () => {
  const failed = renderReport({ ok: false, problems: [{ where: "Title", problem: "The title is empty.", fix: "Give it a name." }] });
  assert.match(failed, /not added yet/);
  assert.match(failed, /\*\*Title:\*\* The title is empty\.\n  How to fix: Give it a name\./);
  const ok = renderReport({ ok: true, id: "clock", mode: "new", audit: { detected: ["network", "vaultDelete"], hosts: ["api.test"], findings: [{ level: "high", file: "script.js", line: 3, message: "Deletes in a loop" }] }, warnings: [] }, { prUrl: "https://x/pr/1" });
  assert.match(ok, /https:\/\/x\/pr\/1/);
  assert.match(ok, /Connects to the internet \(api\.test\)/);
  assert.match(ok, /Deletes notes or files/);
  assert.match(ok, /High: script\.js:3/);
});

test("findBundleUrl accepts attachments and gists only", () => {
  assert.equal(findBundleUrl(bundle()), null);
  assert.deepEqual(findBundleUrl("[bundle.txt](https://github.com/user-attachments/files/123/bundle.txt)"), { url: "https://github.com/user-attachments/files/123/bundle.txt" });
  assert.deepEqual(findBundleUrl("https://gist.githubusercontent.com/a/b/raw/c/bundle.json"), { url: "https://gist.githubusercontent.com/a/b/raw/c/bundle.json" });
  assert.deepEqual(findBundleUrl("https://evil.example/x.json"), { rejected: "https://evil.example/x.json" });
});
