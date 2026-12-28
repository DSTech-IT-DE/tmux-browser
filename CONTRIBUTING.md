# Contributing

Use English for issues, pull requests, documentation, and interface text. For larger changes, open a feature request before implementing them. Keep each pull request focused and explain what changed, why, and how you verified it.

## Development checks

Follow the README setup on a disposable Linux VM or test host. The default deployment uses a root tmux socket, so do not point it at a shared or production tmux server for development.

```sh
docker compose -f compose.dev.yml config --quiet
docker compose -f compose.dev.yml build
docker run --rm --network none --entrypoint python3 tmux-browser-browser -m py_compile /app/bridge.py
git diff --check
```

For terminal or session changes, verify attach, switching, creation, and the cancel and confirm paths for deletion using disposable sessions. For upload changes, verify terminal drops, sidebar uploads, image, text and PDF previews, unsupported file rejection, and expiry. Include browser and host versions when relevant.

Never include credentials, private keys, local settings, Scratchpad files, or private terminal output. Report suspected vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
