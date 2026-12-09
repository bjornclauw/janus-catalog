# Janus widget API

API version **1**. All methods are available on the `janus` object passed to a widget script. This is the data and platform API: there are no layout or chrome helpers here. For menus, dialogs and popovers, use standard HTML. Read [errors.md](errors.md) for the error codes.

Named widgets may use asset paths relative to their folder, such as `./assets/icon.js`; the path resolves under the widget folder. Inline blocks remain vault-relative. Remote URLs and `../` are rejected.

## `janus.context`

| Field | Meaning |
| --- | --- |
| `widget` | Widget id, or `"inline"` for an inline block. |
| `sourcePath` | Path of the note containing the block. |
| `config` | Read-only `key: value` object; updated in place after `janus.block.setConfig`. |

## `janus.vault`

Paths are vault-relative and use `/`. Paths with `..`, hidden folders (`.obsidian`, `.trash`, …) and colons are rejected.

| Method | Result |
| --- | --- |
| `listNotes(folder = "", options?)` | `[{ path, name, frontmatter, date? }]` for Markdown files. |
| `listFiles(folder = "", options?)` | `[{ path, name, extension, size, mtime }]`. |
| `read(path)` | Text content. Only extensions from the read list. |
| `readMany(paths)` | `[{ path, content }]`, maximum 200 paths. |
| `readJSON(path)` | Parsed JSON. |
| `stat(path)` | `{ exists, path, type, size?, mtime?, ctime?, extension? }`, or `null`. |
| `exists(path)` | `true` or `false`. |
| `create(path, content)` | `{ path, mtime, created: true }`; fails if the file exists. |
| `write(path, content, options?)` | `{ path, mtime, created }`; creates or overwrites. |
| `append(path, text, options?)` | `{ path, mtime, created }`; `options.expectedMtime` guards the write. |
| `prepend(path, text, options?)` | `{ path, mtime, created }`; `options.expectedMtime` guards the write. |
| `createFolder(path)` | `{ path }`; creates intermediate folders. |
| `move(path, newPath)` | `{ path, oldPath }`; updates internal links. |
| `delete(path)` | `true`; moves to the trash. |
| `writeJSON(path, value, options?)` | Like `write`, with `JSON.stringify(value, null, 2)`. |
| `getResourcePath(path)` | Local `file://`-style URL for an image or attachment. |
| `query(folder = "", options?)` | `{ rows, total }`: filter by `tag`, `where`, sort with `sortBy`/`order`, page with `limit`/`offset`, pick `fields`. Rows are `{ path, name, date?, ...fields }`. |
| `process(path, callback)` | Read-modify-write; the callback returns the new text and the write policy is checked after it. |

`options.recursive` defaults to `true`. With `false`, only direct children of the folder are returned.

`options.fields` limits returned frontmatter to those keys:

```js
await janus.vault.listNotes("journal", { fields: ["date", "start", "stop"] });
```

`options.from` and `options.to` (`YYYY-MM-DD`) filter on `options.dateField` (default `date`) or, if that is missing, on a `DD-MM-YYYY` file name.

### Safe overwrite

```js
const info = await janus.vault.stat("Janus/data/export.json");
await janus.vault.write("Janus/data/export.json", next, {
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

`update` uses Obsidian's `processFrontMatter`, so YAML stays intact. `get` keeps nested objects and lists. Omitting the path targets the note containing the block.

## Block config

`janus.context.config` is a snapshot of the block's key-value lines. Edit them with **More actions → Edit config**. A widget can deliberately update its own block config with `janus.block.setConfig`:

Values are single-line. A string with a newline, a tab, surrounding whitespace or a leading `@json ` is stored as `@json "..."` and decoded on read; unmarked values are literal. The config editor shows multiline values in a textarea.

```js
await janus.block.setConfig({ city: "Gent, Belgium" });
```

This edits the note source. Janus keeps the widget mounted across that write, updates `janus.context.config` in place and does not run `script.js` again, so focus, open menus and dialogs, and in-memory state survive. Use it for small durable choices that make sense as visible block settings; use note properties for other durable runtime values.

Use `janus.state` for temporary UI state and `janus.frontmatter.update` for most durable runtime values. Use `janus.block.setConfig` when a small durable choice should remain visible in the block. Other note writes, such as `janus.frontmatter.update` and `janus.vault`, may trigger a normal rebuild; restore the UI from its saved value when the script runs again. Use `janus.vault.writeJSON` for files the widget creates, such as exports, not for runtime settings.

## `janus.navigation`

```js
await janus.navigation.open("journal/12-11-2026.md");
await janus.navigation.open("journal/12-11-2026.md", { newPane: true });
```

Markdown notes only.

## `janus.dates`

```js
const today = janus.dates.today(); // "2026-11-11", local time
```

## `janus.events`

```js
const off = janus.events.on("modify", payload => {
  console.log(payload.path);
});

