# Security policy

The current version is for one trusted operator on a private network. HTTPS and Basic Authentication protect entry to the application; they do not isolate users or shells. The default deployment exposes a root tmux server to authenticated operators. Directory rules are not a sandbox. Do not use this version for untrusted users or expose it to the internet.

Report suspected vulnerabilities privately to an organization or repository maintainer. Do not open a public issue or attach credentials, private terminal output, or sensitive files. Include the affected revision, a short description of the impact, and enough environment details to investigate.
