# tmux Browser

Manage existing tmux sessions on a Linux host from your browser. Switch between shells and CLI agents without interrupting their work. No SSH tunnel is required on a trusted LAN or VPN.

> **Security model:** This is a single-operator admin tool, not a multi-user terminal service. The supplied Compose setup connects to the host's root tmux server. Anyone who can sign in can effectively run commands as root on the host. Do not expose it to the public internet. Folder rules select a starting directory; they do not restrict shell access.

## What it does

- Browse sessions and windows in a sidebar. Switching windows does not stop running processes.
- Create sessions in approved directories and optionally delete sessions after confirmation.
- Drop files onto the terminal to paste their paths without pressing Enter. Drop them onto the sidebar to save them for later.
- Preview files and copy their paths from File History. The list is stored in the current browser. Files expire after about 24 hours and can be up to 10 MiB each.
- Supported formats: PNG, JPEG, WebP, GIF, PDF, and UTF-8 Markdown, TXT, CSV, TSV, LOG, JSON, and YAML. Text previews show source rather than rendering markup. PDFs use the browser's PDF viewer, with an option to open them in a new tab.

## Quick start

Requirements: Linux, Docker Compose, and an existing root tmux server listening on `/tmp/tmux-0/default`. Run these commands from the repository root:

```sh
cp settings.example.json settings.json
cp .env.example .env
mkdir -m 700 -p scratchpad
docker compose -f compose.dev.yml build
sh init-tls.sh
docker compose -f compose.dev.yml up -d
```

Open `https://127.0.0.1:64000` on the host and sign in as `operator`. The initial password is stored in `tls/initial-password.cred`. Import `tls/ca.pem` on the client to trust the certificate. Never copy the private keys to a client. `init-tls.sh` does not overwrite an existing TLS directory.

The defaults bind to loopback. For LAN or VPN access, set `BROWSER_BIND_IP` and optionally `BROWSER_PORT` in `.env`, update `origin` in `settings.json`, and pass the same `BROWSER_BIND_IP` as an environment variable when running `init-tls.sh`. Do this before generating certificates. The TLS script supports IPv4 addresses and accepts an optional `BROWSER_USER` environment variable.

## Configuration

| `settings.json` key | Purpose |
| --- | --- |
| `origin` | The exact HTTPS origin, without a trailing slash. Include the port if it is not 443. |
| `workspaceRoot` | Absolute path at the top of the directory picker. |
| `allowedPaths` | Relative directories that may be selected. `.` selects the workspace root. Parent directories can appear for navigation without being selectable. |
| `blockedPaths` | Relative directories denied by the picker and API, including their descendants. Denials override allowed paths. |
| `allowSessionDeletion` | Enables session deletion in both the sidebar and API. Off in the sample settings. |

The picker reads the configured directory list, not the host filesystem. Use paths that exist on the host and restart the browser service after changing settings. Only supported, temporary Scratchpad files are available through the authenticated preview endpoint; it does not serve arbitrary host files.

## Operations

```sh
docker compose -f compose.dev.yml ps
docker compose -f compose.dev.yml logs --tail=40
docker compose -f compose.dev.yml up -d --build
```

A browser service restart disconnects browser terminals without ending host sessions. If you explicitly delete the last session, the application sets `exit-empty off` on the running tmux server so you can create another session. After rebooting the host, start tmux before starting the browser service.

When a browser and SSH client share a tmux window, they share its dimensions. With `window-size latest`, the most recently active client determines the size.

## Contributing and license

See [Contributing](CONTRIBUTING.md) and the [security policy](SECURITY.md). This project is licensed under the [MIT License](LICENSE).
