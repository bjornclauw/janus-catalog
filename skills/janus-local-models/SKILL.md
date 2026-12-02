---
name: janus-local-models
description: Self-contained Janus widget-authoring guide for local models, covering the output contract, API cheat sheet, inline blocks and common patterns.
---

# Janus - widget authoring guide for local models

> Use this when one self-contained reference is enough. For the full agent skill, use `janus-widgets`.

You are writing a self-contained widget for Obsidian. The widget is plain HTML, CSS and JavaScript loaded by the Janus plugin. It is rendered directly in the note inside a Shadow DOM and has full Obsidian privileges, like DataviewJS.

The widget API is version 1. Use the methods in this guide; do not invent methods. `types/janus-widgets.d.ts` in the repository has the TypeScript signatures.

Use normal web APIs. Do not use DataviewJS.

## Choose the surface first

- Content that stays in the note → HTML and CSS.
- Show/hide in place → `hidden`.
- Pick one value → native `<select>`.
- Floating list of actions → `<div role="menu" hidden>`.
- Floating form or panel → `<div role="dialog" hidden>`.
- Question with confirm/cancel → `<div role="alertdialog" hidden>`.
- Short text hint → `title`; rich tooltip or preview → `popover`.
- App notice or native yes/no → `janus.notify` / `janus.confirm`.
- Vault, state, events or config → `janus.*`.

Janus moves `role="menu"`, `role="dialog"` and `role="alertdialog"` outside the widget while visible, closes them on outside click, Escape and resize (a menu also on note scroll), and returns focus. It leaves `popover` and native `<dialog>` alone. Do not use `data-janus-layer`; it does not exist.

## Output contract

Produce exactly these files inside `Janus/widgets/<widget-id>/`:

| File | Purpose |
| --- | --- |
| `index.html` | Markup only |
| `style.css` | Styling |
| `script.js` | Logic, an IIFE |

`<widget-id>`: starts with a letter or digit, then up to 47 letters, digits, `_` or `-`.

No placeholders, no `<script>` tags in `index.html`, no `widget.json`.

Add `<title>`, `<meta name="description">` and `<meta name="icon">` in the head. The empty-block picker uses them for the card; without them it falls back to the folder name and the first letter of the title. There is no live preview.

The plugin mounts the `<body>` markup into a Shadow DOM, injects `style.css`, and executes `script.js` with these parameters:

```js
((janus, root, host, document, window) => {
  // root = ShadowRoot
  // host = element in the note
  // document/window = scoped proxies
})(...);
```

Use `root.querySelector(...)` or `document.getElementById(...)`; both search inside the widget. `html, body` CSS works inside the shadow root; `:root` does not.

Scripts run after the markup is mounted. `document.readyState` is `"complete"`, and `DOMContentLoaded` listeners are fired immediately, so both `init()` and `document.addEventListener("DOMContentLoaded", init)` work.

## Inline blocks

When the user wants a one-off UI in a note, you may output a single `janus` code block instead of three widget files. It must start with `@inline` on the first line:

````markdown
```janus
@inline
<div id="app">Loading…</div>
<style>
#app { padding: 12px; }
</style>
<script>
document.getElementById("app").textContent = `Today: ${janus.dates.today()}`;
</script>
```
````

Rules:

- `@inline` must be the first line. Without it, the block is treated as a widget name and shows an error; the plugin does not guess from the HTML.
- Put one HTML document or fragment in the block, with embedded `<style>` and `<script>`. The plugin extracts them and runs the scripts with the same `janus`, `root`, `host`, `document` and `window` parameters.
- Inline config is optional. Put `@config` on its own line after the code, then `key: value` lines. `janus.context.config` gets those values, and `janus.block.setConfig` can edit them. Without `@config`, an inline block has no config and `janus.block.setConfig` returns `CONFIG_UNSUPPORTED`. Values are single-line; Janus encodes multiline or whitespace-sensitive strings as `@json "..."` and decodes them for the widget.
- The Live Preview header is automatic. Add `chrome: none` to the config when the design must start at the top edge; it has no effect on reading view or PDF, and `chrome` is a reserved key.
- Wrap buttons, toolbars and other controls in `<div class="janus-no-print">`; Janus hides it in print and PDF export, while the rest of the content prints.
- Set `min-height` only as an override for async or unusually tall widgets (`18rem`, `38rem`, `240px`). Janus measures the rendered widget and reuses that height for the loading skeleton while it reads files and local assets.
- Vault-local classic assets are allowed. A named widget keeps them in its own folder: `<script src="./assets/library.js"></script>` and `<link rel="stylesheet" href="./assets/shared.css">`. Inline blocks use a vault-relative path to a file you chose, for example `Janus/widgets/my-widget/assets/library.js`. Do not use remote URLs or ES modules. `@config` values are data, not asset declarations.
- If the code contains triple backticks, use four or more backticks around the `janus` block.
- Use a widget instead when the UI will be reused, needs configuration, or should appear in the picker.
- If the UI displays frontmatter, subscribe to `janus.events.on("metadata", …)` and `janus.events.on("modify", …)` and re-render. A rendered block does not re-run when the Properties panel edits frontmatter.

