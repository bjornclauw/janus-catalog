# Security

## The model

Janus widgets are ordinary HTML, CSS and JavaScript running inside Obsidian with full Obsidian/Electron privileges. The Shadow DOM isolates CSS and DOM, not JavaScript. A catalogue listing is **not** a sandbox and **not** a safety guarantee.

A maintainer reviews every submitted version for policy and obvious malicious behavior. Review cannot prove a widget safe, and a later dependency or remote endpoint can change.

## Installing

- Read the widget source before installing.
- Prefer widgets whose behavior matches their declared `capabilities`.
- Copy the whole folder; do not add unknown files to a widget.
- The Janus catalog tab, when it ships, will verify hashes and require confirmation. It will not auto-install or auto-update.

## Reporting

Report a malicious or broken widget privately to the maintainers listed in `GOVERNANCE.md`. Do not open a public issue with exploit details before the maintainers respond.

Include:

- the widget id and version;
- the repository path or commit;
- what the code does;
- how to reproduce it safely.

Maintainers may remove the widget, reserve its id and publish a short notice without exposing reporter details.

## Workflow security

- Pull requests use `pull_request`, not `pull_request_target` with a fork checkout.
- CI does not execute widget code; it runs syntax and static signal checks only (imports, filesystem/process access, delete and mass delete, moves, network hosts, browser APIs, HTML sinks, obfuscation).
- The deploy workflow uses the least permissions needed for GitHub Pages.
- Third-party actions should be reviewed and pinned where practical.

## No warranty

The catalogue and its widgets are provided as-is. Widget authors are responsible for their code; users are responsible for what they install.
