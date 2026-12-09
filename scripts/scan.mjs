import fs from "node:fs";
import path from "node:path";
import { Parser } from "acorn";
import * as walk from "acorn-walk";

export const CAPABILITY_FLAGS = [
  "network",
  "vaultRead", "vaultWrite", "vaultDelete", "vaultMove",
  "frontmatterWrite", "blockConfig", "navigation",
  "filesystem", "shell", "hostAccess",
  "storage", "geolocation", "clipboard", "media", "devices",
  "externalNavigation", "downloads", "peerToPeer", "credentials",
  "workers", "notifications"
];

const LOOP_TYPES = new Set([
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "WhileStatement",
  "DoWhileStatement"
]);
const ITERATION_METHODS = new Set(["map", "forEach", "filter", "reduce", "some", "every", "flatMap"]);
const DESTRUCTIVE = new Set(["delete", "trash", "remove", "rmdir", "unlink", "rm", "rmdirSync", "unlinkSync", "rmSync"]);
const MOVE = new Set(["move", "rename", "renameSync", "moveSync"]);
const FILE_ROOTS = /^(?:janus\.vault|app\.vault|app\.fileManager|this\.app\.(?:vault|fileManager)|vault|adapter|fs)(?:\.|$)/;
const FS_RECEIVERS = /^(?:fs|adapter|vault\.adapter|app\.vault\.adapter)(?:\.|$)/;
const HIGH_RISK_MODULES = new Set(["child_process", "fs", "fs/promises", "os", "process", "electron"]);
const VAULT_READ = new Set(["listNotes", "listFiles", "read", "readMany", "readJSON", "stat", "exists", "getResourcePath"]);
const VAULT_WRITE = new Set(["create", "write", "append", "prepend", "writeJSON", "createFolder", "process"]);
const NETWORK_CALLS = new Set(["fetch", "window.fetch", "XMLHttpRequest", "WebSocket", "navigator.sendBeacon"]);
const OBSIDIAN_APP = new Set([
  "vault", "workspace", "metadataCache", "fileManager", "plugins", "commands",
  "keymap", "setting", "appId", "loadLocalStorage", "saveLocalStorage", "customCss"
]);
const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/\b(?:sk|pk)-[A-Za-z0-9_-]{20,}\b/, "API key"],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/, "GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key"]
];
const IGNORED_HOSTS = new Set(["www.w3.org"]);

const finding = (level, code, message, file, line) => ({ level, code, message, file, line });

function propertyName(node) {
  if (!node) return "";
  if (node.type === "Identifier") return node.name;
  if (node.type === "PrivateIdentifier") return node.name;
  if (node.type === "Literal") return String(node.value);
  return "";
}

function memberPath(node) {
  if (!node) return "";
  if (node.type === "Identifier") return node.name;
  if (node.type === "ThisExpression") return "this";
  if (node.type === "MemberExpression") {
    const left = memberPath(node.object);
    const right = propertyName(node.property);
    return left ? `${left}.${right}` : right;
  }
  return "";
}

function ancestorsOf(ancestors) {
  return Array.isArray(ancestors) ? ancestors : [];
}

function insideLoop(ancestors) {
  return ancestors.some(node => LOOP_TYPES.has(node.type)
    || (node.type === "CallExpression" && ITERATION_METHODS.has(propertyName(node.callee?.property))));
}

function isFileCall(callee, node) {
  if (FILE_ROOTS.test(callee)) return true;
  return requiredModule(node) === "fs" || requiredModule(node) === "fs/promises";
}

function requiredModule(node) {
  const object = node.callee?.object;
  if (object?.type !== "CallExpression" || memberPath(object.callee) !== "require") return null;
  return String(object.arguments[0]?.value ?? "");
}

export function hostOf(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return null;
  try {
    return new URL(value).hostname;
  } catch {
    return null;
  }
}

/** URL fragments in a string, template literal or `+` join. */
function urlsIn(node) {
  if (!node) return [];
  if (node.type === "Literal" && typeof node.value === "string") return [node.value];
  if (node.type === "TemplateLiteral") {
    return node.quasis.map(quasi => quasi.value.cooked ?? quasi.value.raw);
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    return [...urlsIn(node.left), ...urlsIn(node.right)];
  }
  return [];
}

