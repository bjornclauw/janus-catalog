import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scanCss, scanHtml, scanOpenUi, scanScript, scanWidget } from "./scan.mjs";

const codes = findings => findings.map(item => item.code);

test("detects a mass delete inside a loop", () => {
  const { findings, detected } = scanScript(`
    async function run(paths) {
      for (const path of paths) {
        await janus.vault.delete(path);
      }
    }
  `, { file: "script.js" });
  assert.equal(codes(findings).includes("delete-call"), true);
  assert.equal(codes(findings).includes("mass-delete"), true);
  assert.equal(detected.includes("vaultDelete"), true);
  assert.equal(findings.find(item => item.code === "delete-call")?.level, "high");
});

test("detects a move inside forEach", () => {
  const { findings, detected } = scanScript(`
    items.forEach(item => janus.vault.move(item.path, item.next));
  `, { file: "script.js" });
  assert.equal(codes(findings).includes("move-call"), true);
  assert.equal(detected.includes("vaultMove"), true);
});

test("detects require, dynamic code and imports", () => {
  const { findings, detected } = scanScript(`
    const cp = require("child_process");
    eval("1");
    new Function("return 1");
  `, { file: "script.js" });
  const found = codes(findings);
  assert.equal(found.includes("require"), true);
  assert.equal(found.includes("eval"), true);
  assert.equal(found.includes("dynamic-code"), true);
  assert.equal(detected.includes("hostAccess"), true);
  assert.equal(detected.includes("shell"), true);
});

test("collects network hosts from literals, templates and joins", () => {
  const { findings, detected, hosts } = scanScript(`
    const params = new URLSearchParams();
    window.fetch(\`https://api.open-meteo.com/v1/forecast?\${params.toString()}\`);
    window.fetch("https://geocoding.example/v1/search?name=" + city);
  `, { file: "script.js" });
  assert.equal(detected.includes("network"), true);
  assert.deepEqual(hosts, ["api.open-meteo.com", "geocoding.example"]);
  assert.equal(codes(findings).includes("dynamic-network"), false);
});

test("finds a host built in a helper that fetch calls later", () => {
  const { findings, detected, hosts } = scanScript(`
    function forecastUrl(params) {
      return \`https://api.open-meteo.com/v1/forecast?\${params}\`;
    }
    fetch(forecastUrl(search));
  `, { file: "script.js" });
  assert.equal(detected.includes("network"), true);
  assert.deepEqual(hosts, ["api.open-meteo.com"]);
  assert.equal(codes(findings).includes("dynamic-network"), true);
});

test("reports a network call whose host is built at runtime", () => {
  const { findings, detected } = scanScript(`
    fetch(base + "/collect");
  `, { file: "script.js" });
  assert.equal(detected.includes("network"), true);
  assert.equal(codes(findings).includes("dynamic-network"), true);
});

test("does not treat widget state, browser storage, the cache or the DOM as vault deletes", () => {
  const { findings, detected } = scanScript(`
    janus.state.delete("city");
    localStorage.removeItem("city");
    caches.delete("weather");
    card.remove();
    list.forEach(item => item.remove());
  `, { file: "script.js" });
  assert.equal(codes(findings).includes("delete-call"), false);
  assert.equal(detected.includes("vaultDelete"), false);
});

test("marks filesystem deletes and moves", () => {
  const { findings, detected } = scanScript(`
    require("fs").rmSync(path, { force: true });
    const fs = require("fs");
    fs.rename(oldPath, newPath);
  `, { file: "script.js" });
  const found = codes(findings);
  assert.equal(found.includes("delete-call"), true);
  assert.equal(found.includes("move-call"), true);
  assert.equal(detected.includes("filesystem"), true);
  assert.equal(detected.includes("vaultDelete"), false);
  assert.equal(detected.includes("vaultMove"), false);
});

test("detects workers, notifications, clipboard and downloads", () => {
  const { findings, detected } = scanScript(`
    new Worker("./assets/job.js");
    navigator.serviceWorker.register("./sw.js");
    new Notification("Done");
    document.execCommand("copy");
    link.download = "export.csv";
  `, { file: "script.js" });
  assert.equal(detected.includes("workers"), true);
  assert.equal(detected.includes("notifications"), true);
  assert.equal(detected.includes("clipboard"), true);
  assert.equal(detected.includes("downloads"), true);
  assert.equal(codes(findings).includes("module-import"), false);
});

