import { CheckCircle2, FileSignature, KeyRound, Layers, ShieldCheck } from "lucide-react";

/** Flip a card to "live" once the feature actually ships. */
type Status = "live" | "soon" | "roadmap";

type PqItem = { icon: React.ReactNode; title: string; body: string; status: Status };

const LIVE_TODAY = [
  "Self-custodial launches signed in your own wallet, no keys handed over",
  "Launches straight to pump.fun",
  "Free to launch",
];

const PQ_ITEMS: PqItem[] = [
  {
    icon: <ShieldCheck className="size-5" />,
    title: "Quantum-resistant vaults",
    body: "We're building vaults that will park dev buys and creator fees in Solana Winternitz vaults, which use hash-based one-time signatures believed to resist quantum attacks.",
    status: "soon",
  },
  {
    icon: <KeyRound className="size-5" />,
    title: "Fresh-key launches",
    body: "Every launch will come from a single-use key that's swept right after, so public keys are never left exposed.",
    status: "soon",
  },
  {
    icon: <FileSignature className="size-5" />,
    title: "Post-quantum signed launch records",
    body: "Every coin's metadata will be signed with ML-DSA (NIST FIPS 204), so anyone can verify that a launch came from Bankpad.",
    status: "roadmap",
  },
  {
    icon: <Layers className="size-5" />,
    title: "Hybrid signatures",
    body: "We're building classic plus post-quantum signing into Bankpad's own backend and admin actions.",
    status: "roadmap",
  },
];

const TAG: Record<Status, { label: string; cls: string }> = {
  live: { label: "Live", cls: "border-primary/40 bg-primary/15 text-primary" },
  soon: { label: "Coming soon", cls: "border-border bg-secondary text-muted-foreground" },
  roadmap: { label: "Roadmap", cls: "border-border bg-secondary/60 text-muted-foreground" },
};

export function PostQuantumSection() {
  return (
    <section className="section-glow mx-auto max-w-7xl px-4 pb-20 sm:px-6">
      <h2 className="text-center text-3xl font-bold sm:text-4xl">Built for the post-quantum era</h2>
      <p className="mx-auto mt-3 max-w-2xl text-center text-muted-foreground">
        Solana wallets, like most of crypto, use Ed25519 signatures. They're secure today, but a large
        enough quantum computer running Shor's algorithm could break them, and wallets with exposed
        public keys, like dev and creator-fee wallets, would be at risk first. We're building Bankpad so
        launches are ready for that.
      </p>

      <div className="glass-soft mx-auto mt-10 max-w-4xl rounded-2xl border p-5">
        <p className="text-center text-xs font-semibold uppercase tracking-[0.2em] text-primary">Live today</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {LIVE_TODAY.map((t) => (
            <div key={t} className="flex items-start gap-2 text-sm">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{t}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {PQ_ITEMS.map((it) => (
          <div key={it.title} className="glass-panel glass-interactive rounded-2xl border p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
                {it.icon}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${TAG[it.status].cls}`}>
                {TAG[it.status].label}
              </span>
            </div>
            <h3 className="mt-5 text-lg font-semibold">{it.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{it.body}</p>
          </div>
        ))}
      </div>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Post-quantum features are in development and not yet live.
      </p>
    </section>
  );
}
