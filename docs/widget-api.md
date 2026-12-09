# Janus widget API

This guide covers the HTML/CSS/JavaScript widgets loaded by the Janus plugin. The widget API is version **1**; the TypeScript definitions live in `types/janus-widgets.d.ts` in the repository.

> New to Janus? Start with [start-here.md](start-here.md). This file is the full widget guide and API reference.

Widgets are rendered **directly** in the note, inside a Shadow DOM. That means:

- no iframe and no `postMessage`;
- no build step, no framework;
- CSS and DOM are scoped per widget;
- widget JavaScript runs with full Obsidian privileges, like DataviewJS.

The `janus` API is a convenience layer for vault access. It is **not a sandbox**: widget code can also directly access `app`, `require`, the network and your filesystem. Only run widgets you trust.

## File structure

```text
Janus/widgets/<widget-id>/
├── index.html      markup
├── style.css       styling
└── script.js       logic
```

`<widget-id>` must start with a letter or digit, followed by letters, digits, `_` and `-` (max. 48 characters).

`index.html` is markup only. No placeholders needed. The plugin:

1. reads the three files;
2. creates a host element with a Shadow DOM;
3. injects `style.css` into the Shadow DOM;
4. puts the `<body>` content into the Shadow DOM;
5. runs `script.js` with `janus`, `root`, `host`, `document` and `window`.

The `document` and `window` objects your script receives are scoped proxies. `document.getElementById()` searches inside the widget, and `document.body` is the widget body. `root` is the ShadowRoot and `host` is the element in the note.

## Use in a note

Use a widget from the catalogue or one you wrote:

````markdown
```janus
section-header
number: 1
title: Section
```
````

Optional configuration goes as `key: value` lines under the widget name:

````markdown
```janus
section-header
number: 1
title: Root cause
subtitle: Why the line stopped
```
````

The values `true`/`false` become booleans, numbers become numbers, the rest stays text. The configuration is available as `janus.context.config`. A `height` is not needed; the widget grows with the note.

Config values are single-line. When `janus.block.setConfig` writes a string with a newline, a tab, surrounding whitespace or a leading `@json `, Janus stores it as `@json "..."` and `janus.context.config` returns the decoded string. A hand-written value without the marker stays literal, quotes included. You normally do not write the marker yourself; it exists so multiline values survive the one-line block format.

## Block types

Janus reads the first line of a block:

| First line | Type |
| --- | --- |
| An HTML tag (`<div>`, `<style>`, ...) | Inline block |
| An assignment (`root = ...`, `$x = ...`) | OpenUI block |
| A widget id | Named widget |
| Nothing | Picker |

`@inline` or `@openui` as the first line forces a type. Bare CSS, bare JavaScript and prose are not detected; start those with `@inline`.

## Inline blocks

Start a block with HTML to render HTML, CSS and JavaScript directly from the note:

````markdown
```janus
<div id="demo">Loading…</div>
<style>
#demo { padding: 12px; border: 1px solid var(--background-modifier-border); }
</style>
<script>
document.getElementById("demo").textContent = `Today: ${janus.dates.today()}`;
</script>
```
````

Inline content is one HTML document or fragment. The plugin:

1. extracts every `<style>` into the Shadow DOM CSS;
2. removes `<script>` from the markup and runs the scripts in order with `janus`, `root`, `host`, `document` and `window`;
3. uses the same mounting, scoping, events, state and unload path as a widget.

`janus.context.widget` is `"inline"` and `janus.context.config` is `{}` unless the block has a trailing `@config` section. `janus.frontmatter.get()` and `update()` without a path target the note containing the block. Inline blocks usually need no configuration; use a widget when configuration is central to the UI.

Optional inline config goes after the code, before the closing fence:

```janus
<div>x</div>
@config
accent: blue
```

`janus.block.setConfig` can rewrite those lines, just like a named widget. Without an `@config` section it returns `CONFIG_UNSUPPORTED`.

Embedded `<style>` and `<script>` are supported. Vault-local classic assets and stylesheets are also supported; remote URLs and ES modules are rejected. See **Local assets** below.

If the code contains triple backticks, use a longer outer fence (four or more backticks) around the `janus` block.

