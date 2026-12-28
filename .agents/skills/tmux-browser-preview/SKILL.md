---
name: tmux-browser-preview
description: Share a local artifact, such as an HTML mockup, PDF, image, or text report, as a temporary authenticated preview in tmux Browser. Use when the user wants to inspect a generated file in their browser without deploying an app or transferring the whole project.
---

# Share an artifact in tmux Browser

1. Identify the exact file the user intends to see. Do not share unrelated files, secrets, or sensitive data. The preview is accessible to any user signed into the instance who knows its URL.
2. Run the installed helper on the tmux Browser host, not inside the app container. On `ubu-dev1` the default command is:

   ```sh
   sh /opt/tmux-browser/preview-file.sh /absolute/path/to/artifact.html
   ```

   On another host, use the helper from that installation. Do not change directory permissions or bypass filesystem approval if the helper cannot write to its Scratchpad.
3. If the helper succeeds, give the user the exact Scratchpad path it prints so they can click it when shown in the tmux Browser terminal. For a direct link, use the instance's verified HTTPS origin followed by `/api/files/` and the basename of the printed path. On `ubu-dev1`, the origin is `https://172.16.1.17:64000`. The link needs the existing browser login and expires after about 24 hours. Never include credentials in a URL or response.

The helper makes a copy and does not modify the original. Supported files include PNG, JPEG, WebP, GIF, PDF, HTML, Markdown, TXT, CSV, TSV, LOG, JSON, and YAML, up to 10 MiB. For an HTML mockup, prefer a single HTML file with inline CSS and embedded data images. HTML previews are sandboxed: no JavaScript, form submissions, or external assets. Use a separately authorized preview server only if the user needs a live site. A request for a static preview is not a request to deploy or restart anything.