Local scripts and styles run in document order. Saving an inline block as a widget keeps its `<script src>` tags in `index.html` and copies `@config` lines into the replacement widget block.

## Capabilities and responsibilities

- The widget runs in the Obsidian page with full plugin privileges. It can access `app`, `require`, the network and the filesystem.
- Prefer the `janus` API for vault work. It validates paths and keeps code portable.
- Do not use `app`, `require`, `child_process` or raw filesystem access unless the user explicitly asks for it.
- Mention any network or external-resource use clearly; offline widgets are faster and safer.
- The `janus` API is a convenience layer, not a sandbox.

## Minimal skeleton

```html
<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>My dashboard</title>
  <meta name="description" content="Short description for the picker.">
  <meta name="icon" content="🧩">
</head>
<body>
  <main id="app">
    <header class="head">
      <h2 id="title">Dashboard</h2>
      <button id="refresh" type="button">Refresh</button>
    </header>
    <div id="content">Loading…</div>
    <div id="message" role="status"></div>
  </main>
</body>
</html>
```

```css
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: transparent;
  color: var(--text-normal);
  font-family: var(--font-text);
}
#app { display: flex; flex-direction: column; gap: 10px; }
.card {
  border: 1px solid var(--background-modifier-border);
  border-radius: 10px;
  padding: 12px;
  background: var(--background-secondary);
}
.muted { color: var(--text-muted); font-size: .8rem; }
button {
  font: inherit;
  border: 1px solid var(--background-modifier-border);
  background: var(--background-primary);
  color: var(--text-normal);
  border-radius: 8px;
  padding: 5px 10px;
  cursor: pointer;
}
button:hover { border-color: var(--interactive-accent); color: var(--text-accent); }
```

```js
(() => {
  const $ = id => root.querySelector("#" + id);

  function setMessage(text) {
    $("message").textContent = text || "";
  }

  async function render() {
    try {
      const notes = await janus.vault.listNotes("journal");
      const content = $("content");
      content.replaceChildren();

      const card = document.createElement("div");
      card.className = "card";
      card.textContent = `${notes.length} notes in journal`;
      content.append(card);

      setMessage("");
    } catch (error) {
      setMessage(`Error: ${error.message}`);
    }
  }

  $("refresh").addEventListener("click", render);
  render();
})();
```

## API cheat sheet

```js
// Context
janus.context.widget        // string
janus.context.sourcePath    // path of the note containing the widget
janus.context.config        // object from "key: value" lines

// Read
await janus.vault.listNotes("journal", { recursive: true })
// [{ path, name, frontmatter }]
await janus.vault.listNotes("journal", { fields: ["date", "start", "stop"] })
await janus.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15"
})
// [{ path, name, date, frontmatter }]
await janus.vault.listFiles("Janus/data")
// [{ path, name, extension, size, mtime }]
await janus.vault.read("journal/11-11-2026.md")
await janus.vault.readMany(paths)        // max 200
await janus.vault.readJSON("Janus/data/x.json")
await janus.vault.stat(path)             // { exists, type, mtime, ... } or null
await janus.vault.exists(path)

// Write
await janus.vault.create(path, text)     // fails if it exists
await janus.vault.write(path, text, { expectedMtime }) // create or overwrite
await janus.vault.append(path, text)
await janus.vault.prepend(path, text)
await janus.vault.createFolder(path)
await janus.vault.move(path, newPath)
await janus.vault.delete(path)           // trash, may ask confirmation
await janus.vault.writeJSON(path, value, { expectedMtime })

// Frontmatter
await janus.frontmatter.get(path?)                       // path defaults to sourcePath
await janus.frontmatter.update(path?, patch)             // null deletes a key

// Current widget block config
await janus.block.setConfig({ title: "Root cause", number: 2 })
await janus.block.setConfig({ subtitle: null })          // null removes the line

// Navigation and dates
await janus.navigation.open(path, { newPane: false })
await janus.dates.today()                // "2026-11-11", local time

// Events
const off = janus.events.on("modify", payload => { /* payload.path */ });
off();
// names: modify, create, delete, rename, metadata

// UI state (survives a re-render, in memory only)
await janus.state.get("collapsed")       // value or null
await janus.state.set("collapsed", true)
await janus.state.delete("collapsed")
await janus.state.clear()

// Obsidian UI
janus.notify("Saved")
await janus.confirm("Delete this note?") // boolean

// Lifecycle
janus.onUnload(() => clearInterval(timer))
```

## Network, browser APIs and Obsidian internals

Widgets run directly in the Obsidian page, so these are available:

- `fetch` for network requests (for example the Open-Meteo weather API);
- `navigator.geolocation`, `localStorage` and other browser APIs;
- `app` for Obsidian internals such as `app.commands`, `app.workspace` and `app.vault`;
- `require` on desktop.

Prefer `janus` for vault work. Use `fetch` only when the dashboard needs live external data, cache responses with `localStorage`, and clean up timers/requests with `janus.onUnload`. The catalogue weather widget is a working example.

## Common patterns

### Read many notes once

