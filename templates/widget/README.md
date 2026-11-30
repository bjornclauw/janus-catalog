# Widget template

`npm run new -- --id my-widget --title "My widget"` creates a widget from `scripts/new-widget.mjs`.

A released widget folder contains:

```text
widgets/<id>/
  widget.json      catalogue metadata
  README.md        install, config, network access
  index.html       markup; no inline style/script for named widgets
  style.css
  script.js
  assets/          optional local .js/.css, referenced as ./assets/...
```

See `CONTRIBUTING.md` for the checklist.
