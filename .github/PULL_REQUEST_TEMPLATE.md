# Pull request

## Widget

- [ ] Folder `widgets/<id>/` and `widget.json` id match.
- [ ] `index.html`, `style.css`, `script.js` are present.
- [ ] All runtime files are listed in `widget.json`; local assets use `./assets/...`.
- [ ] No remote assets, ES modules, `../`, absolute vault paths or opaque/minified-only code.
- [ ] Access is detected from the code; if the widget reaches something the scanner cannot see, it is listed under `capabilities` in `widget.json`.
- [ ] License is an SPDX identifier and I have the right to submit the code.
- [ ] README explains config, network access and setup.
- [ ] `npm test` and `npm run build` pass.
- [ ] Screenshots generated with `npm run screenshot` (light and dark) and committed.
- [ ] `git commit -s` DCO sign-off is present.

## Review notes

- [ ] This is a new widget / an update to an existing widget.
- [ ] Version was bumped for an update.
- [ ] I tested the widget in a real Obsidian vault and state the version and platform here.

## Notes for the reviewer

<!-- Anything risky, unusual or worth checking. -->
