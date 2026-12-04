import { createFileRoute } from "@tanstack/react-router";

// POST /api/sol-rpc: same origin Solana JSON-RPC relay (ported from Wexo). Public RPCs
// 403 browser origin sendTransaction, so the send leaves from the server instead. Only
// the methods a launch needs are allowed. Upstream from SOLANA_RPC (server only).
const ALLOWED = new Set([
  "sendTransaction",
  "simulateTransaction",
  "getLatestBlockhash",
  "getSignatureStatuses",
  "getBalance",
  "getAccountInfo",
  "getHealth",
  "getSlot",
  "getVersion",
]);

export const Route = createFileRoute("/api/sol-rpc")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const text = await request.text();
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          return Response.json({ error: "bad json" }, { status: 400 });
        }
        const calls = (Array.isArray(body) ? body : [body]) as { method?: unknown; id?: unknown }[];
        if (calls.length === 0 || calls.length > 20) return Response.json({ error: "bad batch" }, { status: 400 });
        for (const c of calls) {
          if (!c || typeof c.method !== "string" || !ALLOWED.has(c.method)) {
            return Response.json(
              { jsonrpc: "2.0", error: { code: -32601, message: "method not allowed" }, id: c?.id ?? null },
              { status: 403 },
            );
          }
        }
        const upstream = process.env["SOLANA_RPC"] || "https://solana-rpc.publicnode.com";
        try {
          const r = await fetch(upstream, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: text,
          });
          return new Response(await r.text(), {
            status: r.status,
            headers: { "content-type": "application/json", "cache-control": "no-store" },
          });
        } catch {
          return Response.json(
            { jsonrpc: "2.0", error: { code: 502, message: "rpc upstream unreachable" }, id: null },
            { status: 502 },
          );
        }
      },
    },
  },
});
