#!/usr/bin/env python3
"""Paper (app.paper.design) MCP over plain HTTP JSON-RPC.

Use this when the native mcp__paper__* tools are not connected in the session.
Paper.app must be running: it serves the MCP at http://127.0.0.1:29979/mcp.

Commands
  check                                  is Paper up, which file is active
  tools                                  list tool names
  call <tool> '<json-args>'              raw tool call, prints text result
  file <name>                            open the file named <name> (create if missing), prints fileId
  ensure-tokens                          create the hitl.es tokens in the active file if missing
  artboard <name> <w> <x> <y> [h]        create an artboard (h for fixed slides; pages: `fit` after inserts), prints nodeId
  delete <nodeId> [<nodeId>...]          delete nodes (and their descendants)
  insert <nodeId> <html-file|->          write_html insert-children from a file or stdin, prints new nodeId
  replace <nodeId> <html-file|->         write_html replace
  fit <nodeId>                           height: fit-content
  shot <nodeId> <out.png> [scale]        wait for paint, screenshot to file
  tree <nodeId> [depth]                  tree summary
  export <nodeId> [png|jpg|pdf] [scale]  export a node, prints the file paths Paper wrote
  export-pdf <nodeId> [<nodeId>...]      one combined PDF, pages ordered by canvas position
  finish                                 release working indicators (always call when done)
"""
import sys, json, time, base64, urllib.request, urllib.error, os

URL = os.environ.get("PAPER_MCP_URL", "http://127.0.0.1:29979/mcp")
HERE = os.path.dirname(os.path.abspath(__file__))


def rpc(method, params=None, _id=1):
    body = json.dumps({"jsonrpc": "2.0", "id": _id, "method": method, "params": params or {}}).encode()
    req = urllib.request.Request(URL, data=body, headers={
        "Content-Type": "application/json", "Accept": "application/json, text/event-stream"})
    with urllib.request.urlopen(req, timeout=180) as r:
        txt = r.read().decode()
    out = None
    for line in txt.splitlines():
        if line.startswith("data: "):
            out = json.loads(line[6:])
    if out is None:
        try:
            out = json.loads(txt)
        except Exception:
            raise SystemExit("paper_bridge: unparseable response: " + txt[:300])
    return out


FILE_ID = os.environ.get("PAPER_FILE_ID")  # set by open_file; injected into every file-scoped call
NO_FILE_ARG = {"list_files", "create_file", "get_guide", "get_font_family_info", "open_file"}


def call(tool, args=None):
    args = dict(args or {})
    if FILE_ID and tool not in NO_FILE_ARG and "fileId" not in args:
        args["fileId"] = FILE_ID
    res = rpc("tools/call", {"name": tool, "arguments": args})
    if "error" in res:
        raise SystemExit(f"paper_bridge: {tool} error: {json.dumps(res['error'])[:600]}")
    result = res.get("result", {})
    if result.get("isError"):
        msg = text_of(result)
        if "MCP limit" in msg or "Upgrade to Paper Pro" in msg:
            raise SystemExit("QUOTA: Paper's weekly MCP limit is used up (free plan). " + msg.strip()
                             + "\nFallback: scripts/render_local.py renders the same kit HTML to PNG with headless Chrome.")
        raise SystemExit(f"paper_bridge: {tool} isError: {msg[:600]}")
    return result


def text_of(result):
    return "".join(c.get("text", "") for c in result.get("content", []) if c.get("type") == "text")


def jtext(result):
    t = text_of(result)
    try:
        return json.loads(t)
    except Exception:
        return t


def check():
    try:
        files = jtext(call("list_files", {"limit": 20}))
    except (urllib.error.URLError, ConnectionError, OSError):
        print("DOWN: nothing listening on", URL, "- open Paper.app, then retry.")
        return 1
    active = [f for f in files.get("files", []) if f.get("active")]
    out = {"up": True, "team": files.get("teamName"), "activeFile": active[0]["name"] if active else None,
           "files": [f["name"] for f in files.get("files", [])][:10]}
    if active:
        try:
            info = jtext(call("get_basic_info"))
            out["artboards"] = [a.get("name") for a in info.get("artboards", [])]
            out["tokens"] = len(info.get("tokens", {}).get("items", []))
        except SystemExit:
            pass
    print(json.dumps(out, indent=1))
    return 0


