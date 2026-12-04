import { createFileRoute } from "@tanstack/react-router";
import bs58 from "bs58";

// Server-side registry of Solana / pump.fun coins listed on Bankpad Explore.
// Records are JSON files in the public `launches` Supabase Storage bucket under
// records/<mint>.json, written here with the server (service role) key, so no client
// insert or RLS policy is involved. Every record is verified against the chain first.
//   POST /api/launches { mint }  verify on chain, then record (idempotent)
//   GET  /api/launches           newest first, with live market cap from Dexscreener

const FEATURED: Record<string, true> = {
  // Bankpad's first coin (launched on notrandom.fun), listed by hand.
  BaNkFdmc8ACJoQ7UsnsUSxGMAwQKYU7G94TSgei52PAd: true,
};
const PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";

const json = (status: number, body: unknown, cache = "no-store") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": cache } });

const sb = () => {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) throw new Error("server storage not configured");
  return { url, auth: { Authorization: "Bearer " + key, apikey: key } };
};

async function rpc(method: string, params: unknown[]) {
  const up = process.env["SOLANA_RPC"] || "https://solana-rpc.publicnode.com";
  const r = await fetch(up, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = (await r.json()) as { result?: any; error?: { message?: string } };
  if (j.error) throw new Error(j.error.message || "rpc error");
  return j.result;
}

const clip = (v: unknown, n: number) => String(v ?? "").slice(0, n);
const httpUrl = (v: unknown, n = 200) => {
  const s = clip(v, n);
  return /^https?:\/\//i.test(s) ? s : "";
};

async function buildRecord(mint: string) {
  // 1. on-chain metadata (Token-2022 metadata pointer: name, symbol, uri)
  const acc = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }]);
  const info = acc?.value?.data?.parsed?.info;
  if (!info) return { pending: true as const };
  const ext = (info.extensions || []).find((e: any) => e.extension === "tokenMetadata");
  const meta = ext?.state;
  if (!meta?.uri) throw new Error("not a pump.fun style token (no on-chain metadata)");

  // 2. off-chain metadata json (image, description, socials)
  let md: any = {};
  try {
    const r = await fetch(String(meta.uri), { headers: { accept: "application/json" } });
    if (r.ok) md = JSON.parse((await r.text()).slice(0, 20000));
  } catch {}

  // 3. attribution: hand listed, or metadata hosted by Bankpad
  const { url } = sb();
  const ours = String(meta.uri).startsWith(`${url}/storage/v1/object/public/launches/`) || md?.createdOn === "https://bankpad.fun";
  if (!FEATURED[mint] && !ours) throw new Error("this coin was not launched through Bankpad");

  // 4. creation tx: creator wallet, signature and time (best effort)
  let creator = "", signature = "", createdAt = "";
  try {
    let before: string | undefined;
    let oldest: any = null;
    let reached = false;
    for (let i = 0; i < 3; i++) {
      const sigs: any[] = await rpc("getSignaturesForAddress", [mint, { limit: 1000, ...(before ? { before } : {}) }]);
      if (!sigs.length) break;
      oldest = sigs[sigs.length - 1];
      if (sigs.length < 1000) { reached = true; break; }
      before = oldest.signature;
    }
    if (oldest && reached) {
      signature = oldest.signature;
      if (oldest.blockTime) createdAt = new Date(oldest.blockTime * 1000).toISOString();
      const tx = await rpc("getTransaction", [signature, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]);
      const keys: string[] = tx?.transaction?.message?.accountKeys || [];
      if (keys.includes(mint) && keys.includes(PUMP_PROGRAM)) creator = keys[0] || "";
    }
  } catch {}

  if (!createdAt) {
    try {
      const d = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${mint}`).then((r) => r.json());
      const t = Number(d?.[0]?.pairCreatedAt);
      if (t) createdAt = new Date(t).toISOString();
    } catch {}
  }

  return {
    pending: false as const,
    record: {
      mint,
      name: clip(meta.name || md.name, 40),
      ticker: clip(meta.symbol || md.symbol, 12),
      image: httpUrl(md.image, 400),
      description: clip(md.description, 400),
      twitter: httpUrl(md.twitter),
      telegram: httpUrl(md.telegram),
      website: httpUrl(md.website),
      creator,
      signature,
      createdAt: createdAt || new Date().toISOString(),
      featured: !!FEATURED[mint],
      source: ours ? "bankpad" : "listed",
    },
  };
}

async function listRecords() {
  const { url, auth } = sb();
  const l = await fetch(`${url}/storage/v1/object/list/launches`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ prefix: "records", limit: 200, offset: 0, sortBy: { column: "created_at", order: "desc" } }),
  });
  if (!l.ok) throw new Error(`list failed (${l.status})`);
  const files = ((await l.json()) as { name: string }[]).filter((f) => f.name.endsWith(".json"));
  const recs = await Promise.all(
    files.map((f) =>
      fetch(`${url}/storage/v1/object/public/launches/records/${f.name}`, { cache: "no-store" } as RequestInit)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ),
  );
  return (recs.filter(Boolean) as any[]).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function enrich(recs: any[]) {
  const out = recs.map((r) => ({ ...r, marketCap: null as number | null, priceUsd: null as number | null, pair: "", mcapSource: "" }));
  try {
    for (let i = 0; i < out.length; i += 30) {
      const chunk = out.slice(i, i + 30);
      const r = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${chunk.map((c) => c.mint).join(",")}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (!r.ok) { (out as any).dexError = "dexscreener " + r.status; continue; }
      const pairs = (await r.json()) as any[];
      for (const c of chunk) {
        const best = pairs
          .filter((p) => p?.baseToken?.address === c.mint)
          .sort((a, b) => (b?.liquidity?.usd || 0) - (a?.liquidity?.usd || 0) || (b?.volume?.h24 || 0) - (a?.volume?.h24 || 0))[0];
        if (best) {
          c.marketCap = Number(best.marketCap ?? best.fdv ?? 0) || null;
          if (c.marketCap) c.mcapSource = "Dexscreener";
          c.priceUsd = Number(best.priceUsd) || null;
          c.pair = String(best.pairAddress || "");
          // no verified chain time on this record: use the pool creation time instead
          if (!c.signature && Number(best.pairCreatedAt)) c.createdAt = new Date(Number(best.pairCreatedAt)).toISOString();
        }
      }
    }
  } catch (e) {
    (out as any).dexError = String((e as Error)?.message || e);
  }
  // pump.fun's own number wins while it answers (it is exact on the bonding curve)
  await Promise.all(
    out.map(async (c) => {
      try {
        const r = await fetch(`https://frontend-api-v3.pump.fun/coins/${c.mint}`, { signal: AbortSignal.timeout(2500), headers: { accept: "application/json" } });
        if (!r.ok) { (out as any).pumpError = "pump.fun " + r.status; return; }
        const j = (await r.json()) as { usd_market_cap?: number };
        if (Number(j?.usd_market_cap) > 0) {
          c.marketCap = Number(j.usd_market_cap);
          c.mcapSource = "pump.fun";
        }
      } catch {}
    }),
  );
  return out;
}

