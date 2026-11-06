---
name: scrape
description: Fetch any URL as clean, verbatim markdown with the global `scrape` CLI (HTML, JavaScript apps via headless Chromium, PDFs, Word/PowerPoint/Excel). Use whenever the user drops a link and wants its content read, saved, summarised, quoted or turned into notes, newsletter items, research or a brief, or says "scrape", "fetch this page", "read this URL", "get the text of", "pull this article", "what does this page say". Prefer it over WebFetch when the exact text matters, the page needs JavaScript, it is a PDF or document, or the site blocks bots. Not for browsing interactions (use Chrome tools) or LinkedIn/X harvesting.
---

# scrape: any URL to markdown

Global CLI installed at `~/.local/bin/scrape` (source: `~/OS/projects/scrape`). An MCP server `scrape` with `scrape_url` / `scrape_urls` is registered too; in Claude Code the CLI via Bash is the faster path.

## Default call

```
scrape <url> -q
```

Returns YAML front matter (title, author, date, sitename, description, url, clean_url, engine, word_count) and the main content as markdown. Cached 24h.

## Pick the right flags

| Situation | Command |
|---|---|
| Article, blog post, docs page | `scrape URL -q` |
| Landing page, pricing page, nav-heavy site, "read the whole page" | `scrape URL --full -q` |
| Page came back thin or wrong | `scrape URL -e browser --full -q` |
| Site blocks bots (403, Cloudflare) | `scrape URL -e jina -q` |
| PDF, docx, pptx, xlsx | `scrape URL -q` (auto-detected) |
| Only need the first part | `scrape URL -m 6000 -q` |
| Need structured fields | `scrape URL -j -q` then read `title`, `clean_url`, `markdown` |
| Many URLs | `scrape URL1 URL2 ... -q` or `printf 'u1\nu2\n' \| scrape - -q` |
| Save for later | `scrape URL -o path.md` or `-d dir/` |
| Cache is stale | add `--fresh` |

Engine `auto` (default) tries http, then headless Chromium if the result looks like a JS shell or is thin, then Jina. Progress and failures go to stderr; `-q` silences progress, failures still print.

## Rules

- Use `clean_url` from the front matter whenever you cite or reuse the link. It has tracking params stripped (utm_*, _bhlid, fbclid, ...), which is the newsletter rule from [[feedback_no_aggregator_links]].
- For newsletter drops and research, pull the page with `scrape` first, then reason over the markdown. Never paraphrase from memory.
- If all engines fail, say so with the stderr line. Do not guess the content.
- `--raw` dumps the fetched HTML when you need to inspect markup or debug extraction.
