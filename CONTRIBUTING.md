# Contributing

Every widget is reviewed source code. Keep the folder self-contained and the metadata honest.

## Before you start

- The widget API is version 1. Do not invent `janus` methods; see `skills/janus-widgets/references/api.md`.
- A widget must have a license. Use an SPDX identifier such as `MIT`, `Apache-2.0` or `CC0-1.0`.
- Do not submit code you cannot explain, license or maintain.

## Submit without git or npm

1. In Janus run **Manage widgets** and press **Copy bundle** on your widget.
2. Open **Issues, New issue, Submit a widget** and paste the bundle into the form. Fill in the title, description, category and license. A bundle over 65,000 characters can be attached as `bundle.txt` instead.
3. The `Widget submission` workflow checks the bundle, writes `widgets/<id>/`, scans the code, makes screenshots (OpenUI widgets included) and opens a pull request. Problems are posted on the issue in plain language; edit the issue to retry.
4. A maintainer reads the code and comments `/approve`. The `Approve widget` workflow records `reviews/<id>.json` and regenerates `catalog.json`.

To update a widget, raise its `version`, copy the bundle again and submit the form with the same id. Only its author (the GitHub login in `widget.json`) or a maintainer can update it.

### Maintainer setup

- Labels `widget-submission` (set by the form) and `needs-changes` (created on first use).
- Repository variables, optional: `JANUS_REF` (ref of `obsidian-janus` that has `scripts/openui-preview.mjs`, default `main`) and `OPENUI_PACK_REF` (ref of `janus-openui-pack`, default `main`; its root holds `pack.json`, `render.js` and `style.css`).
- Pushes and pull requests made with the default `GITHUB_TOKEN` do not start other workflows. If branch protection requires the `Validate` check, add a `CATALOG_BOT_TOKEN` secret (a fine-grained token with contents and pull-request write access) so the bot's commits trigger it.

## Add a widget with git

```bash
npm run new -- --id my-widget --title "My widget"
```

Then:

1. Put `index.html`, `style.css` and `script.js` in `widgets/<id>/`.
2. Put local assets in `widgets/<id>/assets/` and reference them as `./assets/file.js` or `./assets/file.css`. `../`, remote URLs and ES modules are rejected.
3. List every runtime file in `widget.json`.
4. Fill in `block.example` and optional `block.config`.
5. Capabilities are computed from your code — there is nothing to declare. Only if the widget reaches something the scanner cannot see (for example a host assembled at runtime) add it to `capabilities` in `widget.json`; the build merges it into the detected list.
6. Write `README.md`: what it does, config, network hosts, setup, and any risk.
7. Run `npm test` and `npm run build`.
8. Generate the screenshots: `npm run screenshot -- --id my-widget` writes `screenshot-light.png` and `screenshot-dark.png`; commit both. The command sets `screenshots` in `widget.json`.
9. Open a pull request. Sign off the DCO with `git commit -s`.

## OpenUI widgets

A widget may be an OpenUI program instead of HTML, CSS and JavaScript. Put the program in `index.openui` and list only that file in `widget.json` (no `index.html`, `style.css`, `script.js` or `assets/`). The scanner reads the tools the program calls (`Query`, `Mutation`) and computes access from them. Unknown tools and an `http_request` without a literal URL are flagged. Config lines are `$variables`; declare defaults in the program and document the keys in `block.config`. Say in the README that the widget needs the OpenUI component pack and **Enable JavaScript**. Screenshots of OpenUI widgets need `JANUS_REPO` (an `obsidian-janus` checkout with `npm ci`) and `OPENUI_PACK` (the folder with `pack.json` and `render.js`) in the environment; the submission workflow sets both.

## Categories

Every widget has exactly one `category` from this list. It describes the widget's job in the note, not its topic — put the topic in `tags` (`weather`, `habit`, `finance`).

| Category | Use it for |
| --- | --- |
| `Plan` | Pending tasks, projects and upcoming time: todo, kanban, agenda, countdown, pomodoro. |
| `Track` | Repeated entries with history or progress: habit tracker, water intake, budget, sleep log, activity graph. |
| `Capture` | Information you submit into the vault: quick capture, scratchpad, frontmatter form, poll. |
| `Learn` | Question, answer and score: flashcards, quiz, vocabulary practice. |
| `Navigate` | Moving through the vault: search, backlinks, table of contents, breadcrumb, tag cloud, daily-note calendar. |
| `Analyze` | Derived from data you have: vault statistics, word count, backlink count, calculator, converter, expense split. |
| `Display` | Information or media as supplied: weather, clock, quote, ticker, gallery, embed, JSON or API viewer. |
| `Layout` | Visual structure only: section header, columns, cards, divider. |
| `Automate` | Acts on its own: archive on rename, update frontmatter on change, scheduled reminder, auto-index. |

If a widget fits two, apply this order and stop at the first match:

**Layout → Automate → Learn → Navigate → Track → Plan → Capture → Analyze → Display**

- **Track vs Plan** — history of past entries is `Track`; pending items and future time are `Plan`.
- **Capture vs Automate** — you submit it, `Capture`; it acts without you, `Automate`.
- **Analyze vs Display** — derived from your vault or your input is `Analyze`; supplied or external information is `Display`, even when charted.
- **Navigate vs Display** — the main click opens a vault note, `Navigate`; read-only content, including external links, is `Display`.
- **Learn vs Track** — the drill interaction is the point, `Learn`; the recorded history is the point, `Track`.
- **Layout** never reads, fetches or writes data.

Do not invent a category or add "Other"; raise it in the pull request so the list is changed deliberately.

## Review

A maintainer checks:

- the manifest, files and id;
- the static signals: delete/mass delete, move/mass move, `require`/import, `app`/host access, filesystem/process access, network hosts, browser API use (storage, geolocation, clipboard, media, devices, workers, notifications), HTML sinks and obfuscation;
- that the detected access matches the description and the README;
- that nothing the scanner cannot see is missing from `capabilities`;
- license and provenance;
- theme variables, print behavior, keyboard access and narrow widths.

Static findings are review signals, not proof of malicious code. CI does not execute a widget.

The maintainer records the exact reviewed version in `reviews/<id>.json`:

```bash
npm run review -- --id my-widget --reviewer "Name" --high 0
```

The review covers the current runtime file hash. A code change, version change or newly appearing high signal invalidates it: CI fails until a maintainer reviews and acknowledges the new version with `--high <count>`. `reviews/` is maintainer-owned; do not edit it in a contribution unless you are the reviewer.


A version bump is required for any change to an existing widget. Do not edit a released version silently.

## Style

- Use Obsidian theme variables, not fixed hex colours.
- Keep assets inside the widget folder unless the asset is a shared library with a declared path.
- Do not add a build step, framework, iframe, `postMessage` or remote dependency.
- Use `min-height` only when an async or unusually tall widget needs a first-frame floor; Janus measures and reuses the rendered height.
- No analytics, tracking or opaque/minified-only code.

## License and DCO

By contributing, you certify the Developer Certificate of Origin 1.1 (`git commit -s`) and agree that your widget is distributed under the SPDX license in its `widget.json`. The catalogue code and site are MIT.

## Removal

A maintainer may remove a widget that is malicious, unmaintained, mislicensed or no longer builds. The id stays reserved so a replacement cannot silently take its place.