### Frontmatter updates

A rendered block does not re-run by itself when you edit frontmatter in the Properties panel. If the UI displays frontmatter, subscribe to the vault events and re-render:

```js
function onVaultChange(payload) {
  if (payload.path !== janus.context.sourcePath) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(render, 50);
}

janus.events.on("metadata", onVaultChange);
janus.events.on("modify", onVaultChange);
janus.onUnload(() => clearTimeout(refreshTimer));
```

`metadata` covers frontmatter/cache changes; `modify` covers file changes that arrive first. Both fire for every file, so always check `payload.path`. The same pattern applies to named widgets.

### Save as widget

An inline block shows a save icon in its Live Preview header. The command palette has **Janus: save inline block as widget** for the block under the cursor. The modal asks for the widget id, title, description and icon, and can replace the block with the new widget name. If the inline block has an `@config` section, those lines are copied into the replacement widget block. Saving writes `Janus/widgets/<id>/index.html`, `style.css` and `script.js`, so the picker lists it on its next render.

### Block header

In Live Preview, each inline block and named widget gets a 30px header above the content. It shows a status dot, a kind label (`widget` or `inline`), a divider, then the widget id or `block`, and a badge when linked local assets are loaded or the block failed. When the header is shown, its right end is reserved for Obsidian's `</>` edit button, so Janus controls and widget content never sit beneath it.

The header actions are:

- **Save as widget** for inline blocks.
- **Show widget folder** for named widgets; it reveals the widget in the File explorer.
- **More actions** for every block: **Copy source**; **Copy widget id** for named widgets; **Edit config** for named widgets and inline blocks with an `@config` section.

The whole header, including its identity, fades in with the `</>` button when you hover the block. It stays visible while focused or while the more menu is open, and is always visible on touch.

The config editor edits values and writes them back to the note. Existing keys are fixed by the widget; change a value or add an optional field. To rename or remove a key, edit the block source. Invalid or duplicate new keys are rejected. If the block has no config lines, the editor says so; widget-owned state is not shown.

The header and its actions are only in Live Preview. Reading view and PDF export show the widget alone.

Add `chrome: none` to a widget block or to an inline block's `@config` section to skip the header and start the widget at the top edge. That is the full-bleed option; the `</>` button may overlap the top-right. Inline blocks without a header keep the save action in the command palette.

## Local assets

A named widget keeps its assets inside its own folder:

```html
<!-- index.html -->
<script src="./assets/JsBarcode.all.min.js"></script>
<link rel="stylesheet" href="./assets/shared.css">
```

- Named widgets use `./` paths relative to their folder; the folder stays portable across the configured Janus root.
- Other paths are vault-relative and normalized. Hidden folders, `..`, absolute paths, remote URLs and non-`.js`/`.css` files are rejected.
- Inline blocks use vault-relative paths, not `./` widget-relative paths; they have no folder of their own.
- Classic scripts only. `<script type="module">` and ES modules are rejected.
- Inline `<script>` content in a widget `index.html` is still ignored; only local `script src` files load there, before `script.js`.
- Inline scripts and local scripts run in document order. A local stylesheet from `index.html` loads before `style.css`; an inline block’s styles and links keep their document order.
- `@config` values are data, not asset declarations; a `<script>` string in a config value is not loaded.
- The **Allow local assets** setting is on by default and can disable local files for both inline blocks and widgets. Remote URLs and modules are always rejected.

Barcode widget:

```text
Janus/widgets/barcode/
  index.html
  style.css
  script.js
  assets/JsBarcode.all.min.js
```

`index.html` loads `./assets/JsBarcode.all.min.js`, and `script.js` calls `JsBarcode("#barcode", "123456789012", { format: "CODE128" })`.

## Floating layers

Build the menu or panel as normal HTML inside the widget, mark it, and show/hide it with `hidden`:

```html
<div id="menu" role="menu" hidden>
  <button type="button">Edit</button>
  <button type="button">Delete</button>
</div>
```

`role="menu"` is a list of actions, `role="dialog"` a form or panel, and `role="alertdialog"` a question that needs an answer. While the element is visible, Janus moves the same element to a host layer outside the widget and pins it at its on-screen position. The block height does not change and the element is not clipped by the note.