const result = (findings, detected, hosts) => ({
  findings,
  detected: [...detected].sort(),
  hosts: [...hosts].sort()
});

export function scanScript(source, { file = "script.js" } = {}) {
  const findings = [];
  const detected = new Set();
  const hosts = new Set();
  const mark = flag => detected.add(flag);
  const maybeHost = value => {
    const host = hostOf(value);
    if (host && !IGNORED_HOSTS.has(host)) hosts.add(host);
  };
  const addHosts = node => {
    for (const url of urlsIn(node)) maybeHost(url);
  };

  if (source.length > 512 * 1024) {
    findings.push(finding("warn", "large-script", "script is larger than 512 KB", file));
  }
  for (const [pattern, label] of SECRET_PATTERNS) {
    if (pattern.test(source)) findings.push(finding("high", "secret-like", `possible ${label} in source`, file));
  }
  const longLine = source.split(/\r?\n/).find(line => line.length > 4000);
  if (longLine) findings.push(finding("warn", "long-line", "line longer than 4000 characters; likely minified or obfuscated", file));

  let ast;
  try {
    ast = Parser.parse(source, { ecmaVersion: "latest", sourceType: "script", locations: true, allowReturnOutsideFunction: true });
  } catch (error) {
    findings.push(finding("error", "parse-error", `cannot parse script: ${error.message}`, file, error.loc?.line));
    return result(findings, detected, hosts);
  }

  const destructive = [];
  const moves = [];
  const aliases = new Map();
  const resolve = value => {
    if (!value) return value;
    const [head, ...rest] = value.split(".");
    const base = aliases.get(head);
    return base ? [base, ...rest].join(".") : value;
  };

  walk.fullAncestor(ast, (node, _state, ancestors) => {
    const parents = ancestorsOf(ancestors);
    const line = node.loc?.start?.line;

    if (node.type === "Literal" && typeof node.value === "string") {
      maybeHost(node.value);
    } else if (node.type === "TemplateElement") {
      maybeHost(node.value.cooked ?? node.value.raw);
    }

    if (node.type === "VariableDeclarator" && node.id?.type === "Identifier" && node.init
      && (node.init.type === "MemberExpression" || node.init.type === "Identifier")) {
      const value = resolve(memberPath(node.init));
      if (/^(?:janus|app)\./.test(value)) aliases.set(node.id.name, value);
      return;
    }

    if (node.type === "MemberExpression" && node.computed
      && node.property?.type !== "Literal"
      && /^(?:janus|app)(?:\.|$)/.test(resolve(memberPath(node.object)))) {
      findings.push(finding("high", "dynamic-api-access", "api member is chosen at runtime; the scanner cannot verify the call", file, line));
    }

    if (node.type === "ImportDeclaration" || node.type === "ImportExpression") {
      findings.push(finding("high", "module-import", "ES module import is not supported in a classic widget script", file, line));
      return;
    }

    if (node.type === "NewExpression") {
      const name = resolve(memberPath(node.callee));
      if (name === "Function") {
        findings.push(finding("high", "dynamic-code", "new Function creates code at runtime", file, line));
        return;
      }
      if (/(?:^|\.)(?:XMLHttpRequest|WebSocket|EventSource)$/.test(name)) {
        mark("network");
        addHosts(node.arguments[0]);
      }
      if (name === "RTCPeerConnection") mark("peerToPeer");
      if (name === "Worker" || name === "SharedWorker") mark("workers");
      if (name === "Notification") mark("notifications");
      if ((name === "Image" || name === "Audio") && urlsIn(node.arguments[0]).some(url => hostOf(url))) {
        mark("network");
        addHosts(node.arguments[0]);
      }
      return;
    }

    if (node.type === "AssignmentExpression") {
      const target = resolve(memberPath(node.left));
      if (target.endsWith(".innerHTML") || target.endsWith(".outerHTML")) {
        findings.push(finding("warn", "html-sink", `${target.split(".").pop()} writes HTML; make sure the value is trusted or sanitized`, file, line));
      }
      if (target === "location.href" || target === "window.location.href"
        || target === "location" || target === "window.location") {
        mark("externalNavigation");
      }
      if (target === "document.cookie") mark("storage");
      if ((target.endsWith(".src") || target.endsWith(".href") || target === "location")
        && typeof node.right?.value === "string"
        && hostOf(node.right.value)) {
        mark("network");
        addHosts(node.right);
      }
      if (target.endsWith(".download")) mark("downloads");
      return;
    }

    if (node.type !== "CallExpression") return;
    const callee = resolve(memberPath(node.callee));
    const property = propertyName(node.callee?.property);
    const receiver = callee.split(".").slice(0, -1).join(".");

    if (callee === "require" || callee === "window.require" || callee === "process.mainModule.require") {
      const moduleName = String(node.arguments[0]?.value ?? "unknown");
      findings.push(finding(
        HIGH_RISK_MODULES.has(moduleName) ? "high" : "warn",
        "require",
        `require("${moduleName}") bypasses the janus API`,
        file,
        line
      ));
      mark("hostAccess");
      if (moduleName === "fs" || moduleName === "fs/promises") mark("filesystem");
      if (moduleName === "child_process") mark("shell");
      return;
    }

    if (property === "eval" || callee === "eval") {
      findings.push(finding("high", "eval", "eval executes code at runtime", file, line));
      return;
    }

    if (callee === "process.exit" || callee === "process.kill") {
      findings.push(finding("high", "process-control", `${callee} controls the host process`, file, line));
      mark("shell");
      return;
    }

    if (callee.startsWith("process.")) mark("hostAccess");

    if (callee.startsWith("app.") && OBSIDIAN_APP.has(callee.split(".")[1])) {
      findings.push(finding("warn", "app-access", "direct Obsidian app access; the janus API is safer and portable", file, line));
      mark("hostAccess");
    }

    if (callee.startsWith("janus.vault.")) {
      const method = callee.split(".")[2];
      if (VAULT_READ.has(method)) mark("vaultRead");
      if (VAULT_WRITE.has(method)) mark("vaultWrite");
      if (method === "move") mark("vaultMove");
      if (DESTRUCTIVE.has(method)) mark("vaultDelete");
    }
    if (callee === "janus.frontmatter.get" || callee.startsWith("janus.metadata.")) mark("vaultRead");
    if (callee === "janus.frontmatter.update") mark("frontmatterWrite");
    if (callee === "janus.block.setConfig") mark("blockConfig");
    if (callee === "janus.navigation.open") mark("navigation");

    if (callee.startsWith("navigator.geolocation")) mark("geolocation");
    if (callee.startsWith("navigator.clipboard")) mark("clipboard");
    if (callee.startsWith("navigator.mediaDevices") || callee === "getUserMedia" || callee === "getDisplayMedia") mark("media");
    if (/^navigator\.(?:bluetooth|usb|serial|hid|nfc)/.test(callee)) mark("devices");
    if (callee.startsWith("navigator.credentials")) mark("credentials");
    if (callee === "showOpenFilePicker" || callee === "showSaveFilePicker" || callee === "showDirectoryPicker") mark("filesystem");
    if (callee.startsWith("localStorage.") || callee.startsWith("sessionStorage.") || callee.startsWith("indexedDB.")) mark("storage");
    if (callee === "window.open" || callee === "navigator.share" || callee === "location.assign" || callee === "location.replace") {
      mark("externalNavigation");
    }
    if (callee.startsWith("caches.")) mark("storage");
    if (callee.endsWith(".setAttribute")
      && ["src", "href"].includes(String(node.arguments[0]?.value ?? ""))
      && hostOf(String(node.arguments[1]?.value ?? ""))) {
      mark("network");
      addHosts(node.arguments[1]);
    }
    if (callee === "document.execCommand"
      && ["copy", "cut"].includes(String(node.arguments[0]?.value ?? ""))) {
      mark("clipboard");
    }
    if (callee === "navigator.serviceWorker.register") mark("workers");
    if (callee === "Notification.requestPermission") mark("notifications");

    if (DESTRUCTIVE.has(property) && isFileCall(callee, node)) {
      destructive.push({ callee, line, loop: insideLoop(parents) });
      findings.push(finding(
        insideLoop(parents) ? "high" : "warn",
        "delete-call",
        `${callee || "delete"} removes data; check whether it touches the vault or the filesystem${insideLoop(parents) ? " inside a loop or iteration" : ""}`,
        file,
        line
      ));
      if (FS_RECEIVERS.test(receiver) || requiredModule(node)) mark("filesystem");
      else mark("vaultDelete");
    }

    if (MOVE.has(property) && isFileCall(callee, node)) {
      moves.push({ callee, line, loop: insideLoop(parents) });
      findings.push(finding(
        insideLoop(parents) ? "high" : "warn",
        "move-call",
        `${callee || "move"} moves or renames data; check whether it touches the vault or the filesystem${insideLoop(parents) ? " inside a loop or iteration" : ""}`,
        file,
        line
      ));
      if (FS_RECEIVERS.test(receiver) || requiredModule(node)) mark("filesystem");
      else mark("vaultMove");
    }

    if (property === "innerHTML" || property === "outerHTML" || property === "insertAdjacentHTML") {
      findings.push(finding("warn", "html-sink", `${property} writes HTML; make sure the value is trusted or sanitized`, file, line));
    }

    if (callee === "document.write") {
      findings.push(finding("warn", "document-write", "document.write is unsafe for dynamic content", file, line));
    }

    if (callee === "setTimeout" && typeof node.arguments[0]?.value === "string") {
      findings.push(finding("warn", "string-timer", "setTimeout with a string executes code", file, line));
    }

    if (NETWORK_CALLS.has(callee) || /(?:^|\.)fetch$/.test(callee)) {
      mark("network");
      if (!urlsIn(node.arguments[0]).some(url => hostOf(url))) {
        findings.push(finding("info", "dynamic-network", `${callee} target is built at runtime; verify the host manually`, file, line));
        return;
      }
      addHosts(node.arguments[0]);
    }
  });

  if (destructive.some(item => item.loop)) {
    findings.push(finding("high", "mass-delete", "a delete/trash call runs inside a loop or iteration", file));
  } else if (destructive.length > 1) {
    findings.push(finding("high", "mass-delete", `${destructive.length} delete/trash calls in one script; review for bulk removal`, file));
  }
  if (moves.some(item => item.loop)) {
    findings.push(finding("high", "mass-move", "a move/rename call runs inside a loop or iteration", file));
  } else if (moves.length > 1) {
    findings.push(finding("warn", "mass-move", `${moves.length} move/rename calls in one script; review for bulk moves`, file));
  }
  return result(findings, detected, hosts);
}

