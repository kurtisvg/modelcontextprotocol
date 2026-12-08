# Hugo + Tailwind Replacement Prototype for MCP Docs

This branch (`docs-remove-mintlify`) holds a working prototype replacing Mintlify with **Hugo + Tailwind CSS + Cloudflare Workers** for the Model Context Protocol documentation site, without editing any files under `docs/`.

## Why we explored this alternative

Motivated by `2_publishing_proposal.md` and our experience with `blog/` and `kvg.dev`:

1. **PR previews without Mintlify's Enterprise gate:** Mintlify gates Admin API keys (needed for automated PR preview workflows) behind Enterprise plans and leaves fork preview gaps.
2. **Build reproducibility:** Generating the full static site from pinned binaries (`hugo`, `tailwindcss`, `node`) ensures the same source commit always produces the same output.
3. **One toolchain across the repo:** `blog/` already uses Hugo + Cloudflare preview actions (`modelcontextprotocol/actions/hugo-build` and `modelcontextprotocol/actions/cloudflare-pages-preview/{deploy,cleanup}`).
4. **Ownership of agent endpoints:** Keeps `/mcp`, `/llms.txt`, per-page `.md` (`Accept: text/markdown`), and `/.well-known/agent-skills/index.json` under MCP's own control.

## How it works

The build runs in ~3–5 seconds with zero edits to `docs/*.mdx`, `docs/docs.json`, `docs/style.css`, or the `docs/registry/` subtree sync:

1. **MDX-to-Hugo preprocessor (`scripts/prepare-docs.mjs`):**
   - Audits showed all 367 `.mdx` files contain 0 `import` statements, 1 local `export` constant (`CHECK` in `extensions/client-matrix.mdx`), and 18 Mintlify JSX tags (`Note`, `Warning`, `Tip`, `Info`, `Card`, `CardGroup`, `CodeGroup`, `Frame`, `Badge`, `Steps`/`Step`, `Tabs`/`Tab`, `Icon`, `Accordion`/`AccordionGroup`, `Tooltip`, `Tree`/`Tree.Folder`/`Tree.File`).
   - Converts those 18 tags, JSX `style={{ ... }}` objects, and `className=` attributes into Hugo Markdown + shortcodes under `.generated/content/`.
   - Reads `docs/docs.json` to generate navigation data (6 tabs, 6 version switchers, prev/next links) and Cloudflare `_redirects` (all 125 rules, including 10 `302`s and 8 wildcards).
   - Emits static agent endpoints: per-page `.md` files, `/llms.txt` (366 entries), `/.well-known/agent-skills/index.json` + `skill.md` (with SHA-256 digests from `docs/.mintlify/skills/`), and `/mcp-index.json`.
2. **Tailwind CSS v4 (`src/input.css`):**
   - Uses Mintlify's exact `:root` color tokens (`--background-dark: 14 14 16`, `--gray-50..950`) and loads `docs/style.css` untouched via `#content-area`, `#table-of-contents`, `#enable-section-numbers`, and `#schema-reference`.
3. **Hugo Extended (`layouts/`):**
   - Renders all 375 pages into `public/` with Mintlify's `mint`-theme layout: dismissible banner, sticky navbar, 6-tab bar, collapsible sidebar groups with scroll persistence, version dropdown, mobile drawer, right TOC with scrollspy, CodeGroup tabbing, FontAwesome 6 icons, native older/draft version banners, and Mermaid live light/dark re-rendering.
4. **Cloudflare Workers + Static Assets (`functions/mcp.ts`):**
   - Serves `public/` (with `_redirects`) plus a stateless Streamable HTTP `/mcp` endpoint (`initialize`, `tools/list`, `tools/call` for `search_model_context_protocol` and `read_doc_page`, `resources/list` and `resources/read` for agent skills) and `Accept: text/markdown` content negotiation.

## What we verified

- **Build & static checks:** All 367 `.mdx` files compiled cleanly (374 HTML pages, 0 broken internal links, 0 broken images, 0 leaked Mintlify JSX tags, 0 escaped HTML tags).
- **Live Cloudflare Workers deployment:** Verified production deploy (`wrangler deploy`) and branch preview deploy (`wrangler preview` with `"previews": {}` in `wrangler.jsonc`), including wildcard `302` redirects, `.md` pages, `/llms.txt`, `/.well-known/agent-skills/index.json`, and `POST /mcp`.
- **PR preview comment finding:** Cloudflare Workers Builds' GitHub App posted the green Check Run and live preview URL, but did not reliably post a PR comment on the fork/non-default-base test PR (a known Cloudflare Workers Builds issue). For production, deploying previews via GitHub Actions (like `blog-preview.yml`) is more reliable for deterministic PR comments and cleanup.

## Remaining work to make this production-ready

1. Replace the `mcp-index.json` UI search modal with **Pagefind** for full-body search and highlighted snippets.
2. Self-host Inter, JetBrains Mono, FontAwesome 6, and Mermaid (currently loaded from CDN).
3. Fail CI loudly on any unknown uppercase JSX tag in `prepare-docs.mjs` and add a build-time broken-link check to replace `mint broken-links`.
4. Wire a GitHub Actions workflow to build and deploy previews/production automatically.
5. Decide whether Mintlify's hosted-only extras (in-page AI chat widget, `submit_feedback`, and virtual-shell `/mcp` tool) are needed.

## Running locally

```bash
bash docs-hugo/scripts/build.sh
node docs-hugo/scripts/serve.mjs   # http://localhost:8788
```
