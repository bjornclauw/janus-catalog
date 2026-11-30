import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const get = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const id = get("--id") ?? args[0];
const title = get("--title") ?? (id ? id.replace(/[-_]/g, " ") : undefined);

if (!id || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id)) {
  console.error("Usage: npm run new -- --id my-widget [--title \"My widget\"]");
  console.error("The id must be lowercase and match ^[a-z0-9][a-z0-9_-]{0,47}$.");
  process.exit(1);
}

const folder = path.join(ROOT, "widgets", id);
if (fs.existsSync(folder)) {
  console.error(`widgets/${id} already exists.`);
  process.exit(1);
}
fs.mkdirSync(folder, { recursive: true });

const manifest = {
  "$schema": "../../schema/widget.schema.json",
  id,
  title: title || id,
  description: "Describe what this widget does.",
  author: { name: "Your name" },
  license: "MIT",
  version: "1.0.0",
  janusApi: "1",
  category: "Other",
  tags: [],
  official: false,
  files: ["index.html", "style.css", "script.js"],
  readme: "README.md",
  block: {
    example: id,
    config: []
  },
  capabilities: {
    network: [],
    vaultRead: false,
    vaultWrite: false,
    filesystem: false
  }
};

fs.writeFileSync(path.join(folder, "widget.json"), `${JSON.stringify(manifest, null, 2)}\n`);
fs.writeFileSync(path.join(folder, "index.html"), `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title || id}</title>
  <meta name="description" content="Describe what this widget does.">
</head>
<body>
  <div id="app"></div>
</body>
</html>
`);
fs.writeFileSync(path.join(folder, "style.css"), `html, body {
  margin: 0;
  padding: 0;
  color: var(--text-normal);
  font-family: var(--font-text);
}
#app {
  padding: 12px;
}
`);
fs.writeFileSync(path.join(folder, "script.js"), `const app = document.getElementById("app");
app.textContent = "Hello from ${title || id}.";
`);
fs.writeFileSync(path.join(folder, "README.md"), `# ${title || id}

Describe the widget, its configuration and any network or vault access.

## Install

Copy this folder to \`<vault>/<your Janus folder>/widgets/${id}/\`.

\`\`\`\`markdown
\`\`\`ui
${id}
\`\`\`
\`\`\`\`
`);

console.log(`Created widgets/${id}.`);
console.log("Edit widget.json, README.md and the three widget files, then run npm test.");
