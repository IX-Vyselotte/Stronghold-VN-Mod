## 2026-12-15

### push-github redacts this project's API/host addresses from the pushed tree

- `tools/push-github.mjs` now has an API-host redaction pass over the staged tree (like the existing new-ID scrub; the files on disk are never modified): hosts of the project's own domains (`CONFIG.apiHosts`, subdomains included) are replaced in every form — http/wss URLs, bare `host:port`, plain text, and the `\.` escaped form in regex literals — every host inside values assigned to `SP_REGIONS` / `SP_REGION_SOCKETS` is replaced whatever domain it uses, and the host of any URL carrying the internal `/_peer/` endpoint is replaced too. The commit message is filtered the same way. A file that still contains a project API/host address after redaction is dropped from the push instead of leaking it.
- Third-party URLs and hosts (github.com, asset CDNs, wikis, localhost/LAN addresses) are untouched. Extra project domains can be added with `--api-host <domain>` (repeatable) or `PUSH_GITHUB_API_HOSTS`; hosts are also derived from the local `SP_REGIONS` / `SP_REGION_SOCKETS` environment. `--no-api-redact` disables the pass and prints a warning. The redacted addresses themselves are never printed to the console or the log.

Kind: internal

Server cost: none (local tooling only)