Your event handlers, focus behavior and outside-click logic keep working because the element itself is moved. Do not grow the widget with `min-height` to make room for a menu; that workaround is no longer needed. Close the element by setting `hidden` again.

Janus closes a layer on an outside click, Escape and a window resize. A menu also closes when the note scrolls; a dialog stays open, so a half-filled form is not lost. Focus returns to the element that had it before the layer opened.

The element is returned to its original place when hidden, or when the widget unloads. `root.querySelector` still finds a moved element, so helpers that look nodes up by id keep working.

Mark the outermost element only. If a marked panel contains another marked element, the outer one moves and the inner one travels with it; only the outer element is positioned and closed by Janus.

For anything that is not a menu or a dialog, use the browser's `popover`. Janus does not move, observe or close a popover, and it leaves a native `<dialog>` element alone as well.

A short text hint is not a layer: use the native `title` attribute, with `aria-label` for the accessible name. Reach for `popover` only when the content is rich (a preview, a list, a control panel).

## Catalogue widgets

The official `weather` and `section-header` widgets live in the [Janus catalogue](https://github.com/bjornclauw/janus-catalog/tree/main/widgets). They use the same API described here, including `janus.block.setConfig`, `janus.frontmatter` and network access.

## OpenUI widgets

A widget folder can hold `index.openui` (an OpenUI program) and an optional `widget.json` (`{"title", "description", "icon"}`) instead of the three files. The block is the same: the id plus config lines. Config lines become `$variables` in the program, `$widget` and `$sourcePath` are provided, and `Mutation("block_set_config", {key: value})` saves config into the block. OpenUI needs component packs and **Enable JavaScript**. See the [Janus README](https://github.com/bjornclauw/obsidian-janus#openui-block-and-widget).

## Install a widget

Open the catalogue page of a widget, choose **Copy for Janus**, then run **Janus: install widget** in Obsidian and paste. Janus shows the files and writes them to `Janus/widgets/<id>/`. Nothing is downloaded by the plugin. A zip extracted into the widgets folder works too.

## Picker

An empty `janus` code block shows a picker with all valid widgets from `Janus/widgets`. Click a card to put the widget name into the code block; the indentation of the fence is preserved.

The picker reads optional info from `index.html`:

```html
<title>New work inspection</title>
<meta name="description" content="Creates a note in the target folder with an increasing number.">
<meta name="icon" content="＋">
```

Without these tags the picker falls back to the folder name and the first letter of the title. There is deliberately no live preview; only title, description and icon.

## Quick start

```html
<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>My widget</title>
  <meta name="description" content="Short description for the picker.">
  <meta name="icon" content="🧩">
</head>
<body>
  <main id="app">Loading…</main>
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
```

```js
(async () => {
  const notes = await janus.vault.listNotes("journal");
  const app = document.getElementById("app");
  app.textContent = `${notes.length} notes`;
})();
```

`root.querySelector("#app")` also works and is the clearest way to search inside the widget.

## Script parameters

```js
((janus, root, host, document, window) => {
  // root   = ShadowRoot of this widget
  // host   = element in the note
  // document/window = scoped proxies
})(...);
```

The plugin calls your script with those parameters. You do not need to define them yourself; just use them in your IIFE:

```js
(() => {
  const app = root.querySelector("#app");
  app.textContent = `Widget: ${janus.context.widget}`;
})();
```

## `janus.context`

| Field | Meaning |
| --- | --- |
| `widget` | Name of the widget (folder name). |
| `sourcePath` | Path of the note containing the widget. |
| `config` | Object with the `key: value` lines from the code block. |

## `janus.vault`

All paths are relative to the vault and use `/`. Paths with `..`, hidden folders (`.obsidian`, `.trash`, …) and colons are rejected.

| Method | Result |
| --- | --- |
| `listNotes(folder = "", options?)` | `[{ path, name, frontmatter, date? }]` for Markdown files. |
| `listFiles(folder = "", options?)` | `[{ path, name, extension, size, mtime }]`. |
| `read(path)` | Text content. Only extensions from the read list. |
| `readMany(paths)` | `[{ path, content }]`, max. 200 paths. |
| `readJSON(path)` | Parsed JSON. |
| `stat(path)` | `{ exists, path, type, size?, mtime?, ctime?, extension? }`, or `null`. |
| `exists(path)` | `true`/`false`. |
| `create(path, content)` | `{ path, mtime, created: true }`; fails if the file exists. |
| `write(path, content, options?)` | `{ path, mtime, created }`; creates or overwrites. |
| `append(path, text, options?)` | `{ path, mtime, created }`; `options.expectedMtime` guards the write. |
| `prepend(path, text, options?)` | `{ path, mtime, created }`; `options.expectedMtime` guards the write. |
| `createFolder(path)` | `{ path }`; creates intermediate folders. |
| `move(path, newPath)` | `{ path, oldPath }`; updates internal links. |
| `delete(path)` | `true`; moves to the trash. |
| `writeJSON(path, value, options?)` | Like `write`, with `JSON.stringify(value, null, 2)`. |
| `getResourcePath(path)` | Local URL for an image or attachment. |
| `query(folder = "", options?)` | `{ rows, total }`: filtered, sorted, paged notes. See below. |
| `process(path, callback)` | Read-modify-write; the callback returns text and the write policy is checked after it. |

`options.recursive` defaults to `true`. With `false` only direct children of the folder are returned.

`options.fields` limits the returned frontmatter to those keys, for example `{ fields: ["date", "start", "stop"] }`.

`options.from` and `options.to` (`YYYY-MM-DD`) filter on `options.dateField` (default `date`) or, if that is missing, on a `DD-MM-YYYY` file name.

### Query notes

```js
const { rows, total } = await janus.vault.query("Projects", {
  tag: "#active",            // optional
  where: { status: "todo" }, // frontmatter equality; a list field matches if it contains the value
  sortBy: "due",             // name, path, date or a frontmatter field
  order: "asc",
  limit: 20,                 // default and cap 1000
  offset: 0,
  fields: ["status", "due"]  // at most 20; all when omitted
});
// rows: [{ path, name, date?, ...fields }]; total counts matches before offset and limit
```

`from`, `to`, `dateField` and `recursive` work as in `listNotes`. Use it instead of looping over `listNotes` and `read`.

### Safe overwrite

```js
const info = await janus.vault.stat("Janus/data/dashboard.json");
await janus.vault.write("Janus/data/dashboard.json", next, {
  expectedMtime: info ? info.mtime : null
});
```

If the `mtime` does not match, the write fails with `CONFLICT`. Without `expectedMtime`, `write` overwrites without checking.

## `janus.frontmatter`

```js
const fm = await janus.frontmatter.get();                    // current note
const fm = await janus.frontmatter.get("journal/11-11-2026.md");

await janus.frontmatter.update("journal/11-11-2026.md", {
  start: "07:30",
  stop: "16:00",
  absent: null                                            // null deletes the property
});
```

`update` uses Obsidian's `processFrontMatter`, so YAML stays intact. `get` returns nested objects and lists with their real structure.

## `janus.block`

```js
await janus.block.setConfig({ title: "Root cause", number: 2 });
await janus.block.setConfig({ subtitle: null });             // null removes the line
```

`setConfig(patch)` writes `key: value` lines into the current named widget's `janus` code block. It preserves the rest of the block and the note's line endings. Obsidian re-renders the block, but Janus moves the live widget into the new block, updates `janus.context.config` in place and does not run `script.js` again, so focus, open menus and dialogs and in-memory state survive. The widget still has to redraw what it changed. Values may be text, numbers or booleans; `null` removes a key. Use it for a small durable choice the widget explicitly manages and keep transient UI state in `janus.state`.

This works for named widgets and for inline blocks that have an `@config` section. Inline blocks without `@config` have no config lines and return `CONFIG_UNSUPPORTED`. If the renderer cannot locate the block, it returns `BLOCK_NOT_FOUND`; if no block editor is available, `BLOCK_EDIT_UNAVAILABLE`.

## `janus.navigation`

```js
await janus.navigation.open("journal/12-11-2026.md");
await janus.navigation.open("journal/12-11-2026.md", { newPane: true });
```

Markdown notes only.

## `janus.dates`

```js
const today = await janus.dates.today(); // "2026-11-11", local time
```

## `janus.events`

```js
const off = janus.events.on("modify", payload => {
  console.log(payload.path);
});

off(); // stop listening
```

Available events:

| Event | Payload |
| --- | --- |
| `modify` | `{ path }` |
| `create` | `{ path }` |
| `delete` | `{ path }` |
| `rename` | `{ path, oldPath }` |
| `metadata` | `{ path }` (frontmatter/cache may have changed) |

`on` returns a function to unsubscribe. The plugin cleans up subscriptions when the widget is rebuilt. Debounce your refresh action, because Obsidian may send multiple events in quick succession.

Pass a filter as the third argument to avoid every vault event:

```js
janus.events.on("modify", payload => refresh(payload.path), { folder: "journal" });
janus.events.on("modify", payload => refresh(payload.path), { path: "inbox.md" });
```

`path` matches one note; `folder` matches direct children, or all descendants unless `recursive: false`. Do not use both.

## `janus.metadata`

```js
janus.metadata.tags();      // ["#project", "#2026"]
janus.metadata.aliases();   // ["Alias"]
janus.metadata.headings();  // [{ heading: "Intro", level: 1 }]
janus.metadata.links();     // [{ link: "Note", original: "[[Note]]", displayText: "Note" }]
janus.metadata.backlinks(); // [{ path: "journal/source.md", count: 2 }]
```

All methods default to the note containing the widget. Tags include frontmatter and inline tags. `backlinks` scans `resolvedLinks` and is not indexed separately.

## `janus.state`

Small, temporary storage that survives a re-render of the note:

```js
const saved = await janus.state.get("collapsed"); // value or null
await janus.state.set("collapsed", true);
await janus.state.delete("collapsed");
await janus.state.clear();
```

- Lives in the plugin's memory, not in the vault.
- Max. 64 KB per value, 300 keys in total.
- Scope: the same note + the same code block content.
- Disappears when the plugin is reloaded.
- Use it for UI state (open/closed, selected tab), not for persistent data. Write that to a note or `Janus/data/*.json`.

## `janus.notify` and `janus.confirm`

```js
janus.notify("Saved");
const ok = await janus.confirm("Move this note to the trash?");
```

- `notify(message)` shows an Obsidian notice.
- `confirm(message)` shows a modal confirmation and returns `true`/`false`.

## `janus.onUnload`

```js
janus.onUnload(() => clearInterval(timer));
```

Registers a callback that runs when the widget disappears from the note or is rebuilt. Use it for timers, fetch aborts and global listeners. The function returns an unsubscribe function.

## Write policy (plugin settings)

These settings restrict write actions **via the janus API**. They are not a security boundary: widget code can bypass the API and use `app` directly.

- **Write folders** — empty means the whole vault, except hidden folders.
- **Writable extensions** — default `md,txt,json,csv,tsv,yaml,yml`.
- **Max. write size** — 1–10240 KB per write action, default 512 KB. The settings tab shows the effective value.
- **Confirm delete** — default on; the plugin asks itself, even if the widget does not.
- **Reset to defaults** — restores every setting above.

Deleting always moves to the trash (system trash, with Obsidian's `.trash` as fallback).

## Error codes

Error messages start with a code, for example `PATH_INVALID: ...`.

`PATH_INVALID`, `PATH_ESCAPE`, `PATH_HIDDEN`, `PATH_CONFLICT`, `PATH_IS_FOLDER`, `NOT_FOUND`, `ALREADY_EXISTS`, `ARGS_INVALID`, `OPTIONS_INVALID`, `EXTENSION_INVALID`, `READ_EXTENSION_DENIED`, `WRITE_EXTENSION_DENIED`, `WRITE_FOLDER_DENIED`, `WRITE_POLICY_INVALID`, `WRITE_TOO_LARGE`, `CONFLICT`, `CANCELLED`, `EVENT_INVALID`, `EVENT_HANDLER_INVALID`, `STATE_KEY_INVALID`, `STATE_VALUE_INVALID`, `STATE_VALUE_TOO_LARGE`, `JSON_INVALID`, `WIDGET_FILE_MISSING`, `CONFIG_UNSUPPORTED`, `ASSET_PATH_INVALID`, `ASSET_REMOTE_UNSUPPORTED`, `ASSET_MODULE_UNSUPPORTED`, `ASSET_EXTENSION_INVALID`, `ASSET_NOT_FOUND`, `ASSET_DISABLED`, `BLOCK_NOT_FOUND`, `BLOCK_EDIT_UNAVAILABLE`.

## Recipes

### Dashboard over your journal

```js
const notes = await janus.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15",
  fields: ["date", "start", "stop"]
});
// [{ path, name, date, frontmatter }]
```

The plugin filters by date and reads only the notes within the range. Use `readMany` only if you really need the full content of several notes.

### Quick capture into an inbox

```js
async function capture(text) {
  const day = await janus.dates.today();
  await janus.vault.append("inbox.md", `- ${day} ${text}\n`);
  await janus.notify("Added to inbox");
}
```

### Live refresh

`janus.live` runs a function now and again whenever notes change. Runs are debounced (default 250 ms), never overlap, and stop when the widget unloads.

```js
const handle = janus.live(async () => {
  const { rows } = await janus.vault.query("Projects", { where: { status: "todo" } });
  render(rows);
}, { debounce: 250, filter: { folder: "Projects" } });
// handle.refresh() runs it now; handle.stop() ends it
```

Without `janus.live`, subscribe to events yourself:

```js
let timer;
const schedule = () => {
  clearTimeout(timer);
  timer = setTimeout(refresh, 300);
};

for (const name of ["modify", "create", "delete", "rename"]) {
  janus.events.on(name, payload => {
    if ((payload.path || "").startsWith("journal/")) schedule();
  });
}
```

## Styling and DOM

- Use Obsidian variables: `--background-primary`, `--background-secondary`, `--background-modifier-border`, `--text-normal`, `--text-muted`, `--text-accent`, `--interactive-accent`, `--text-on-accent`, `--color-green`, `--color-red`, `--color-orange`, `--font-text`.
- The widget CSS lives in a Shadow DOM. `html, body` and `:host` work; `:root` does not.
- `position: fixed` is relative to the Obsidian window, not the widget. Avoid it.
- IDs are scoped per widget; you can simply use `#app`.
- The widget inherits the note width. Use a grid that also works on narrow screens.

## Loading shell and `min-height`

Before Janus reads widget files or local assets, it mounts a static skeleton in the block, so the note does not collapse while the widget loads. Janus measures the rendered widget and reuses that height for the next shell; the skeleton is replaced when the widget mounts.

- You normally do not need `min-height`. Add it only as an override for async or unusually tall widgets, for example `min-height: 38rem` or `min-height: 240px`.
- Without an explicit `min-height`, the skeleton uses a small `4rem` minimum until the widget has rendered and been measured.
- The skeleton has no animation or delay timer and is hidden in print and PDF export.

## Print and PDF

Printing and PDF export show the widget content without the Janus header; an empty block's picker is left out too. Interactive controls would still print, so wrap them in `.janus-no-print`:

```html
<div class="janus-no-print">
  <button type="button">Refresh</button>
</div>
```

Janus hides `.janus-no-print` in print and PDF export. Put buttons, toolbars and form rows in that wrapper and keep the data they act on outside it. Anything else that must not print goes in your own `@media print` rule.

## Important: writing to the containing note

If a widget writes to the note it lives in, Obsidian re-renders the note. A widget's own `janus.block.setConfig` write is the exception: Janus moves the live widget into the new block and `script.js` does not run again. Frontmatter and vault writes rebuild the widget and show the loading shell while the files load. Keep transient UI state in `janus.state`, durable values in frontmatter or block config, and clean up with `janus.onUnload`. Avoid loops: do not write again on every `modify` event.

## Security

- Widgets run with full Obsidian/Electron privileges, like DataviewJS.
- They can directly access `app`, `require`, your vault, the network and your filesystem.
- The Shadow DOM isolates CSS and DOM, not JavaScript.
- Path, extension and size limits are guardrails for the `janus` API, not a sandbox.
- Only run widgets you wrote yourself or fully reviewed.