test("maps every janus namespace call to detected access", () => {
  const { detected } = scanScript(`
    janus.vault.getResourcePath("a.md");
    janus.vault.process("a.md", text => text);
    janus.metadata.backlinks("a.md");
    janus.navigation.open("a.md");
    janus.block.setConfig({ city: "Gent" });
    janus.frontmatter.update("a.md", { status: "done" });
  `, { file: "script.js" });
  for (const flag of ["vaultRead", "vaultWrite", "navigation", "blockConfig", "frontmatterWrite"]) {
    assert.equal(detected.includes(flag), true, flag);
  }
});

test("resolves aliases of janus and app", () => {
  const { detected } = scanScript(`
    const vault = janus.vault;
    vault.delete("a.md");
    const noteVault = vault;
    noteVault.move("a.md", "b.md");
  `, { file: "script.js" });
  assert.equal(detected.includes("vaultDelete"), true);
  assert.equal(detected.includes("vaultMove"), true);
});

test("flags runtime-chosen api members and eval indirections", () => {
  const { findings } = scanScript(`
    const method = pick();
    janus.vault[method]("a.md");
    window.eval("alert(1)");
  `, { file: "script.js" });
  const found = codes(findings);
  assert.equal(found.includes("dynamic-api-access"), true);
  assert.equal(found.includes("eval"), true);
});

test("detects access in HTML and CSS", () => {
  const html = scanHtml('<button onclick="go()">Run</button><iframe src="x"></iframe><img src="https://img.example/a.png">', "index.html");
  assert.equal(codes(html.findings).includes("inline-handler"), true);
  assert.equal(codes(html.findings).includes("iframe"), true);
  assert.equal(html.detected.includes("network"), true);
  assert.deepEqual(html.hosts, ["img.example"]);

  const css = scanCss("@import url('https://cdn.example/a.css');", "style.css");
  assert.equal(css.detected.includes("network"), true);
  assert.deepEqual(css.hosts, ["cdn.example"]);
});

test("flags embedded browsers as host access", () => {
  const { findings, detected } = scanHtml("<webview src=\"x\"></webview>", "index.html");
  assert.equal(codes(findings).includes("embedded-browser"), true);
  assert.equal(detected.includes("hostAccess"), true);
});

test("scanWidget merges detection across the widget files", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "janus-scan-"));
  fs.writeFileSync(path.join(folder, "index.html"), '<img src="https://img.example/pixel.gif">');
  fs.writeFileSync(path.join(folder, "style.css"), "body{color:red}");
  fs.writeFileSync(path.join(folder, "script.js"), "janus.vault.readJSON('a.json');");
  const { findings, detected, hosts } = scanWidget(folder, { files: ["index.html", "style.css", "script.js"] });
  assert.equal(findings.length, 0);
  assert.equal(detected.includes("vaultRead"), true);
  assert.equal(detected.includes("network"), true);
  assert.deepEqual(hosts, ["img.example"]);
  fs.rmSync(folder, { recursive: true, force: true });
});

test("scans an OpenUI program by the tools it calls", () => {
  const { detected, hosts, findings } = scanOpenUi(`
    $q = "x"
    notes = Query("vault_notes", {folder: "A"}, {rows: [], total: 0})
    save = Mutation("vault_append", {path: "Janus/data/a.md", text: "x"})
    fm = Mutation("vault_update_frontmatter", {path: "a.md", values: {a: 1}})
    cfg = Mutation("block_set_config", {city: $q})
    net = Query("http_request", {url: "https://api.example.com/v1"}, {})
    go = Action([@OpenUrl("https://example.org/")])
  `);
  assert.deepEqual(detected, [
    "blockConfig", "externalNavigation", "frontmatterWrite", "network", "vaultRead", "vaultWrite"
  ]);
  assert.deepEqual(hosts, ["api.example.com", "example.org"]);
  assert.deepEqual(findings, []);
});

test("flags unknown OpenUI tools and dynamic hosts", () => {
  const { findings } = scanOpenUi('a = Query("vault_nuke", {}, {})\nb = Query("http_request", {url: $u}, {})');
  assert.deepEqual(codes(findings).sort(), ["dynamic-host", "unknown-tool"]);
});

test("scanWidget scans index.openui", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "janus-openui-"));
  fs.writeFileSync(path.join(folder, "index.openui"), 'n = Mutation("vault_delete", {path: "a.md"})');
  const { detected } = scanWidget(folder, { files: ["index.openui"] });
  assert.deepEqual(detected, ["vaultDelete"]);
});