export const Route = createFileRoute("/api/launches")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const launches = await enrich(await listRecords());
          return json(200, { launches, dexError: (launches as any).dexError, pumpError: (launches as any).pumpError }, "public, max-age=10");
        } catch (e) {
          return json(500, { error: String((e as Error)?.message || e).slice(0, 200), launches: [] });
        }
      },
      POST: async ({ request }) => {
        let mint = "";
        try {
          mint = String(((await request.json()) as { mint?: string }).mint || "").trim();
        } catch {
          return json(400, { error: "bad json" });
        }
        if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) || bs58.decode(mint).length !== 32) return json(400, { error: "bad mint" });
        try {
          const built = await buildRecord(mint);
          if (built.pending) return json(202, { pending: true });
          const { url, auth } = sb();
          const r = await fetch(`${url}/storage/v1/object/launches/records/${mint}.json`, {
            method: "POST",
            headers: { ...auth, "content-type": "application/json", "x-upsert": "true", "cache-control": "60" },
            body: JSON.stringify(built.record),
          });
          if (!r.ok) throw new Error(`record write failed (${r.status})`);
          return json(200, { ok: true, record: built.record });
        } catch (e) {
          return json(400, { error: String((e as Error)?.message || e).slice(0, 200) });
        }
      },
    },
  },
});
