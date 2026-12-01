# Common patterns

## Floating UI

Pick by purpose, not by size:

| Need | Write |
| --- | --- |
| List of actions | `<div role="menu" hidden>` |
| Form or panel | `<div role="dialog" hidden>` |
| Confirm/cancel question | `<div role="alertdialog" hidden>` |
| Anything else that floats | `popover` |

### Menu

```html
<button id="open" type="button" aria-haspopup="menu">Actions</button>
<div id="menu" role="menu" hidden>
  <button type="button" role="menuitem">Edit</button>
  <button type="button" role="menuitem">Delete</button>
</div>
```

```js
open.addEventListener("click", () => { menu.hidden = false; });
menu.addEventListener("click", event => {
  if (!event.target.closest("button")) return;
  menu.hidden = true;
  // run the action
});
```

Janus floats the menu, closes it on an outside click, Escape, note scroll or resize, and returns focus. Arrow keys are the widget's job when the menu has more than a few items; follow the ARIA menu pattern.

### Dialog

```html
<div id="panel" role="dialog" aria-labelledby="panel-title" hidden>
  <h2 id="panel-title">Edit card</h2>
  <label>Name <input id="name"></label>
  <button id="save" type="button">Save</button>
  <button id="cancel" type="button">Cancel</button>
</div>
```

```js
open.addEventListener("click", () => { panel.hidden = false; name.focus(); });
save.addEventListener("click", () => { panel.hidden = true; });
cancel.addEventListener("click", () => { panel.hidden = true; });
```

Janus floats it, closes it on an outside click, Escape or resize (not on scroll), and returns focus. Focus the control you want; Janus does not choose it.

### Alertdialog

Use `role="alertdialog"` for a question that needs an answer, such as delete or discard. Markup and close rules are the same as a dialog.

### Tooltip

For a short text hint, use the native `title` attribute. The browser draws it; there is no layer and nothing to style:

```html
<button type="button" title="Refresh" aria-label="Refresh">…</button>
```

`aria-label` is still needed for the accessible name; `title` is the visual hint. Use `popover` only when the content is rich. `popover="hint"` gives hover-like behaviour where the browser supports it; otherwise open the popover on focus or click.

### Popover

```html
<button popovertarget="preview" type="button">Preview</button>
<div id="preview" popover>...</div>
```

The browser owns it: top layer, light dismiss, Escape. Janus does not move, observe or close it.

### Keep `aria-expanded` honest

If you set `aria-expanded` on the trigger, sync it with the layer, because Janus may close it for you:

```js
const sync = () => open.setAttribute("aria-expanded", String(!menu.hidden));
new MutationObserver(sync).observe(menu, { attributes: true, attributeFilter: ["hidden"] });
```

## Read notes in a date range

```js
const notes = await janus.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15",
  fields: ["date", "start", "stop"]
});
```

Use `readMany` only when the full content is needed:

```js
const items = await janus.vault.readMany(notes.map(note => note.path));
```

## Quick capture

```js
async function capture(text) {
  const day = janus.dates.today();
  await janus.vault.append("inbox.md", `- ${day} ${text}\n`);
  await janus.notify("Added to inbox");
}
```

## Safe overwrite

```js
const info = await janus.vault.stat("Janus/data/export.json");
await janus.vault.write("Janus/data/export.json", next, {
  expectedMtime: info ? info.mtime : null
});
```

On `CONFLICT`, re-read the file and retry with the new `mtime`.

## Frontmatter update

```js
await janus.frontmatter.update("journal/2026-11-11.md", {
  start: "07:30",
  stop: "16:00",
  absent: null
});
```

Omitting the path updates the note containing the widget.

## Persist a durable runtime choice

```js
await janus.frontmatter.update(undefined, { dashboard_period: "week" });
```

Read the property when the widget starts. A property write may rebuild the widget through Obsidian's normal lifecycle, so clean up with `janus.onUnload` and restore the UI from frontmatter. Keep values that only need to survive a re-render during this plugin session in `janus.state` instead.

## Live refresh

```js
let timer;

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(refresh, 300);
}

for (const name of ["modify", "create", "delete", "rename"]) {
  janus.events.on(name, payload => {
    if ((payload.path || "").startsWith("journal/")) schedule();
  });
}

janus.onUnload(() => clearTimeout(timer));
```

Check `payload.path`; events fire for the whole vault. Debounce because Obsidian can send several events quickly.

## Keep UI state across a re-render

```js
let isOpen = (await janus.state.get("open")) === true;

button.addEventListener("click", async () => {
  isOpen = !isOpen;
  await janus.state.set("open", isOpen);
  render();
});
```

`janus.state` is memory only, but closing and reopening a note does not clear it while Janus remains loaded. Use note properties for most durable runtime values; use block config for a small durable choice only when the widget explicitly writes it. Reserve `Janus/data/` for files the widget creates.

## Navigate to a note

```js
await janus.navigation.open("journal/2026-11-12.md");
await janus.navigation.open("journal/2026-11-12.md", { newPane: true });
```

## Confirm before deleting

```js
if (await janus.confirm("Move this note to the trash?")) {
  await janus.vault.delete("journal/old.md");
}
```

`janus.vault.delete` always moves to the trash. The plugin's **Confirm delete** setting may ask again.

## Show a notice

```js
await janus.notify("Saved");
```
