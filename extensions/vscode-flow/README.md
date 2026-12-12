# Pallattu Flow Markdown Preview (VS Code)

Zero-dependency VS Code extension that renders fenced `pallattu-flow`, `pflow`, and `pallattu-flow-json` code blocks directly inside VS Code's built-in Markdown preview, with TextMate syntax highlighting in `.md` files.

## Features

- Renders all 19 `@pallattu/flow/dsl` diagram families (flowcharts, state machines, ER schemas, UML class and use-case diagrams, system architectures, mindmaps, sequence diagrams, swimlanes, org charts, git branch graphs, timeline roadmaps, user journeys, C4 diagrams, Cloud/K8s deployment topologies, packet bit-fields, BPMN 2.0 processes, requirement traceability diagrams, and 2x2 quadrant priority matrices) plus `FlowGraphConfig` JSON blocks.
- Automatic CSS-only Light, Dark, and High-Contrast SVG switching (`pallattuFlow.theme: "auto"`) with zero webview scripts.
- Per-block fence attribute overrides (`theme=light|dark`, `direction=LR|RL|TB|BT`, `title="..."`).
- Accessible error fallback (`role="alert"`) with HTML-escaped source when a diagram block has a syntax or schema error.

## Usage in Markdown

````markdown
```pallattu-flow
sequence
actor user "User"
service api "Order API"
user ->> api: Create Order
```
````

## Extension Settings

| Setting | Default | Description |
| --- | --- | --- |
| `pallattuFlow.theme` | `"auto"` | `"auto"` (follows VS Code theme), `"light"`, or `"dark"` |
| `pallattuFlow.languages` | `["pallattu-flow", "pflow", "pallattu-flow-json"]` | Fenced code block languages rendered as diagrams |
| `pallattuFlow.padding` | `32` | Outer SVG padding in pixels (`16..128`) |

## Local Development & Packaging

From the monorepo root:

```bash
npm --prefix extensions/vscode-flow run typecheck
npm --prefix extensions/vscode-flow run build
npm --prefix extensions/vscode-flow run package
```

Launch an Extension Development Host in VS Code (`code --extensionDevelopmentPath="$PWD/extensions/vscode-flow"`) and open any `.md` file's Markdown Preview (`Cmd+Shift+V` / `Ctrl+Shift+V`).

To upload manually to the VS Code Marketplace (`https://marketplace.visualstudio.com/manage`), make sure `"publisher"` in `extensions/vscode-flow/package.json` matches your Marketplace Publisher ID, then run `npm --prefix extensions/vscode-flow run package` to generate the `.vsix` file.

## Offline & Security Boundary

Runs 100% locally inside VS Code's Markdown extension host with zero network requests, zero webview `<script>` tags, and zero external runtime dependencies.
