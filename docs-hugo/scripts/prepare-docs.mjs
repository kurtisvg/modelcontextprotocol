#!/usr/bin/env node
/**
 * Prepares ../docs (Mintlify MDX + docs.json + static assets + skills) for Hugo:
 * 1. Converts all 367 .mdx files into Hugo Markdown + shortcodes under .generated/content/
 * 2. Builds navigation, version switcher, prev/next, and page metadata in .generated/data/
 * 3. Copies static assets (images, logo, favicon, .well-known/security.txt, style.css)
 * 4. Generates Mintlify-compatible static endpoints in .generated/static/:
 *    - Per-page .md files (matching /llms.txt links)
 *    - /llms.txt
 *    - /_redirects (all 125 rules from docs.json)
 *    - /.well-known/agent-skills/index.json + skill.md files (from ../plugins/)
 *    - /mcp-index.json (lightweight search index for functions/mcp.ts)
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HUGO_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(HUGO_ROOT, "..");
const DOCS_DIR = path.join(REPO_ROOT, "docs");
const GEN_DIR = path.join(HUGO_ROOT, ".generated");
const CONTENT_DIR = path.join(GEN_DIR, "content");
const DATA_DIR = path.join(GEN_DIR, "data");
const STATIC_DIR = path.join(GEN_DIR, "static");

const KNOWN_TAGS = new Set([
  "Note",
  "Warning",
  "Tip",
  "Info",
  "Card",
  "CardGroup",
  "CodeGroup",
  "Frame",
  "Badge",
  "Step",
  "Steps",
  "Tab",
  "Tabs",
  "Icon",
  "Accordion",
  "AccordionGroup",
  "Tooltip",
  "Tree",
  "Tree.Folder",
  "Tree.File",
]);

const SHORTCODE_NAME = {
  Note: "note",
  Warning: "warning",
  Tip: "tip",
  Info: "info",
  Card: "card",
  CardGroup: "cardgroup",
  CodeGroup: "codegroup",
  Frame: "frame",
  Badge: "badge",
  Step: "step",
  Steps: "steps",
  Tab: "tab",
  Tabs: "tabs",
  Icon: "icon",
  Accordion: "accordion",
  AccordionGroup: "accordiongroup",
  Tooltip: "tooltip",
  Tree: "tree",
  "Tree.Folder": "tree-folder",
  "Tree.File": "tree-file",
};

const VOID_TAGS = new Set(["Icon", "Tree.File"]);

// Shortcodes that use {{% ... %}} vs {{< ... >}} — we use {{< ... >}} everywhere
// and call .Inner | .Page.RenderString in shortcodes so nested Markdown & shortcodes render cleanly.

function resetDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Parse YAML frontmatter (simple key: value parser sufficient for docs/*.mdx).
 */
function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) {
    return { fmRaw: "", fm: {}, body: raw };
  }
  const fmRaw = match[1];
  const body = raw.slice(match[0].length);
  const fm = {};
  for (const line of fmRaw.split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    let val = kv[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    fm[kv[1]] = val;
  }
  return { fmRaw, fm, body };
}

/**
 * Parse JSX attributes string into Hugo shortcode key="value" params.
 */
function convertAttrs(attrStr) {
  const params = [];
  const re =
    /([A-Za-z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\}))?/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    const key = m[1];
    let val;
    if (m[2] !== undefined) val = m[2];
    else if (m[3] !== undefined) val = m[3];
    else if (m[4] !== undefined) val = m[4].trim();
    else val = "true";
    const escaped = val.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    params.push(`${key}="${escaped}"`);
  }
  return params.length ? " " + params.join(" ") : "";
}

/**
 * Convert Mintlify MDX body into Hugo Markdown + shortcodes while preserving
 * fenced code blocks and inline code spans untouched.
 */