export function scanHtml(source, file) {
  const findings = [];
  const detected = new Set();
  const hosts = new Set();
  if (/\son[a-z]+\s*=/i.test(source)) {
    findings.push(finding("warn", "inline-handler", "inline event handler found", file));
  }
  if (/javascript\s*:/i.test(source)) {
    findings.push(finding("high", "javascript-url", "javascript: URL found", file));
  }
  if (/<iframe\b/i.test(source)) {
    findings.push(finding("warn", "iframe", "iframe found; widgets should not embed frames", file));
  }
  if (/<(?:webview|object|embed)\b/i.test(source)) {
    findings.push(finding("high", "embedded-browser", "embedded browser or plugin element found", file));
    detected.add("hostAccess");
  }
  if (/<form\b/i.test(source)) {
    findings.push(finding("info", "form", "form found; check where it submits", file));
  }
  if (/<a\b[^>]*\bdownload\b/i.test(source)) {
    findings.push(finding("warn", "download", "download link found", file));
    detected.add("downloads");
  }
  for (const [, url] of source.matchAll(/\b(?:src|poster|data)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) {
    const host = hostOf(url);
    if (host) {
      detected.add("network");
      hosts.add(host);
    }
  }
  if (/http-equiv\s*=\s*["']?refresh/i.test(source)) {
    findings.push(finding("warn", "meta-refresh", "meta refresh can navigate the note", file));
  }
  return result(findings, detected, hosts);
}

const OPENUI_READ_TOOLS = new Set([
  "vault_notes", "vault_files", "vault_read", "vault_read_many", "vault_read_json", "vault_stat",
  "vault_exists", "vault_frontmatter", "vault_tags", "vault_aliases", "vault_headings",
  "vault_links", "vault_backlinks", "vault_today"
]);
const OPENUI_WRITE_TOOLS = new Set([
  "vault_create", "vault_write", "vault_append", "vault_prepend", "vault_replace",
  "vault_toggle_task", "vault_insert_under_heading", "vault_write_json", "vault_create_folder"
]);

/** OpenUI program: tool names in Query/Mutation calls decide the access it needs. */
export function scanOpenUi(source, file = "index.openui") {
  const findings = [];
  const detected = new Set();
  const hosts = new Set();
  const lineOf = index => source.slice(0, index).split("\n").length;
  for (const match of source.matchAll(/\b(?:Query|Mutation)\(\s*["']([A-Za-z0-9_]+)["']([^\n]*)/g)) {
    const [, tool, rest] = match;
    if (OPENUI_READ_TOOLS.has(tool)) detected.add("vaultRead");
    else if (OPENUI_WRITE_TOOLS.has(tool)) detected.add("vaultWrite");
    else if (tool === "vault_update_frontmatter") detected.add("frontmatterWrite");
    else if (tool === "vault_move") detected.add("vaultMove");
    else if (tool === "vault_delete") detected.add("vaultDelete");
    else if (tool === "vault_open") detected.add("navigation");
    else if (tool === "block_set_config") detected.add("blockConfig");
    else if (tool === "http_request") {
      detected.add("network");
      const url = rest.match(/https?:\/\/[^"'\s,}]+/i)?.[0];
      const host = url ? hostOf(url) : null;
      if (host) hosts.add(host);
      else findings.push(finding("warn", "dynamic-host", "http_request host is not a literal URL", file, lineOf(match.index)));
    } else {
      findings.push(finding("warn", "unknown-tool", `unknown OpenUI tool "${tool}"`, file, lineOf(match.index)));
    }
  }
  if (/@OpenUrl\(/.test(source)) detected.add("externalNavigation");
  for (const [, url] of source.matchAll(/["'](https?:\/\/[^"'\s]+)["']/g)) {
    const host = hostOf(url);
    if (host && !IGNORED_HOSTS.has(host)) {
      detected.add("network");
      hosts.add(host);
    }
  }
  for (const [pattern, label] of SECRET_PATTERNS) {
    if (pattern.test(source)) findings.push(finding("high", "secret", `${label} found`, file));
  }
  return result(findings, detected, hosts);
}

export function scanCss(source, file) {
  const findings = [];
  const detected = new Set();
  const hosts = new Set();
  if (/url\(\s*["']?https?:/i.test(source)) {
    findings.push(finding("high", "remote-css", "remote CSS URL found", file));
    detected.add("network");
    for (const [, url] of source.matchAll(/url\(\s*["']?(https?:\/\/[^"')]+)/gi)) {
      const host = hostOf(url);
      if (host) hosts.add(host);
    }
  }
  if (/@import\b/i.test(source)) {
    findings.push(finding("high", "css-import", "CSS @import found", file));
  }
  if (/\b(?:expression|behavior)\s*\(/i.test(source)) {
    findings.push(finding("high", "legacy-css", "legacy executable CSS found", file));
  }
  return result(findings, detected, hosts);
}

export function scanWidget(folder, manifest) {
  const findings = [];
  const detected = new Set();
  const hosts = new Set();
  const merge = part => {
    findings.push(...part.findings);
    part.detected.forEach(flag => detected.add(flag));
    part.hosts.forEach(host => hosts.add(host));
  };
  for (const relative of manifest.files ?? []) {
    if (typeof relative !== "string") continue;
    const file = path.join(folder, ...relative.split("/"));
    if (!fs.existsSync(file)) continue;
    const display = path.relative(folder, file).split(path.sep).join("/");
    if (relative.endsWith(".js")) {
      merge(scanScript(fs.readFileSync(file, "utf8"), { file: display }));
    } else if (relative.endsWith(".css")) {
      merge(scanCss(fs.readFileSync(file, "utf8"), display));
    } else if (relative.endsWith(".openui")) {
      merge(scanOpenUi(fs.readFileSync(file, "utf8"), display));
    } else if (relative.endsWith(".html")) {
      merge(scanHtml(fs.readFileSync(file, "utf8"), display));
    }
  }
  return result(findings, detected, hosts);
}
