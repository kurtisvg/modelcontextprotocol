import { onRequestOptions, onRequestPost } from "./functions/mcp";

interface Env {
  ASSETS: { fetch(req: Request | string): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/mcp") {
      if (request.method === "OPTIONS") return onRequestOptions();
      if (request.method === "POST") return onRequestPost({ request, env });
    }

    if (
      request.method === "GET" &&
      (request.headers.get("accept") || "").includes("text/markdown") &&
      !url.pathname.endsWith(".md")
    ) {
      const clean = url.pathname.replace(/\/$/, "");
      if (clean) {
        const mdRes = await env.ASSETS.fetch(new Request(`${url.origin}${clean}.md`));
        if (mdRes.ok) {
          return new Response(mdRes.body, {
            status: 200,
            headers: { "Content-Type": "text/markdown; charset=utf-8" },
          });
        }
      }
    }

    return env.ASSETS.fetch(request);
  },
};