function convertMdxToHugo(body, relPath) {
  // Expand the single local JSX helper constant used in docs/extensions/client-matrix.mdx
  let text = body;
  if (relPath === "extensions/client-matrix.mdx") {
    text = text.replace(
      /\{\/\*\s*prettier-ignore-start\s*\*\/\}[\s\S]*?\{\/\*\s*prettier-ignore-end\s*\*\/\}/g,
      "",
    );
    text = text.replace(
      /<CHECK\s*\/>/g,
      '<span class="flex justify-center"><span class="inline-flex text-green-500" aria-label="Supported">✓</span></span>',
    );
  }

  // Split by fenced code blocks (``` or ~~~) so code examples are never modified
  const lines = text.split("\n");
  const out = [];
  let inFence = false;
  let fenceMarker = "";
  let buffer = [];

  function flushNonCode() {
    if (!buffer.length) return;
    let chunk = buffer.join("\n");
    buffer = [];

    // Strip MDX comments {/* ... */}
    chunk = chunk.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

    // Convert JSX style={{ key: 'val', ... }} into standard HTML style="kebab-key: val; ..."
    chunk = chunk.replace(/style=\{\{([\s\S]*?)\}\}/g, (_, inner) => {
      const decls = [];
      for (const pair of inner.split(",")) {
        const idx = pair.indexOf(":");
        if (idx === -1) continue;
        const rawKey = pair.slice(0, idx).trim().replace(/^['"]|['"]$/g, "");
        const rawVal = pair.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
        if (!rawKey || !rawVal) continue;
        const kebab = rawKey.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
        decls.push(`${kebab}: ${rawVal}`);
      }
      return `style="${decls.join("; ")}"`;
    });

    // Convert JSX className="..." on HTML elements to standard class="..."
    chunk = chunk.replace(/\bclassName=/g, "class=");

    // Convert self-closing HTML void-like divs: <div id="foo" /> -> <div id="foo"></div>
    chunk = chunk.replace(
      /<(div|span|section|a)\b([^>]*?)\/>/g,
      "<$1$2></$1>",
    );

    // Protect inline code spans (`...`) while transforming JSX tags
    const inlineCodes = [];
    chunk = chunk.replace(/`[^`\n]+`/g, (match) => {
      inlineCodes.push(match);
      return `\u0000CODE${inlineCodes.length - 1}\u0000`;
    });

    // Convert JSX opening/self-closing/closing tags
    chunk = chunk.replace(
      /<(\/?)([A-Z][A-Za-z0-9.]*)(\s[\s\S]*?)?(\/?)>/g,
      (full, isClose, tagName, rawAttrs = "", isSelfClose) => {
        if (!KNOWN_TAGS.has(tagName)) {
          // Leave literal type-like placeholders such as <McpClient> escaped
          return full;
        }
        const sc = SHORTCODE_NAME[tagName];
        if (isClose) {
          return `{{< /${sc} >}}`;
        }
        const attrs = convertAttrs(rawAttrs);
        if (isSelfClose) {
          return VOID_TAGS.has(tagName)
            ? `{{< ${sc}${attrs} >}}`
            : `{{< ${sc}${attrs} />}}`;
        }
        return `{{< ${sc}${attrs} >}}`;
      },
    );

    // Restore inline code spans
    chunk = chunk.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => {
      return inlineCodes[Number(idx)];
    });

    out.push(chunk);
  }

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!inFence) {
      const m = trimmed.match(/^(`{3,}|~{3,})/);
      if (m) {
        flushNonCode();
        inFence = true;
        fenceMarker = m[1][0].repeat(m[1].length);
        // Normalize Mintlify code fence titles: ```ts title="foo.ts" or ```python foo.py
        const rest = trimmed.slice(m[1].length).trim();
        const fenceLine = normalizeFenceHeader(
          line.slice(0, line.indexOf(m[1])) + m[1],
          rest,
        );
        out.push(fenceLine);
      } else {
        buffer.push(line);
      }
    } else {
      out.push(line);
      if (trimmed.startsWith(fenceMarker) && trimmed.replace(/[`~]/g, "").trim() === "") {
        inFence = false;
        fenceMarker = "";
      }
    }
  }
  flushNonCode();

  return out.join("\n");
}

/**
 * Convert Mintlify fence info strings like `python server.py` or `ts title="foo"`
 * into Hugo codeblock attributes `{title="server.py"}`.
 */
function normalizeFenceHeader(prefix, info) {
  if (!info) return prefix;
  if (info.startsWith("mermaid")) return `${prefix}mermaid`;
  const parts = info.split(/\s+/);
  const lang = parts[0];
  let rest = info.slice(lang.length).trim();
  if (!rest) return `${prefix}${lang}`;

  // Strip Mintlify line-highlight syntax like `highlight={9}` or `{1,3-5}`
  let hlAttr = "";
  rest = rest
    .replace(/highlight=\{([^}]+)\}/g, (_, lines) => {
      hlAttr = ` hl_lines="${lines.trim()}"`;
      return "";
    })
    .replace(/\{[^}]*\}/g, "")
    .trim();

  const titleMatch = rest.match(/title="([^"]+)"/);
  const title = (titleMatch ? titleMatch[1] : rest.replace(/^["']|["']$/g, ""))
    .replace(/[{}"]/g, "")
    .trim();

  if (!title && !hlAttr) return `${prefix}${lang}`;
  const titleAttr = title ? `title="${title}"` : "";
  return `${prefix}${lang} {${[titleAttr, hlAttr.trim()].filter(Boolean).join(" ")}}`;
}

/**
 * Strip frontmatter and normalize MDX to clean Markdown for /<path>.md & /llms.txt.
 */
function toCleanMarkdown(fm, body) {
  const title = fm.title || "";
  const desc = fm.description || "";
  let md = "";
  if (title) md += `# ${title}\n\n`;
  if (desc) md += `> ${desc}\n\n`;
  md += body.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").trim() + "\n";
  return md;
}

/**
 * Flatten navigation items from docs.json to build page metadata, breadcrumbs,
 * tab membership, version membership, and prev/next pagination.
 */
function buildNavIndex(docsConfig, pageTitles) {
  const tabs = [];
  const pageMeta = {}; // pagePath -> { tab, version, group, prev, next }
  const llmsEntries = [];
  const seenLlms = new Set();

  function walkPages(items, ctx, flatList) {
    for (const item of items) {
      if (typeof item === "string") {
        flatList.push({ path: item, group: ctx.group });
      } else if (item && typeof item === "object" && Array.isArray(item.pages)) {
        walkPages(item.pages, { ...ctx, group: item.group || ctx.group }, flatList);
      }
    }
  }

  function normalizeGroupTree(items) {
    return items.map((item) => {
      if (typeof item === "string") {
        const info = pageTitles[item] || {};
        return {
          type: "page",
          path: item,
          url: pagePathToUrl(item),
          title: info.sidebarTitle || info.title || path.basename(item),
        };
      }
      return {
        type: "group",
        group: item.group,
        pages: normalizeGroupTree(item.pages || []),
      };
    });
  }

  for (const tabDef of docsConfig.navigation?.tabs || []) {
    const tabName = tabDef.tab;
    if (Array.isArray(tabDef.versions)) {
      const versions = [];
      let defaultUrl = "/";
      for (const verDef of tabDef.versions) {
        const flat = [];
        walkPages(verDef.pages || [], { group: "" }, flat);
        const firstUrl = flat.length ? pagePathToUrl(flat[0].path) : "/";
        if (verDef.default || defaultUrl === "/") {
          defaultUrl = firstUrl;
        }
        // Extract version slug from first page path (e.g. docs/2026-07-28/... -> 2026-07-28)
        const verSlugMatch = flat[0]?.path.match(/^(?:docs|specification)\/([^/]+)/);
        const verSlug = verSlugMatch ? verSlugMatch[1] : verDef.version;

        versions.push({
          label: verDef.version,
          slug: verSlug,
          isDefault: Boolean(verDef.default),
          firstUrl,
          tree: normalizeGroupTree(verDef.pages || []),
        });

        for (let i = 0; i < flat.length; i++) {
          const cur = flat[i];
          const prev = i > 0 ? flat[i - 1] : null;
          const next = i + 1 < flat.length ? flat[i + 1] : null;
          // Prefer default version when a page (like `examples`) appears in multiple versions
          if (!pageMeta[cur.path] || verDef.default) {
            pageMeta[cur.path] = {
              tab: tabName,
              version: verDef.version,
              versionSlug: verSlug,
              group: cur.group,
              prev: prev
                ? {
                    url: pagePathToUrl(prev.path),
                    title:
                      pageTitles[prev.path]?.sidebarTitle ||
                      pageTitles[prev.path]?.title ||
                      path.basename(prev.path),
                  }
                : null,
              next: next
                ? {
                    url: pagePathToUrl(next.path),
                    title:
                      pageTitles[next.path]?.sidebarTitle ||
                      pageTitles[next.path]?.title ||
                      path.basename(next.path),
                  }
                : null,
            };
          }
          if (!seenLlms.has(cur.path)) {
            seenLlms.add(cur.path);
            llmsEntries.push(cur.path);
          }
        }
      }
      tabs.push({
        tab: tabName,
        url: defaultUrl,
        hasVersions: true,
        versions,
      });
    } else {
      const flat = [];
      walkPages(tabDef.pages || [], { group: "" }, flat);
      const firstUrl = flat.length ? pagePathToUrl(flat[0].path) : "/";
      for (let i = 0; i < flat.length; i++) {
        const cur = flat[i];
        const prev = i > 0 ? flat[i - 1] : null;
        const next = i + 1 < flat.length ? flat[i + 1] : null;
        if (!pageMeta[cur.path]) {
          pageMeta[cur.path] = {
            tab: tabName,
            version: "",
            versionSlug: "",
            group: cur.group,
            prev: prev
              ? {
                  url: pagePathToUrl(prev.path),
                  title:
                    pageTitles[prev.path]?.sidebarTitle ||
                    pageTitles[prev.path]?.title ||
                    path.basename(prev.path),
                }
              : null,
            next: next
              ? {
                  url: pagePathToUrl(next.path),
                  title:
                    pageTitles[next.path]?.sidebarTitle ||
                    pageTitles[next.path]?.title ||
                    path.basename(next.path),
                }
              : null,
          };
        }
        if (!seenLlms.has(cur.path)) {
          seenLlms.add(cur.path);
          llmsEntries.push(cur.path);
        }
      }
      tabs.push({
        tab: tabName,
        url: firstUrl,
        hasVersions: false,
        tree: normalizeGroupTree(tabDef.pages || []),
      });
    }
  }

  return { tabs, pageMeta, llmsEntries };
}

function pagePathToUrl(p) {
  const clean = p.replace(/\/index$/, "");
  return clean === "index" ? "/" : `/${clean}/`;
}

/**
 * Generate /.well-known/agent-skills/index.json and skill.md files from
 * docs/.mintlify/skills/ (following symlinks to plugins/<plugin>/skills/<name>).
 */
function generateAgentSkills() {
  const skillsRoot = path.join(DOCS_DIR, ".mintlify", "skills");
  const outRoot = path.join(STATIC_DIR, ".well-known", "agent-skills");
  fs.mkdirSync(outRoot, { recursive: true });
  const skills = [];

  if (fs.existsSync(skillsRoot)) {
    for (const name of fs.readdirSync(skillsRoot).sort()) {
      const skillDir = fs.realpathSync(path.join(skillsRoot, name));
      const skillMdPath = path.join(skillDir, "SKILL.md");
      if (!fs.existsSync(skillMdPath)) continue;

      const raw = fs.readFileSync(skillMdPath, "utf8");
      const { fm } = parseFrontmatter(raw);
      const digest =
        "sha256:" + crypto.createHash("sha256").update(raw, "utf8").digest("hex");

      const targetDir = path.join(outRoot, name);
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, "skill.md"), raw, "utf8");

      skills.push({
        name: fm.name || name,
        type: "skill-md",
        description: fm.description || "",
        url: `/.well-known/agent-skills/${name}/skill.md`,
        digest,
      });
    }
  }

  const indexPayload = {
    $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
    skills,
  };
  fs.writeFileSync(
    path.join(outRoot, "index.json"),
    JSON.stringify(indexPayload),
    "utf8",
  );
  return skills;
}

/**
 * Generate Cloudflare Pages _redirects from docs/docs.json.
 */
function generateRedirects(docsConfig) {
  const lines = [
    "# Auto-generated from docs/docs.json for Cloudflare Pages",
    "/ /docs/2026-07-28/getting-started/intro 302",
  ];
  for (const r of docsConfig.redirects || []) {
    const status = r.permanent === false ? 302 : 301;
    // Convert Mintlify :slug* syntax to Cloudflare Pages * / :splat syntax
    const src = r.source.replace(/:([A-Za-z0-9_]+)\*/g, "*");
    const dst = r.destination.replace(/:([A-Za-z0-9_]+)\*/g, ":splat");
    lines.push(`${src} ${dst} ${status}`);
  }
  fs.writeFileSync(path.join(STATIC_DIR, "_redirects"), lines.join("\n") + "\n", "utf8");
}

function main() {
  const start = Date.now();
  resetDir(CONTENT_DIR);
  resetDir(DATA_DIR);
  resetDir(STATIC_DIR);

  const docsConfig = JSON.parse(
    fs.readFileSync(path.join(DOCS_DIR, "docs.json"), "utf8"),
  );

  // Discover all .mdx files
  const mdxFiles = fs.globSync("**/*.mdx", { cwd: DOCS_DIR }).sort();
  const pageTitles = {};
  const parsedPages = [];

  for (const rel of mdxFiles) {
    const raw = fs.readFileSync(path.join(DOCS_DIR, rel), "utf8");
    const { fm, body } = parseFrontmatter(raw);
    const pagePath = rel.replace(/\.mdx$/, "");
    pageTitles[pagePath] = {
      title: fm.title || path.basename(pagePath),
      sidebarTitle: fm.sidebarTitle || "",
      description: fm.description || "",
      mode: fm.mode || "",
    };
    parsedPages.push({ rel, pagePath, fm, body });
  }

  const nav = buildNavIndex(docsConfig, pageTitles);

  // Determine latest versions from docs.json defaults for version warning banner
  const latestVersions = {};
  for (const tab of nav.tabs) {
    if (!tab.hasVersions) continue;
    const def = tab.versions.find((v) => v.isDefault) || tab.versions[0];
    if (tab.tab === "Documentation") latestVersions.docs = def?.slug || "";
    if (tab.tab === "Specification") latestVersions.specification = def?.slug || "";
  }

  // Write Hugo content files + raw .md static files + MCP search index entries
  const mcpIndex = [];
  for (const { rel, pagePath, fm, body } of parsedPages) {
    const meta = nav.pageMeta[pagePath] || {
      tab: "",
      version: "",
      versionSlug: "",
      group: "",
      prev: null,
      next: null,
    };
    const url = pagePathToUrl(pagePath);
    const mdUrl = `/${pagePath}.md`;
    const hugoBody = convertMdxToHugo(body, rel);

    // Every page is written as a non-index file (or _index.md for index.mdx)
    // with explicit `url` so sibling pages in directories are never hidden by leaf bundles.
    const isDirIndex = pagePath === "index" || pagePath.endsWith("/index");
    const outRel = isDirIndex
      ? pagePath.replace(/(^|\/)index$/, "$1_index.md")
      : `${pagePath}.md`;
    const outPath = path.join(CONTENT_DIR, outRel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });

    const frontmatter = {
      title: fm.title || path.basename(pagePath),
      description: fm.description || "",
      url,
      layout: "single",
      params: {
        pagePath,
        mdUrl,
        tab: meta.tab,
        version: meta.version,
        versionSlug: meta.versionSlug,
        group: meta.group,
        mode: fm.mode || "",
        prev: meta.prev,
        next: meta.next,
      },
    };

    const fileContent = `${JSON.stringify(frontmatter, null, 2)}\n\n${hugoBody}`;
    fs.writeFileSync(outPath, fileContent, "utf8");

    // Emit raw .md file at /<pagePath>.md
    const cleanMd = toCleanMarkdown(fm, body);
    const mdOutPath = path.join(STATIC_DIR, `${pagePath}.md`);
    fs.mkdirSync(path.dirname(mdOutPath), { recursive: true });
    fs.writeFileSync(mdOutPath, cleanMd, "utf8");

    // Add to lightweight MCP search index (strip heavy code fences for compact index)
    const plainExcerpt = body
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 600);
    mcpIndex.push({
      path: pagePath,
      url,
      mdUrl,
      title: fm.title || path.basename(pagePath),
      description: fm.description || "",
      tab: meta.tab,
      version: meta.versionSlug,
      excerpt: plainExcerpt,
    });
  }

  // Generate /llms.txt matching live modelcontextprotocol.io/llms.txt format
  const llmsLines = [`# ${docsConfig.name || "Model Context Protocol"}`, ""];
  for (const p of nav.llmsEntries) {
    const info = pageTitles[p];
    if (!info) continue;
    const suffix = info.description ? `: ${info.description}` : "";
    llmsLines.push(`- [${info.title}](https://modelcontextprotocol.io/${p}.md)${suffix}`);
  }
  fs.writeFileSync(path.join(STATIC_DIR, "llms.txt"), llmsLines.join("\n") + "\n", "utf8");

  // Generate /.well-known/agent-skills/
  const skills = generateAgentSkills();

  // Generate /_redirects
  generateRedirects(docsConfig);

  // Write MCP search index JSON for functions/mcp.ts
  fs.writeFileSync(
    path.join(STATIC_DIR, "mcp-index.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), pages: mcpIndex, skills }),
    "utf8",
  );

  // Copy static assets from ../docs/
  copyDirRecursive(path.join(DOCS_DIR, "images"), path.join(STATIC_DIR, "images"));
  copyDirRecursive(path.join(DOCS_DIR, "logo"), path.join(STATIC_DIR, "logo"));
  copyDirRecursive(path.join(DOCS_DIR, ".well-known"), path.join(STATIC_DIR, ".well-known"));
  for (const f of ["favicon.svg", "mcp.png", "style.css"]) {
    const src = path.join(DOCS_DIR, f);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(STATIC_DIR, f));
    }
  }

  // Write Hugo data files
  fs.writeFileSync(
    path.join(DATA_DIR, "site.json"),
    JSON.stringify(
      {
        name: docsConfig.name,
        banner: docsConfig.banner,
        navbar: docsConfig.navbar,
        logo: docsConfig.logo,
        favicon: docsConfig.favicon,
        footer: docsConfig.footer,
        seo: docsConfig.seo,
        contextual: docsConfig.contextual,
        latestVersions,
        tabs: nav.tabs,
      },
      null,
      2,
    ),
    "utf8",
  );

  const elapsed = Date.now() - start;
  console.log(
    `Prepared ${parsedPages.length} MDX pages, ${nav.llmsEntries.length} llms.txt entries, ${skills.length} skills, and ${(docsConfig.redirects || []).length} redirects in ${elapsed}ms.`,
  );
}

main();
