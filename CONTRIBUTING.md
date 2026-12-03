# Contributing to Pallattu Deck

Thank you for your interest in contributing to Pallattu Deck.

## Core Principles

- **Zero third-party runtime dependencies:** Foundation packages (`@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, `@pallattu/table`) keep `"dependencies": {}` and implement runtime features using native browser APIs.
- **Independent product adoption:** Tables and charts must work standalone without requiring `@pallattu/deck`, studio CSS, or global initialization.
- **Strict TypeScript:** All packages compile with `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, and `noUnusedParameters`.

## Local Setup

```bash
npm install
npm run build
npm run typecheck
npm test
npm run verify:packages
```

Start the interactive playground while developing:

```bash
npm run dev
```

## Before Opening a Pull Request

1. Run `npm run build && npm run typecheck && npm test && npm run verify:packages` and verify zero errors.
2. When modifying UI, chart, table, layout, or playground behavior, verify changes in a real browser against `npm run dev` (checking console errors, SVG label bounds, table alignment, keyboard/focus behavior, cross-filtering, edit mode, and light/dark themes).
3. Add automated tests for new behavior or bug fixes.
4. Update relevant `README.md` files and `BACKLOG.md` if public APIs or tracked items change.
5. Keep commit messages, PR descriptions, docs, and comments concise and plain.

## Architecture Notes

See [AGENTS.md](AGENTS.md) for package boundaries, technical decisions, and quality standards.