```js
const notes = await janus.vault.listNotes("journal");
const wanted = notes.filter(note => note.frontmatter.date);
const contents = await janus.vault.readMany(wanted.map(note => note.path));
```

Prefer `listNotes` + `readMany` over a loop of `read` calls.

### Read one week

```js
const notes = await janus.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15",
  fields: ["date", "start", "stop"]
});
// [{ path, name, date, frontmatter }]
```

The plugin filters by date, so this is much faster than listing everything and reading every file.

### Open a note on click

```js
button.addEventListener("click", () => {
  janus.navigation.open(note.path).catch(error => setMessage(error.message));
});
```

### Append a quick capture

```js
async function capture(text) {
  const value = text.trim();
  if (!value) return;
  const day = await janus.dates.today();
  await janus.vault.append("inbox.md", `- ${day} ${value}\n`);
  await janus.notify("Added to inbox");
}
```

### Safe JSON write

```js
const info = await janus.vault.stat("Janus/data/settings.json");
await janus.vault.writeJSON("Janus/data/settings.json", next, {
  expectedMtime: info ? info.mtime : null
});
```

A changed file throws `CONFLICT`; handle it and reload the data.

### Live refresh without loops

```js
let timer = null;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(render, 300);
}

for (const name of ["modify", "create", "delete", "rename"]) {
  janus.events.on(name, payload => {
    if ((payload.path || "").startsWith("journal/")) schedule();
  });
}
```

Only subscribe to what you need. Never write to the same files inside the handler that triggered the event.

### Keep a panel open across re-renders

```js
const saved = await janus.state.get("collapsed");
let collapsed = typeof saved === "boolean" ? saved : false;

function setCollapsed(value) {
  collapsed = value;
  janus.state.set("collapsed", collapsed).catch(() => {});
}
```

### Confirm before deleting

```js
const ok = await janus.confirm("Move this note to the trash?");
if (!ok) return;
await janus.vault.delete("journal/old.md");
```

## Styling rules

- Use Obsidian variables: `--background-primary`, `--background-secondary`, `--background-modifier-border`, `--text-normal`, `--text-muted`, `--text-accent`, `--interactive-accent`, `--text-on-accent`, `--color-green`, `--color-red`, `--color-orange`, `--font-text`.
- Do not set a fixed `background` on `body`; let the note show through.
- `html, body` and `:host` work inside the shadow root. `:root` does not.
- IDs are scoped per widget; `#app` is fine.
- Avoid `position: fixed`; it is relative to the Obsidian window.
- If you toggle the HTML `hidden` attribute, add `[hidden] { display: none !important; }`. An author rule such as `.row { display: flex; }` otherwise overrides the browser's `[hidden]` rule.
- Prefer semantic HTML and accessible labels.
- Respect `prefers-reduced-motion` for animations.

## Error handling

Every error message starts with a machine-readable code:

`PATH_INVALID`, `PATH_ESCAPE`, `PATH_HIDDEN`, `PATH_CONFLICT`, `PATH_IS_FOLDER`, `NOT_FOUND`, `ALREADY_EXISTS`, `ARGS_INVALID`, `OPTIONS_INVALID`, `EXTENSION_INVALID`, `READ_EXTENSION_DENIED`, `WRITE_EXTENSION_DENIED`, `WRITE_FOLDER_DENIED`, `WRITE_POLICY_INVALID`, `WRITE_TOO_LARGE`, `CONFLICT`, `CANCELLED`, `EVENT_INVALID`, `EVENT_HANDLER_INVALID`, `STATE_KEY_INVALID`, `STATE_VALUE_INVALID`, `STATE_VALUE_TOO_LARGE`, `JSON_INVALID`, `WIDGET_FILE_MISSING`.

Show the message to the user. For `CONFLICT`, reload the data before retrying.

## Important caveat

Writing to the note that contains the widget re-renders the note; the widget is rebuilt and `script.js` runs again. A widget's own `janus.block.setConfig` write is the exception: Janus keeps it mounted and updates `janus.context.config` in place. Keep persistent data in notes or `Janus/data/*.json`, and keep UI state in `janus.state`. Do not rely on variables surviving a remount.

Janus shows a static loading skeleton in the new block while it reads the widget files. It measures the rendered widget and reuses that height, so you normally do not need `min-height`; use it only as an override for async or unusually tall widgets. The remount does not preserve focus, scroll or in-flight requests; a widget's own `setConfig` write does not remount, so open menus and dialogs survive. Use `janus.block.setConfig` sparingly for a small durable choice; keep transient UI state in `janus.state`.

## Checklist before returning code

1. Three files, correct folder name.
2. `index.html` contains markup only, no `<script>` or `<style>` placeholders.
3. `script.js` is an IIFE and uses `janus`, `root`, `document`, `host` correctly.
4. All `janus.*` calls are awaited or have `.catch`.
5. No `app`, `require` or filesystem access unless the user explicitly asked.
6. Note content goes through `textContent`, never `innerHTML`.
7. Paths are vault-relative.
8. Event handlers are debounced and do not write to the file they watch.
9. Animations respect `prefers-reduced-motion`.
10. Timers and network requests are cleaned up with `janus.onUnload`.
