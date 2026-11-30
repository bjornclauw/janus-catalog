# Contributing

Every widget is reviewed source code. Keep the folder self-contained and the metadata honest.

## Before you start

- The widget API is version 1. Do not invent `ui` methods; see `skills/janus-widgets/references/api.md`.
- A widget must have a license. Use an SPDX identifier such as `MIT`, `Apache-2.0` or `CC0-1.0`.
- Do not submit code you cannot explain, license or maintain.

## Add a widget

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
8. Open a pull request. Sign off the DCO with `git commit -s`.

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