off(); // stop listening
```

| Event | Payload |
| --- | --- |
| `modify` | `{ path }` |
| `create` | `{ path }` |
| `delete` | `{ path }` |
| `rename` | `{ path, oldPath }` |
| `metadata` | `{ path }` (frontmatter/cache may have changed) |

`on` returns an unsubscribe function. The plugin cleans up subscriptions when the widget is rebuilt. Debounce refresh actions because Obsidian may send several events quickly.

Pass a filter as the third argument to avoid receiving every vault event:

```js
janus.events.on("modify", payload => refresh(payload.path), { folder: "journal" });
janus.events.on("modify", payload => refresh(payload.path), { path: "inbox.md" });
janus.events.on("rename", payload => refresh(payload.path), { folder: "journal", recursive: false });
```

`path` matches one note; `folder` matches its direct children, or all descendants unless `recursive: false`. Do not use both. The filter runs before your handler.

## `janus.live`

```js
const handle = janus.live(async () => {
  const { rows } = await janus.vault.query("Projects", { where: { status: "todo" } });
  render(rows);
}, { debounce: 250, filter: { folder: "Projects" } });
```

Runs the function now and again when notes change. Runs are debounced (0 to 5000 ms, default 250), never overlap, and stop when the widget unloads. `handle.refresh()` runs it now; `handle.stop()` ends it. Re-render from inside the function.

## `janus.metadata`

Reads Obsidian's metadata cache for the current note or a path:

```js
janus.metadata.tags();              // ["#project", "#2026"]
janus.metadata.aliases();           // ["Alias"]
janus.metadata.headings();          // [{ heading: "Intro", level: 1 }]
janus.metadata.links();             // [{ link: "Note", original: "[[Note]]", displayText: "Note" }]
janus.metadata.backlinks();         // [{ path: "journal/source.md", count: 2 }]
```

- Tags include frontmatter and inline tags, with their leading `#`.
- `links` are outgoing links; `backlinks` are derived from `resolvedLinks` and scan the cache.
- All methods default to `janus.context.sourcePath`.
- These are read-only; they do not update the cache.

## `janus.state`

Temporary storage that survives a re-render of the note:

```js
const saved = await janus.state.get("collapsed"); // value or null
await janus.state.set("collapsed", true);
await janus.state.delete("collapsed");
await janus.state.clear();
```

- Lives in plugin memory, not the vault.
- Maximum 64 KB per value and 300 keys in total.
- Scoped to the note path, code block position and block identity. For named widgets, identity is the widget id; for inline blocks, identity is the inline content. Config key-values do not change identity.
- Closing and reopening the note does not clear it while Janus remains loaded, provided the note path, block position and identity stay the same.
- Disappears when the plugin reloads.
- Use it for temporary UI state (open/closed, selected tab), not durable runtime values. Store most durable values in note properties; use block config for a small durable choice only when the widget explicitly writes it. `Janus/data/` is for files the widget creates.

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

Registers a callback when the widget disappears or is rebuilt. Use it for timers, fetch aborts and global listeners. It returns an unsubscribe function.

## Write policy

These settings restrict writes made **through the `janus` API**. They are not a security boundary; widget code can use `app` directly.

- **Write folders** — empty means the whole vault, except hidden folders.
- **Writable extensions** — default `md,txt,json,csv,tsv,yaml,yml`.
- **Max. write size** — 1–10240 KB per write action, default 512 KB.
- **Confirm delete** — default on; the plugin asks even if the widget does not.
- **Reset to defaults**.

Deleting always moves to the trash (system trash, with Obsidian's `.trash` as fallback).

## Errors

Error messages start with a code, for example `PATH_INVALID: ...`. See [errors.md](errors.md) for every code and recovery.
