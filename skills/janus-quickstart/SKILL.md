---
name: janus-quickstart
description: Minimal rules for a working Janus UI in an Obsidian note, covering valid inline blocks, named widgets, block config, runtime state and print rules. Load janus-widgets only for the full API, lifecycle or error reference.
---

# Janus in one page

Janus renders a fenced `janus` code block as HTML, CSS and JavaScript inside the note, in a Shadow DOM. No build step, no framework, no iframe. This file only covers what is specific to Janus; write the HTML, CSS and JavaScript as usual.

## Choose the simplest tool

- Content that stays in the note → HTML and CSS.
- Show/hide in place → `hidden`.
- Pick one value → native `<select>`.
- Floating list of actions → `<div role="menu" hidden>`.
- Floating form or panel → `<div role="dialog" hidden>`.
- Question with confirm/cancel → `<div role="alertdialog" hidden>`.
- Short text hint → `title`; rich tooltip or preview → `popover`.
- App notice or native yes/no → `janus.notify` / `janus.confirm`.
- Vault, state, events or config → `janus.*`.

Do not use `data-janus-layer`, `janus.menu`, `janus.modal` or `janus.toast`; they do not exist.

## Two shapes

### Inline block, written in the note

````markdown
```janus
<div id="app"></div>
<style>
  #app { padding: 12px; }
</style>
<script>
  document.getElementById("app").textContent = `Today: ${janus.dates.today()}`;
</script>
```
````

- Start with an HTML tag; Janus detects an inline block from it. `@inline` alone on the first line also works.
- The rest is one HTML document. `<style>` and `<script>` inside it are extracted and applied inside the block.
- The script receives `janus`, `root`, `host`, `document` and `window`. Use those; the global `document` cannot see markup inside the Shadow DOM.
- Classic scripts only: no `type="module"` and no remote URLs.

### Named widget, three files in the vault

```text
Janus/widgets/<id>/
  index.html    markup
  style.css
  script.js
```

- `<id>` is 1–48 characters, starts with a letter or digit, then letters, digits, `_` or `-`.
- All three files must exist. With one missing the widget is not in the picker and the block fails.
- `index.html` is markup only; CSS goes in `style.css`, JavaScript in `script.js`. `<title>`, `<meta name="description">` and `<meta name="icon">` feed the picker.
- `Janus` is the default vault folder. If the vault uses a custom root, use that instead of creating a second one.

Use it from a note:

````markdown
```janus
team-status
team: platform
```
````

## Config, optional in both shapes

`key: value` lines become `janus.context.config`:

- Widget: the lines after the id.
- Inline: a line `@config`, then the lines at the end of the block.

```text
theme: dark
limit: 5
compact: true
```

- Keys use letters, digits, `_` and `-`. `true` and `false` are booleans, a bare number is a number, everything else is a string.
- Read a key with `janus.context.config.theme`; a missing key is `undefined`, so provide a default in the widget.
- Config values are single-line. Janus writes a string with newlines or surrounding whitespace as `@json "..."` and returns the decoded value; a hand-written value without the marker stays literal.
- Treat block config as author-controlled setup. Edit it with **More actions → Edit config**; saving changes the note source and rebuilds the widget. A widget may explicitly update a small durable choice with `janus.block.setConfig`; that keeps the widget mounted and does not run `script.js` again.
- Use `janus.state` for temporary UI state. Store durable runtime values in note properties unless a small, user-facing choice belongs in block config. Reserve `Janus/data/` for files the widget creates, such as exports.
- `janus.state` survives re-renders and closing/reopening the note while Janus stays loaded, provided the note path, block position and identity stay the same. It clears on plugin reload; changing a named widget id or inline content starts a new state identity.
- Janus measures the rendered widget and reuses that height for the loading shell; you normally do not need `min-height`. Without an explicit value, the skeleton uses a small `4rem` minimum. Use `min-height` only as an override for async or unusually tall widgets.
- `chrome: none` is reserved: it hides the Live Preview header, nothing else.

Janus shows a static loading skeleton while it reads widget files and local assets. It uses no animation or delay timer. It also measures the rendered widget and reuses that height for the next shell, so you normally do not need `min-height`; use `min-height` only as an override for async or unusually tall widgets. A normal remount runs `script.js` again, except for a widget's own `janus.block.setConfig` write; register cleanup with `janus.onUnload`, restore temporary UI state from `janus.state`, and read durable values from frontmatter or block config.

## Styling

A widget is isolated in a Shadow DOM, so Obsidian's own CSS for buttons, inputs, tables and headings does not reach it. Inherited text styles and theme variables do.

- Use theme variables for colour, background, border, font and radius: `--background-primary`, `--background-secondary`, `--background-modifier-border`, `--text-normal`, `--text-muted`, `--text-accent`, `--interactive-accent`, `--text-on-accent`, `--font-text`, `--radius-s`.
- Do not hard-code colours such as `#fff` or `rgb(...)`; they stay the same in every theme and often break contrast.
- Style your own buttons, inputs and tables. Obsidian component classes such as `clickable-icon` do nothing inside a widget.
- A widget that uses variables adapts to light, dark and custom themes automatically.

## Print and PDF

The content prints; controls do not. Put every interactive part — buttons, toolbars, filter rows, action bars — in an element with `class="janus-no-print"`:

```html
<div class="janus-no-print">
  <button type="button">Refresh</button>
</div>
```

Janus hides `.janus-no-print` in print and PDF export. Keep the data the controls act on outside that wrapper, so the printed page still shows the result.

- The Janus header never prints; do not rebuild it for export.
- For anything else that must not print, add your own `@media print` rule in the widget CSS.

## Keep it valid

- Clean up timers, listeners and `AbortController`s with `janus.onUnload`.
- Local assets are `.js` and `.css` files in the vault; link them with `<script src>` or `<link rel="stylesheet">`. Named widgets should use `./assets/...` so the folder stays portable.
- Menus and panels stay normal HTML: mark them `role="menu"`, `role="dialog"` or `role="alertdialog"`, and show/hide with `hidden`. Janus moves them outside the widget while visible, closes them on outside click, Escape and resize (a menu also on note scroll), and returns focus; do not grow the widget with `min-height`. For any other float use `popover`; Janus leaves it alone.
- Widgets run with full Obsidian and Electron privileges. The Shadow DOM is not a sandbox.

For the full `janus` API, namespaces, error codes and recipes, use the `janus-widgets` skill.
