# Start here

Janus renders widgets and inline UI inside your notes. A widget can be a small panel, a chart, a form or a full dashboard, written in plain HTML, CSS and JavaScript.

This guide gets you from an empty note to a working block. For every API method and option, see [widget-api.md](widget-api.md).

## 1. Check the install

You need:

- Janus enabled in **Settings → Community plugins**.
- The `Janus` folder at the root of your vault.
- Obsidian 1.5 or newer.

If the plugin is not installed, follow the installation steps in the Janus plugin repository. To try a widget, install one from the catalogue.

## 2. Add your first widget

Install the `section-header` widget from the catalogue, or use one you wrote. Create a note and add a `ui` code block:

````markdown
```ui
section-header
number: 1
title: Section
```
````

The block renders the `section-header` widget. An empty block shows the widget picker instead:

````markdown
```ui
```
````

Click a card in the picker to put that widget name into the block.

## 3. Use the block header

In Live Preview, hover a rendered block to show its header. It tells you what the block is and gives you its actions:

- The identity reads `widget | section-header` for a named widget, or `inline | block` for an inline block.
- The status dot and badges show whether the block is healthy, uses local assets, or failed.
- **Save as widget** appears for inline blocks.
- **Show widget folder** appears for named widgets.
- **More actions** holds **Copy source** for every block, **Copy widget id** for named widgets, and **Edit config** where the block has config.
- Obsidian's `</>` button stays at the far right.

The header is only in Live Preview. Reading view and PDF export show the widget alone.

## 4. Configure a widget

Configuration lines go under the widget name:

````markdown
```ui
section-header
number: 2
title: Root cause
subtitle: Why the line stopped
```
````

Add `min-height` only for async or unusually tall widgets: Janus measures the rendered widget and reuses that height while it shows the loading skeleton. Without an explicit value, the skeleton uses a 4rem minimum.

Open **More actions → Edit config** to edit the values. Existing keys are fixed by the widget: change a value or add an optional field. To rename or remove a key, edit the block source. If the block has no config lines, the editor says so; widget-owned state is not shown there.

Some widgets write their own config. The catalogue weather widget saves its selected location there, so the editor shows it after the first change.

## 5. Add an inline block

For a one-off UI, put `@inline` on the first line and write the HTML, CSS and JavaScript directly in the note:

````markdown
```ui
@inline
<div id="demo">Loading…</div>
<style>
#demo { padding: 12px; border: 1px solid var(--background-modifier-border); border-radius: 8px; }
</style>
<script>
document.getElementById("demo").textContent = `Today: ${ui.dates.today()}`;
</script>
```
````

Inline blocks use the same `ui` API and Shadow DOM as named widgets. Add a trailing `@config` section when the block needs configuration lines.

To keep an inline block as a reusable widget, use **Save as widget** in the header or the command palette. Janus writes `Janus/widgets/<id>/index.html`, `style.css` and `script.js`.

## 6. Add local files to a widget

Put assets inside the widget's own folder and load them with `./assets/...`:

```html
<link rel="stylesheet" href="./assets/shared.css">
<script src="./assets/library.js"></script>
```

Inline blocks have no folder of their own; use a vault-relative path to a file you chose. Only vault-local classic `.js` and `.css` files are allowed. Remote URLs and ES modules are rejected. The **Allow local assets** setting can disable them.

## 7. Check settings

Open **Settings → Janus** to control:

- the vault folder that holds `widgets` and `data`, and whether to hide that folder in the File explorer;
- which folders and file types widgets may write;
- the maximum write size;
- whether delete asks for confirmation;
- whether inline blocks run;
- whether local assets load.

These settings restrict actions through the `ui` API. They are not a sandbox: widget code runs with full Obsidian and Electron privileges.

## 8. Reading view and PDF

Reading view and PDF export show the widget content without the header, save icon or edit button. Nothing Janus adds in Live Preview is printed.

If a widget should fill the top edge and hide the header, add `chrome: none` to its config.

## 9. If something is wrong

- **The widget is not found:** check the id and that `Janus/widgets/<id>/` contains `index.html`, `style.css` and `script.js`.
- **The picker is empty:** check that `Janus/widgets/` has at least one valid widget folder.
- **An inline block does not run:** check that `@inline` is the first line and that inline blocks are enabled in settings.
- **A local file is blocked:** check the path, the file extension, the local-assets setting, and that the file is not remote or an ES module.
- **Edit config is empty:** the block has no `key: value` lines. Add an optional field or use the widget's own controls.
- **The header is missing:** it only exists in Live Preview. Check `chrome: none` in the config.
- **The plugin did not change after an update:** toggle Janus off and on in Community plugins, or reload Obsidian.
- **A widget fails:** open the developer console for the error and check the block's error badge and error box.

## 10. Learn more

- [widget-api.md](widget-api.md) - full widget guide, API reference, error codes and recipes.
- [llm-guide.md](llm-guide.md) - a standalone guide for local models.
- [Security](widget-api.md#security) - the trust model and its limits.

For agents that support skills, copy `skills/janus-widgets` from this repository into your agent's skills folder. It contains the complete reference for building Janus widgets.
