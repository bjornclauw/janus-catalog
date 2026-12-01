<p align="center"><img src="site/assets/logo-mark.png" width="150" alt="Janus"></p>

# Janus Catalogue

Widgets and agent skills for Janus, an Obsidian plugin that renders HTML/CSS/JavaScript `ui` blocks in notes.

- Browse and search widgets on the static catalogue.
- Copy a widget folder into `<vault>/<your Janus folder>/widgets/<id>/`.
- Install the skills as plain folders, or as an OpenCode HTTP catalog.
- Submit a widget by pull request; a maintainer reviews every version.

## Repository layout

```text
catalog.json              generated index; do not edit
schema/                   widget and catalog schemas
widgets/<id>/             self-contained widget folder
  widget.json             metadata, capabilities, block example
  index.html
  style.css
  script.js
  assets/                 optional local assets, referenced as ./assets/...
  README.md
skills/                   agent skills and index.json
site/                     static catalogue site
  assets/                 logo and other site assets
scripts/                  new, validate, scan, catalog, build, serve
reports/                  generated validation report (ignored)
types/                    widget API types
```

## Local development

Requires Node 20+.

```bash
npm test          # static signal tests + validate every widget
npm run catalog   # regenerate catalog.json
npm run build     # validate + catalog + dist/
npm run start     # serve dist/ on http://localhost:4173
```

Validation writes `reports/validation.json` and `reports/validation.md`. The report counts errors, high signals, warnings and info per widget. High and warning findings are review signals, not proof of malicious code.

## Install a widget

The Janus root is configurable (default `Janus`; legacy vaults may use `_UI`). Copy the whole widget folder:

```text
widgets/weather/  ->  <vault>/<your Janus folder>/widgets/weather/
```

Then add the block from the widget's detail page, for example:

````markdown
```ui
weather
city: Gent
latitude: 51.05
longitude: 3.72
```
````

Widgets are code. They run with full Obsidian and Electron privileges. A catalogue listing means a maintainer reviewed that version; it is not a sandbox or a safety guarantee.

The catalogue computes access from the source with a static scan: network hosts, vault read/write/delete/move, frontmatter writes, block config, note navigation, filesystem, shell, host access, storage, geolocation, clipboard, media, devices, external navigation, downloads, peer-to-peer, credentials, workers and notifications. Nothing is hand-filled; a widget only adds `capabilities` for what the scanner cannot see (for example a host assembled at runtime), and the build merges it in.

Every widget has one category from a fixed list (`Plan`, `Track`, `Capture`, `Learn`, `Navigate`, `Analyze`, `Display`, `Layout`, `Automate`) and uses tags for its topic. The rules are in [CONTRIBUTING.md](CONTRIBUTING.md#categories).

A maintainer records the reviewed version and file hash in `reviews/<id>.json` with `npm run review`; CI fails when the review is missing, stale, or does not acknowledge the scanner's high signals.

## Install the skills

OpenCode can use the HTTP catalog:

```jsonc
{
  "skills": ["https://YOUR-SITE/janus-catalog/skills/"]
}
```

For other agents, copy `skills/janus-quickstart` and/or `skills/janus-widgets` into the agent's skills directory.

## Add a widget

```bash
npm run new -- --id my-widget --title "My widget"
```

Fill in `widget.json`, make the folder self-contained, run `npm test`, and open a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## Licensing

The catalogue code and site are MIT. Every widget declares its own SPDX license in `widget.json`; unlicensed widgets are rejected. Contributions are accepted under the Developer Certificate of Origin (`git commit -s`).

## Status

The first release is curated: only official widgets are listed while the schema, validation and install flow settle. Community submissions follow the same review path.
