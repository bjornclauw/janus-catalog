import fs from "node:fs";
import path from "node:path";
import { Parser } from "acorn";
import * as walk from "acorn-walk";

const LOOP_TYPES = new Set([
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "WhileStatement",
  "DoWhileStatement"
]);
const ITERATION_METHODS = new Set(["map", "forEach", "filter", "reduce", "some", "every", "flatMap"]);
const DESTRUCTIVE = new Set(["delete", "trash", "remove", "rmdir", "unlink", "rm"]);
const MOVE = new Set(["move", "rename"]);
const HIGH_RISK_MODULES = new Set(["child_process", "fs", "fs/promises", "os", "process", "electron"]);
const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/\b(?:sk|pk)-[A-Za-z0-9_-]{20,}\b/, "API key"],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/, "GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key"]
];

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

function urlFromArgument(node) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0 && node.quasis.length === 1) {
    return node.quasis[0].value.cooked ?? node.quasis[0].value.raw;
  }
  return null;
}

function hostOf(value) {
  try {
    return new URL(value, "https://local.invalid").hostname;
  } catch {
    return null;
  }
}

function declaredHosts(capabilities) {
  const hosts = new Set();
  for (const value of capabilities?.network ?? []) {
    if (typeof value !== "string") continue;
    const host = hostOf(value);
    if (host) hosts.add(host);
  }
  return hosts;
}

export function scanScript(source, { file, capabilities }) {
  const findings = [];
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
    return findings;
  }

  const hosts = declaredHosts(capabilities);
  const destructive = [];
  const moves = [];
  const networkCalls = [];

  walk.fullAncestor(ast, (node, _state, ancestors) => {
    const parents = ancestorsOf(ancestors);
    const line = node.loc?.start?.line;

    if (node.type === "ImportDeclaration" || node.type === "ImportExpression") {
      findings.push(finding("high", "module-import", "ES module import is not supported in a classic widget script", file, line));
      return;
    }

    if (node.type === "NewExpression" && propertyName(node.callee) === "Function") {
      findings.push(finding("high", "dynamic-code", "new Function creates code at runtime", file, line));
      return;
    }

    if (node.type !== "CallExpression") return;
    const callee = memberPath(node.callee);
    const property = propertyName(node.callee?.property);
    const root = callee.split(".")[0];

    if (callee === "require" || callee === "window.require") {
      const moduleName = String(node.arguments[0]?.value ?? "unknown");
      findings.push(finding(
        HIGH_RISK_MODULES.has(moduleName) ? "high" : "warn",
        "require",
        `require("${moduleName}") bypasses the ui API`,
        file,
        line
      ));
      return;
    }

    if (callee === "eval") {
      findings.push(finding("high", "eval", "eval executes code at runtime", file, line));
      return;
    }

    if (root === "app" || callee.startsWith("app.")) {
      findings.push(finding("warn", "app-access", "direct Obsidian app access; the ui API is safer and portable", file, line));
    }

    if (DESTRUCTIVE.has(property)) {
      destructive.push({ callee, line, loop: insideLoop(parents) });
      findings.push(finding(
        insideLoop(parents) ? "high" : "warn",
        "delete-call",
        `${callee || "delete"} removes vault data${insideLoop(parents) ? " inside a loop or iteration" : ""}`,
        file,
        line
      ));
    }

    if (MOVE.has(property)) {
      moves.push({ callee, line, loop: insideLoop(parents) });
      findings.push(finding(
        insideLoop(parents) ? "high" : "warn",
        "move-call",
        `${callee || "move"} moves or renames vault data${insideLoop(parents) ? " inside a loop or iteration" : ""}`,
        file,
        line
      ));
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

    if (["fetch", "window.fetch", "XMLHttpRequest", "WebSocket", "navigator.sendBeacon"].includes(callee)) {
      const url = urlFromArgument(node.arguments[0]);
      networkCalls.push({ callee, line, url });
      if (!url) {
        findings.push(finding("info", "dynamic-network", `${callee} target is built at runtime; verify the host manually`, file, line));
        return;
      }
      const host = hostOf(url);
      if (host && !hosts.has(host)) {
        findings.push(finding("high", "undeclared-host", `network host is not declared in capabilities: ${host}`, file, line));
      }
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
  if (destructive.length && capabilities?.vaultDelete !== true) {
    findings.push(finding("high", "undeclared-delete", "script deletes or trashes vault data but capabilities.vaultDelete is not true", file));
  }
  if (moves.length && capabilities?.vaultMove !== true) {
    findings.push(finding("warn", "undeclared-move", "script moves or renames vault data but capabilities.vaultMove is not true", file));
  }
  if (!networkCalls.length && capabilities?.network?.length) {
    // The widget may load assets in another file; do not flag here.
  }
  return findings;
}

export function scanHtml(source, file) {
  const findings = [];
  if (/\son[a-z]+\s*=/i.test(source)) {
    findings.push(finding("warn", "inline-handler", "inline event handler found", file));
  }
  if (/javascript\s*:/i.test(source)) {
    findings.push(finding("high", "javascript-url", "javascript: URL found", file));
  }
  if (/<iframe\b/i.test(source)) {
    findings.push(finding("warn", "iframe", "iframe found; widgets should not embed frames", file));
  }
  if (/<form\b/i.test(source)) {
    findings.push(finding("info", "form", "form found; check where it submits", file));
  }
  if (/http-equiv\s*=\s*["']?refresh/i.test(source)) {
    findings.push(finding("warn", "meta-refresh", "meta refresh can navigate the note", file));
  }
  return findings;
}

export function scanCss(source, file) {
  const findings = [];
  if (/url\(\s*["']?https?:/i.test(source)) {
    findings.push(finding("high", "remote-css", "remote CSS URL found", file));
  }
  if (/@import\b/i.test(source)) {
    findings.push(finding("high", "css-import", "CSS @import found", file));
  }
  if (/\b(?:expression|behavior)\s*\(/i.test(source)) {
    findings.push(finding("high", "legacy-css", "legacy executable CSS found", file));
  }
  return findings;
}

export function scanWidget(folder, manifest) {
  const findings = [];
  for (const relative of manifest.files ?? []) {
    if (typeof relative !== "string") continue;
    const file = path.join(folder, ...relative.split("/"));
    if (!fs.existsSync(file)) continue;
    const display = path.relative(folder, file).split(path.sep).join("/");
    if (relative.endsWith(".js")) {
      findings.push(...scanScript(fs.readFileSync(file, "utf8"), { file: display, capabilities: manifest.capabilities }));
    } else if (relative.endsWith(".css")) {
      findings.push(...scanCss(fs.readFileSync(file, "utf8"), display));
    } else if (relative.endsWith(".html")) {
      findings.push(...scanHtml(fs.readFileSync(file, "utf8"), display));
    }
  }
  return findings;
}
