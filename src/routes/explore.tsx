import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, ImagePlus, Search, Star } from "lucide-react";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { Input } from "@/components/ui/input";
import { compact, timeAgo } from "@/lib/market";
import { flushPendingLaunches } from "@/lib/solana/launches";

type Launch = {
  mint: string;
  name: string;
  ticker: string;
  image: string;
  description: string;
  twitter: string;
  telegram: string;
  website: string;
  creator: string;
  signature: string;
  createdAt: string;
  featured?: boolean;
  marketCap: number | null;
  pair: string;
};

export const Route = createFileRoute("/explore")({
  head: () => ({
    meta: [
      { title: "Explore launches on Bankpad" },
      { name: "description", content: "Every Solana coin launched through Bankpad, newest first, with live market cap and chart." },
      { property: "og:title", content: "Explore launches on Bankpad" },
      { property: "og:description", content: "Every Solana coin launched through Bankpad, newest first." },
    ],
  }),
  component: Explore,
});

function Explore() {
  const [q, setQ] = useState("");
  useEffect(() => {
    void flushPendingLaunches();
  }, []);
  const { data, isLoading, error } = useQuery({
    queryKey: ["launches"],
    queryFn: async () => {
      const r = await fetch("/api/launches");
      const j = (await r.json()) as { launches?: Launch[]; error?: string };
      if (!r.ok) throw new Error(j.error || "Could not load launches");
      return j.launches ?? [];
    },
    refetchInterval: 30_000,
  });

  const list = useMemo(() => {
    const all = data ?? [];
    const f = q ? all.filter((t) => `${t.name} ${t.ticker} ${t.mint}`.toLowerCase().includes(q.toLowerCase())) : all;
    // newest first, but the first Bankpad coin stays featured at the top
    return [...f].sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || String(b.createdAt).localeCompare(String(a.createdAt)));
  }, [data, q]);

  return (
    <div className="min-h-screen">
      <Navbar />

      <section className="section-glow border-b border-border/60 bg-vault/70 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <h1 className="text-3xl font-bold sm:text-4xl">Explore all launches</h1>
          <p className="mt-2 text-muted-foreground">
            {isLoading
              ? "Loading launches…"
              : `${list.length} ${list.length === 1 ? "coin" : "coins"} on Solana, trading on pump.fun.`}
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="glass-panel rounded-2xl border p-4 shadow-[var(--shadow-glow)]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name, ticker or address"
              className="glass-control border-input pl-9"
            />
          </div>
        </div>

        {error ? (
          <div className="glass-soft mt-10 rounded-2xl border border-dashed py-16 text-center">
            <p className="font-semibold">Could not load launches</p>
            <p className="mt-1 text-sm text-muted-foreground">{(error as Error).message}</p>
          </div>
        ) : !isLoading && list.length === 0 ? (
          <div className="glass-soft mt-10 rounded-2xl border border-dashed py-20 text-center">
            <p className="font-semibold">{data && data.length ? "No launches match that search" : "No coins have launched yet"}</p>
            <p className="mt-1 text-sm text-muted-foreground">Head to the launch page to launch the next Bankpad coin.</p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((t) => (
              <LaunchCard key={t.mint} t={t} />
            ))}
          </div>
        )}
      </section>

      <Footer />
    </div>
  );
}

function LaunchCard({ t }: { t: Launch }) {
  const pump = `https://pump.fun/coin/${t.mint}`;
  const chart = `https://dexscreener.com/solana/${t.pair || t.mint}?embed=1&theme=dark&info=0&trades=0`;
  return (
    <div className={`glass-panel glass-interactive flex flex-col overflow-hidden rounded-xl border p-4 ${t.featured ? "border-primary/50 shadow-[var(--shadow-glow)]" : ""}`}>
      <div className="flex items-start gap-3">
        <span className="glass-soft flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
          {t.image ? <img src={t.image} alt={t.name} loading="lazy" className="h-full w-full object-cover" /> : <ImagePlus className="size-5 text-muted-foreground" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold">{t.name}</p>
            {t.featured && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                <Star className="size-3" /> First Bankpad launch
              </span>
            )}
          </div>
          <p className="num text-xs text-muted-foreground">
            ${t.ticker} · {timeAgo(t.createdAt)}
          </p>
        </div>
        <div className="text-right">
          <p className="num text-sm font-semibold">{t.marketCap ? `$${compact(t.marketCap)}` : "n/a"}</p>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Market cap</p>
        </div>
      </div>

      {t.description && <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{t.description}</p>}

      <div className="mt-3 overflow-hidden rounded-lg border border-border/60 bg-black/30">
        <iframe
          src={chart}
          title={`${t.ticker} chart`}
          loading="lazy"
          className="block h-44 w-full border-0"
          referrerPolicy="no-referrer"
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="num truncate text-[11px] text-muted-foreground">{t.mint.slice(0, 6)}…{t.mint.slice(-4)}</p>
        <a
          href={pump}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
        >
          Trade on pump.fun <ExternalLink className="size-3.5" />
        </a>
      </div>
    </div>
  );
}
