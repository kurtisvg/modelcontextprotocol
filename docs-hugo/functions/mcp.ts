/**
 * Cloudflare Pages Function serving the stateless Streamable HTTP MCP endpoint at /mcp.
 * Implements the same public contract as Mintlify's hosted MCP server:
 * - Tools: search_model_context_protocol, read_doc_page
 * - Resources: skill markdown documents from /.well-known/agent-skills/
 */

interface McpPage {
  path: string;
  url: string;
  mdUrl: string;
  title: string;
  description: string;
  tab: string;
  version: string;
  excerpt: string;
}

interface McpSkill {
  name: string;
  description: string;
  url: string;
  digest: string;
}

interface McpIndex {
  pages: McpPage[];
  skills: McpSkill[];
}

interface Env {
  ASSETS: { fetch(req: Request | string): Promise<Response> };
}

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const PROTOCOL_VERSION = "2025-03-26";

function jsonRpcResult(id: JsonRpcRequest["id"], result: unknown): Response {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id: id ?? null, result }),
    {
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}

function jsonRpcError(
  id: JsonRpcRequest["id"],
  code: number,
  message: string,
): Response {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}

async function loadIndex(env: Env, origin: string): Promise<McpIndex> {
  const res = await env.ASSETS.fetch(new Request(`${origin}/mcp-index.json`));
  if (!res.ok) throw new Error("Failed to load mcp-index.json");
  return res.json() as Promise<McpIndex>;
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id",
    },
  });
}

export async function onRequestPost(context: {
  request: Request;
  env: Env;
}): Promise<Response> {
  const { request, env } = context;
  const origin = new URL(request.url).origin;

  let body: JsonRpcRequest;
  try {
    body = (await request.json()) as JsonRpcRequest;
  } catch {
    return jsonRpcError(null, -32700, "Parse error");
  }

  const { id, method, params = {} } = body;

  if (method === "initialize") {
    return jsonRpcResult(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {
        tools: { listChanged: false },
        resources: { listChanged: false },
      },
      serverInfo: {
        name: "Model Context Protocol",
        version: "1.0.0",
      },
      instructions:
        "This Model Context Protocol server provides search and retrieval tools for the Model Context Protocol documentation and specification.",
    });
  }

  if (method === "notifications/initialized") {
    return new Response(null, { status: 202 });
  }

  if (method === "tools/list") {
    return jsonRpcResult(id, {
      tools: [
        {
          name: "search_model_context_protocol",
          title: "Search documentation",
          description:
            "Search across Model Context Protocol documentation, specification versions, extensions, SEPs, and registry guides.",
          inputSchema: {
            type: "object",
            properties: {
              query: { type: "string", description: "Search query" },
              version: {
                type: "string",
                description: "Optional version filter (e.g. 2026-07-28 or draft)",
              },
            },
            required: ["query"],
            additionalProperties: false,
          },
          annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
          },
        },
        {
          name: "read_doc_page",
          title: "Read documentation page",
          description:
            "Fetch the full Markdown content of a documentation page by path (e.g. docs/2026-07-28/getting-started/intro).",
          inputSchema: {
            type: "object",
            properties: {
              path: {
                type: "string",
                description: "Page path without leading slash or .md extension",
              },
            },
            required: ["path"],
            additionalProperties: false,
          },
          annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
          },
        },
      ],
    });
  }

  if (method === "tools/call") {
    const toolName = String(params.name || "");
    const args = (params.arguments || {}) as Record<string, string>;
    const index = await loadIndex(env, origin);

    if (toolName === "search_model_context_protocol") {
      const query = (args.query || "").trim().toLowerCase();
      const versionFilter = (args.version || "").trim().toLowerCase();
      const terms = query.split(/\s+/).filter(Boolean);

      const results = index.pages
        .filter((p) => !versionFilter || p.version.toLowerCase() === versionFilter)
        .map((p) => {
          const hay = `${p.title} ${p.description} ${p.excerpt}`.toLowerCase();
          let score = 0;
          for (const t of terms) {
            if (p.title.toLowerCase().includes(t)) score += 5;
            else if (hay.includes(t)) score += 1;
            else return null;
          }
          return { page: p, score };
        })
        .filter((x): x is { page: McpPage; score: number } => x !== null)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);

      const text = results.length
        ? results
            .map(
              ({ page }) =>
                `## ${page.title}\nURL: ${origin}${page.url}\nPath: ${page.path}\n${page.description || page.excerpt.slice(0, 200)}`,
            )
            .join("\n\n")
        : "No matching documentation pages found.";

      return jsonRpcResult(id, { content: [{ type: "text", text }] });
    }

    if (toolName === "read_doc_page") {
      const cleanPath = (args.path || "")
        .replace(/^\/+/, "")
        .replace(/\.(mdx?|html)$/, "");
      const res = await env.ASSETS.fetch(
        new Request(`${origin}/${cleanPath}.md`),
      );
      if (!res.ok) {
        return jsonRpcResult(id, {
          isError: true,
          content: [{ type: "text", text: `Page not found: ${cleanPath}` }],
        });
      }
      const md = await res.text();
      return jsonRpcResult(id, { content: [{ type: "text", text: md }] });
    }

    return jsonRpcError(id, -32601, `Unknown tool: ${toolName}`);
  }

  if (method === "resources/list") {
    const index = await loadIndex(env, origin);
    return jsonRpcResult(id, {
      resources: index.skills.map((s) => ({
        uri: `mcp-docs://skills/${s.name}`,
        name: s.name,
        description: s.description,
        mimeType: "text/markdown",
      })),
    });
  }

  if (method === "resources/read") {
    const uri = String(params.uri || "");
    const name = uri.replace(/^mcp-docs:\/\/skills\//, "");
    const res = await env.ASSETS.fetch(
      new Request(`${origin}/.well-known/agent-skills/${name}/skill.md`),
    );
    if (!res.ok) {
      return jsonRpcError(id, -32002, `Resource not found: ${uri}`);
    }
    const text = await res.text();
    return jsonRpcResult(id, {
      contents: [{ uri, mimeType: "text/markdown", text }],
    });
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`);
}
