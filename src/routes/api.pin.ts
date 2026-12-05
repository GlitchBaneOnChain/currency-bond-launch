import { createFileRoute } from "@tanstack/react-router";

// POST /api/pin { image: dataUrl, meta } -> { uri, image }
// Pins the coin image + metadata JSON to IPFS for the pump.fun create (ported from
// Wexo's _pin.js). Uses Pinata when PINATA_JWT is set (secret, server only);
// otherwise hosts the files in a public Supabase Storage bucket.
const clip = (v: unknown, n: number) => String(v ?? "").slice(0, n);
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

async function pinataFile(jwt: string, blob: Blob, filename: string) {
  const fd = new FormData();
  fd.append("network", "public");
  fd.append("file", blob, filename);
  const r = (await fetch("https://uploads.pinata.cloud/v3/files", {
    method: "POST",
    headers: { Authorization: "Bearer " + jwt },
    body: fd,
  }).then((x) => x.json())) as { data?: { cid?: string } };
  const cid = r?.data?.cid;
  if (!cid) throw new Error("IPFS upload failed");
  return "https://ipfs.io/ipfs/" + cid;
}

export const Route = createFileRoute("/api/pin")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let b: { image?: string; meta?: Record<string, unknown>; mint?: string; creator?: string };
        try {
          b = await request.json();
        } catch {
          return json(400, { error: "bad json" });
        }
        const m = /^data:([^;]+);base64,(.+)$/s.exec(b.image || "");
        if (!m) return json(200, { error: "image data URL required" });
        const type = String(m[1]).toLowerCase();
        if (!/^image\/(png|jpeg|gif|webp)$/.test(type)) return json(200, { error: "png, jpg, gif or webp only" });
        const bin = Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0));
        if (bin.length > 4 * 1024 * 1024) return json(200, { error: "image over 4MB" });
        const md = b.meta || {};
        const meta = {
          name: clip(md["name"], 32),
          symbol: clip(md["symbol"], 10),
          description: clip(md["description"], 400),
          twitter: clip(md["twitter"], 120),
          telegram: clip(md["telegram"], 120),
          website: clip(md["website"], 200),
        };
        const img = new Blob([bin], { type });
        try {
          const jwt = process.env["PINATA_JWT"];
          if (jwt) {
            const image = await pinataFile(jwt, img, "image");
            const metadata = { ...meta, image, showName: true, createdOn: "https://bankpad.fun" };
            const uri = await pinataFile(
              jwt,
              new Blob([JSON.stringify(metadata)], { type: "application/json" }),
              "metadata.json",
            );
            return json(200, { uri, image });
          }
          // Fallback: host the image + metadata JSON in a public Supabase Storage
          // bucket (service key stays server side). Any https URI works for pump.fun.
          const sbUrl = process.env["SUPABASE_URL"];
          const sbKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
          if (!sbUrl || !sbKey) return json(200, { error: "metadata upload is not switched on yet" });
          const auth = { Authorization: "Bearer " + sbKey, apikey: sbKey };
          await fetch(`${sbUrl}/storage/v1/bucket`, {
            method: "POST",
            headers: { ...auth, "content-type": "application/json" },
            body: JSON.stringify({ id: "launches", name: "launches", public: true, file_size_limit: 5242880 }),
          }).catch(() => null);
          const id = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
          const ext = type.split("/")[1] === "jpeg" ? "jpg" : type.split("/")[1] || "png";
          const put = async (path: string, body: BodyInit, ct: string) => {
            const r = await fetch(`${sbUrl}/storage/v1/object/launches/${path}`, {
              method: "POST",
              headers: { ...auth, "content-type": ct, "x-upsert": "false", "cache-control": "31536000" },
              body,
            });
            if (!r.ok) throw new Error(`storage upload failed (${r.status})`);
            return `${sbUrl}/storage/v1/object/public/launches/${path}`;
          };
          const image = await put(`${id}.${ext}`, img, type);
          const metadata = { ...meta, image, showName: true, createdOn: "https://bankpad.fun" };
          const uri = await put(`${id}.json`, JSON.stringify(metadata), "application/json");
          // File the launch as pending so Explore can confirm it on chain later, even if
          // the creator closes the tab right after signing.
          const mint = String(b.mint || "");
          if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
            await put(
              `pending/${mint}.json`,
              JSON.stringify({ mint, uri, creator: clip(b.creator, 50), filedAt: new Date().toISOString() }),
              "application/json",
            ).catch(() => null);
          }
          return json(200, { uri, image });
        } catch (e) {
          return json(200, { error: String((e as Error)?.message || e).slice(0, 200) });
        }
      },
    },
  },
});
