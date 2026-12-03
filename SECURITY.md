# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Pallattu (`@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, `@pallattu/table`, or `@pallattu/deck`), please report it privately rather than opening a public GitHub issue.

- **GitHub Security Advisories (preferred):** Use the "Report a vulnerability" button in the [Security tab](https://github.com/jacob-git/pallattu-deck/security/advisories/new).
- **What to include:** Affected package and version, reproduction steps or minimal example, expected vs. actual behavior, and potential impact.

We will acknowledge reports within 3 business days and coordinate a fix and disclosure timeline.

## Security Model & Host Boundaries

- Pallattu runs entirely in the browser with zero external runtime dependencies on foundation packages.
- The host application owns authentication, authorization, credentials, data fetching, and durable storage.
- `DeckCapabilities` flags (`allowEdit`, `allowExport`, `allowShare`, `allowedWidgetTypes`) control UI affordances only and are not a security boundary; enforce authorization on the backend.
- Never place credentials, secrets, or tokens in `DeckConfig` JSON or shareable URL hashes.
- CSV export supports formula injection escaping (`escapeFormulas: true` in `@pallattu/table`).
- Custom cell renderers, detail renderers, and custom widgets are host-supplied code and should sanitize untrusted HTML before inserting it into the DOM.
