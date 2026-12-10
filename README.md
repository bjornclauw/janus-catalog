<p align="center"><img src="site/assets/logo-mark.png" width="150" alt="Janus"></p>

# Janus Catalogue

[Browse the catalogue](https://bjornclauw.github.io/janus-catalog/) · Widgets for Janus, an Obsidian plugin that renders HTML/CSS/JavaScript and OpenUI `janus` blocks in notes.

- Browse and search widgets on the static catalogue.
- Install with **Copy for Janus**, then **Janus: install widget** in Obsidian. Or copy a widget folder into `<vault>/<your Janus folder>/widgets/<id>/`.
- Submit a widget from a GitHub issue form (paste a bundle, no git or npm) or by pull request; a maintainer reviews every version.

## Repository layout

```text
catalog.json              generated index; do not edit
schema/                   widget and catalog schemas
widgets/<id>/             self-contained widget folder
  widget.json             metadata, capabilities, block example
  index.html
  style.css
  script.js
  index.openui            OpenUI widget: this file replaces the three above
  screenshot-light.png    generated preview, light
  screenshot-dark.png     generated preview, dark
  assets/                 optional local assets, referenced as ./assets/...
  README.md
skills/                   agent skills (kept out of the site)
docs/                     widget and start guides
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
npm run screenshot -- --id weather   # render light and dark screenshots
npm run build     # validate + catalog + dist/
npm run start     # serve dist/ on http://localhost:4173
```

The screenshot command renders the widget in headless Chromium with a mock `janus` API and the `block.example` config. By default it writes `screenshot-light.png` and `screenshot-dark.png`; use `--theme light` or `--theme dark` for one. Run `npx playwright install chromium` once before using it. Use `--width 760` or `--wait 4000` when the default does not fit. A network widget needs the network; the result is a snapshot, so regenerate it after a visual change. The command runs the widget's JavaScript, so only use it on code you trust. The harness mounts the widget in the page body rather than a Shadow DOM, so a widget that depends on shadow-specific selectors may need a manual check.

Validation writes `reports/validation.json` and `reports/validation.md`. The report counts errors, high signals, warnings and info per widget. High and warning findings are review signals, not proof of malicious code.

## Install a widget

**Copy for Janus** on a widget's page copies one block of JSON (`{"janusWidget": 1, "id", "version", "files"}`). In Obsidian run **Janus: install widget**, paste it and confirm. Janus shows the files and whether the widget runs code, then writes them to `Janus/widgets/<id>/`. The plugin downloads nothing. The build writes the bundle to `widgets/<id>.janus.json`.

To install by hand instead: the Janus root is configurable (default `Janus`). Download the widget's zip from the catalogue and extract it into `<vault>/<your Janus folder>/widgets/`, or copy the whole folder:

```text
widgets/weather/  ->  <vault>/<your Janus folder>/widgets/weather/
```

Then add the block from the widget's detail page, for example:

````markdown
```janus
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

## Documentation

- [Start here](docs/start-here.md)
- [Widget API and guide](docs/widget-api.md)

The catalogue site lists widgets only; these guides live in the repository.

## Install the skills

The `skills/` folder is for agents and is not published on the catalogue site. Copy `skills/janus-quickstart`, `skills/janus-widgets` and/or `skills/janus-local-models` into the agent's skills directory.

## Add a widget

```bash
npm run new -- --id my-widget --title "My widget"
```

Fill in `widget.json`, make the folder self-contained, run `npm test`, and open a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## Licensing

The catalogue code and site are MIT. Every widget declares its own SPDX license in `widget.json`; unlicensed widgets are rejected. Contributions are accepted under the Developer Certificate of Origin (`git commit -s`).

## Status

The first release is curated: only official widgets are listed while the schema, validation and install flow settle. Community submissions follow the same review path.
