# Paper: how to drive it, and its quirks

## Two transports, same tools

1. **Native**: `mcp__paper__*` tools (load with `ToolSearch "+paper"`). Available only if Paper.app was running when the session started (or after `/mcp` reconnect).
2. **Bridge**: `scripts/paper_bridge.py` talks to Paper's HTTP MCP at `http://127.0.0.1:29979/mcp` with plain JSON-RPC. Same tools, same arguments, works in any session as long as Paper.app is open. `paper_bridge.py check` tells you in one line.

Pick native when it is there (faster feedback in the transcript), bridge otherwise. Never wait for a reconnect.

## Tool cheat sheet

| Need | Tool |
|---|---|
| orient | `get_basic_info`, `get_tree_summary(nodeId, depth)` |
| file | `list_files`, `create_file(name)`, `open_file(fileId)` |
| tokens | `get_tokens`, `create_tokens([{type,name,value}])` |
| build | `create_artboard(name, styles{width,height,left,top,...})`, `write_html(html, targetNodeId, mode insert-children/replace)` |
| edit | `update_styles`, `set_text_content`, `move_nodes`, `duplicate_nodes`, `delete_nodes`, `rename_nodes` |
| verify | `get_screenshot(nodeId, scale)` |
| ship | `export(type, nodes[{nodeId, scale}])`, `export_combined_pdf(nodeIds)` |
| always last | `finish_working_on_nodes()` |

## Quota (found 2026-08-26, 13:15 CEST)

Paper's **free plan has a weekly MCP call limit**. When it is used up every tool call, even `list_files`, returns `Weekly MCP limit reached. It resets in 3 days. Upgrade to Paper Pro to continue.` The bridge surfaces this as `QUOTA: ...`. Two ways out: Paper Pro (paper.design/pricing, then close and reopen Paper), or `scripts/render_local.py`, which renders the identical kit HTML to PNG with headless Chrome (no canvas, no live drawing, same pixels). Budget the demo: one full carousel is roughly 25 calls; a page is 12-15; screenshots and exports count too.

## Quirks learned 2026-08-25 (each cost a round-trip)

- **Inline colour spans are flattened.** `<h1>Humans in charge<span style="color:blue">.</span></h1>` becomes one black text node. Build headings word-by-word in a wrapping flex row (`hitl_kit.heading`). Same for `LOOP` in the wordmark (`hitl_kit.wordmark`).
- **Screenshots right after a write are black or show the old state.** Wait 2-3 s, then capture. `paper_bridge.py shot` waits for you.
- **SVG `fill-opacity` is ignored** (renders solid). Use 8-digit hex: `#0F62FE12`.
- **CSS gradients and mask-image are not rendered**; skip the engineering grid or draw it as SVG lines.
- `create_artboard` needs a px height; set `height: "fit-content"` via `update_styles` after the last insert for page-type artboards.
- `write_html` `replace` keeps the position in the parent; use it to fix one band without rebuilding the page.
- Numbers like `250K` wrap inside narrow flex children: put `white-space:nowrap` on figures and `flex-shrink:0` on their column.
- `get_screenshot` caps the image at ~2000px on the long side; for a long page that is enough to review layout, use scale 2 on a child node to read small text.
- The active file is sticky per session for native tools; the bridge follows whatever `open_file` last set (or the file active in the app).
- Font check: `get_font_family_info(["IBM Plex Serif","IBM Plex Sans","IBM Plex Mono"])`; all weights present via Google Fonts.