def open_file(name):
    files = jtext(call("list_files", {"limit": 100})).get("files", [])
    match = [f for f in files if f.get("name") == name]
    if match:
        fid = match[0]["id"]
    else:
        fid = jtext(call("create_file", {"name": name}))["fileId"]
    global FILE_ID
    FILE_ID = fid
    call("open_file", {"fileId": fid})
    for _ in range(20):  # the app loads the file asynchronously; poll until file-scoped tools answer
        try:
            call("get_basic_info", {"fileId": fid}); break
        except SystemExit:
            time.sleep(0.5)
    print(fid)
    return fid


def ensure_tokens():
    sys.path.insert(0, HERE)
    from hitl_kit import TOKENS
    existing = {t.get("name") for t in jtext(call("get_tokens", {})).get("items", [])} if True else set()
    missing = [t for t in TOKENS if t["name"] not in existing]
    if not missing:
        print("tokens present:", len(existing)); return
    r = jtext(call("create_tokens", {"tokens": missing}))
    bad = [x for x in r.get("tokens", []) if x.get("result") != "created"]
    print(f"created {len(missing) - len(bad)} tokens" + (f", errors: {bad[:3]}" if bad else ""))


def artboard(name, w, x, y, h=900):
    """h is the real height for fixed-size slides; page artboards get `fit` after their last insert."""
    r = jtext(call("create_artboard", {"name": name, "styles": {
        "width": f"{int(w)}px", "height": f"{int(h)}px", "backgroundColor": "var(--color-bg)",
        "display": "flex", "flexDirection": "column", "left": f"{int(x)}px", "top": f"{int(y)}px"}}))
    print(r["id"]); return r["id"]


def read_html(src):
    return sys.stdin.read() if src == "-" else open(src).read()


def write(mode, node, src):
    r = jtext(call("write_html", {"html": read_html(src), "targetNodeId": node, "mode": mode}))
    nid = r["createdNodes"][0]["id"]
    print(nid); return nid


def fit(node):
    call("update_styles", {"updates": [{"nodeIds": [node], "styles": {"height": "fit-content"}}]}); print("fit", node)


def shot(node, out, scale=1, wait=3):
    time.sleep(float(wait))  # Paper paints new nodes lazily; an immediate capture is black
    res = call("get_screenshot", {"nodeId": node, "scale": float(scale)})
    for c in res.get("content", []):
        if c.get("type") == "image":
            open(out, "wb").write(base64.b64decode(c["data"])); print("saved", out); return out
    raise SystemExit("paper_bridge: no image in screenshot result")


def tree(node, depth=2):
    print(jtext(call("get_tree_summary", {"nodeId": node, "depth": int(depth)})).get("summary", ""))


def export(node, fmt="png", scale=2):
    """Paper writes the file itself (its export folder) and returns the path(s)."""
    r = call("export", {"type": "image", "nodes": {node: [{"format": fmt, "scale": f"{scale}x"}]}})
    print(text_of(r)[:2000])


def export_pdf(node_ids):
    r = call("export_combined_pdf", {"nodeIds": list(node_ids)})
    print(text_of(r)[:2000])


def finish():
    call("finish_working_on_nodes", {}); print("finished")


def main(argv):
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__); return 0
    cmd, a = argv[0], argv[1:]
    if cmd == "check": return check()
    if cmd == "tools":
        print("\n".join(t["name"] for t in rpc("tools/list")["result"]["tools"])); return 0
    if cmd == "call":
        print(text_of(call(a[0], json.loads(a[1]) if len(a) > 1 else {}))); return 0
    if cmd == "file": open_file(a[0]); return 0
    if cmd == "ensure-tokens": ensure_tokens(); return 0
    if cmd == "artboard": artboard(a[0], a[1], a[2], a[3], *(a[4:5])); return 0
    if cmd == "delete": call("delete_nodes", {"nodeIds": a}); print("deleted", a); return 0
    if cmd == "insert": write("insert-children", a[0], a[1]); return 0
    if cmd == "replace": write("replace", a[0], a[1]); return 0
    if cmd == "fit": fit(a[0]); return 0
    if cmd == "shot": shot(a[0], a[1], a[2] if len(a) > 2 else 1); return 0
    if cmd == "tree": tree(a[0], a[1] if len(a) > 1 else 2); return 0
    if cmd == "export": export(a[0], *(a[1:3])); return 0
    if cmd == "export-pdf": export_pdf(a); return 0
    if cmd == "finish": finish(); return 0
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
