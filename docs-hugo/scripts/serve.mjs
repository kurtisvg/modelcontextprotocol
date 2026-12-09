#!/usr/bin/env node
/**
 * Local preview server for docs-hugo/public/ that also mirrors Cloudflare Pages:
 * - Executes all rules in public/_redirects (301/302 + * /:splat wildcards)
 * - Serves /mcp (Streamable HTTP JSON-RPC using public/mcp-index.json + .md files)
 * - Supports Accept: text/markdown content negotiation
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUB_DIR = path.resolve(__dirname, "..", "public");
const PORT = Number(process.env.PORT || 8788);
const HOST = process.env.HOST || "0.0.0.0";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function loadRedirects() {
  const file = path.join(PUB_DIR, "_redirects");
  if (!fs.existsSync(file)) return [];
  const rules = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const [src, dst, codeStr] = t.split(/\s+/);
    const status = Number(codeStr || 301);
    if (src.endsWith("*")) {
      rules.push({ type: "splat", prefix: src.slice(0, -1), dst, status });
    } else {
      rules.push({ type: "exact", src: src.replace(/\/$/, "") || "/", dst, status });
    }
  }
  return rules;
}

const redirects = loadRedirects();
const mcpIndex = JSON.parse(fs.readFileSync(path.join(PUB_DIR, "mcp-index.json"), "utf8"));

function matchRedirect(pathname) {
  const norm = pathname.replace(/\/$/, "") || "/";
  for (const r of redirects) {
    if (r.type === "exact" && r.src === norm) {
      return { location: r.dst, status: r.status };
    }
    if (r.type === "splat" && pathname.startsWith(r.prefix)) {
      const splat = pathname.slice(r.prefix.length);
      return { location: r.dst.replace(":splat", splat), status: r.status };
    }
  }
  return null;
}

function handleMcp(req, res) {
  let raw = "";
  req.on("data", (chunk) => { raw += chunk; });
  req.on("end", () => {
    const send = (payload) => {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(JSON.stringify(payload));
    };
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
    const { id = null, method, params = {} } = body;
    if (method === "initialize") {
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: { name: "Model Context Protocol", version: "1.0.0" },
        },
      });
    }
    if (method === "tools/list") {
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          tools: [
            { name: "search_model_context_protocol", title: "Search documentation" },
            { name: "read_doc_page", title: "Read documentation page" },
          ],
        },
      });
    }
    if (method === "resources/list") {
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          resources: mcpIndex.skills.map((s) => ({
            uri: `mcp-docs://skills/${s.name}`,
            name: s.name,
            description: s.description,
            mimeType: "text/markdown",
          })),
        },
      });
    }
    if (method === "tools/call") {
      const args = params.arguments || {};
      if (params.name === "search_model_context_protocol") {
        const terms = String(args.query || "").toLowerCase().split(/\s+/).filter(Boolean);
        const hits = mcpIndex.pages
          .filter((p) => !args.version || p.version === args.version)
          .filter((p) => {
            const hay = `${p.title} ${p.description} ${p.excerpt}`.toLowerCase();
            return terms.every((t) => hay.includes(t));
          })
          .slice(0, 10);
        return send({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{
              type: "text",
              text: hits.map((p) => `## ${p.title}\nPath: ${p.path}\n${p.description}`).join("\n\n") || "No results.",
            }],
          },
        });
      }
      if (params.name === "read_doc_page") {
        const clean = String(args.path || "").replace(/^\/+/, "").replace(/\.(mdx?|html)$/, "");
        const mdFile = path.join(PUB_DIR, `${clean}.md`);
        if (!fs.existsSync(mdFile)) {
          return send({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: "Not found" }] } });
        }
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: fs.readFileSync(mdFile, "utf8") }] } });
      }
    }
    return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === "/mcp" && req.method === "POST") {
    return handleMcp(req, res);
  }

  // Content negotiation: Accept: text/markdown
  if ((req.headers.accept || "").includes("text/markdown") && !pathname.endsWith(".md")) {
    const clean = pathname.replace(/\/$/, "");
    const mdCandidate = path.join(PUB_DIR, `${clean}.md`);
    if (fs.existsSync(mdCandidate) && fs.statSync(mdCandidate).isFile()) {
      res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8" });
      return fs.createReadStream(mdCandidate).pipe(res);
    }
  }

  // Check redirects first (matching Cloudflare Pages behavior for root & aliases)
  const redir = matchRedirect(pathname);
  if (redir) {
    // Use relative redirect for root "/" so subpath reverse proxies preserve their prefix
    let loc =
      pathname === "/" && redir.location.startsWith("/")
        ? redir.location.slice(1)
        : redir.location;
    if (!loc.endsWith("/") && !path.extname(loc)) loc += "/";
    res.writeHead(redir.status, { Location: loc });
    return res.end();
  }

  const safeRel = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
  let filePath = path.join(PUB_DIR, safeRel);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    if (!pathname.endsWith("/")) {
      res.writeHead(301, { Location: `${path.basename(pathname)}/` });
      return res.end();
    }
    filePath = path.join(filePath, "index.html");
  }
  if (!fs.existsSync(filePath) && fs.existsSync(filePath + ".html")) {
    filePath += ".html";
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("404 Not Found");
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`MCP Hugo docs preview listening on http://localhost:${PORT}`);
});
