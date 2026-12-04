import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Globe, ImagePlus, Info, Loader2, Send, Trash2, Twitter, Wallet, ExternalLink, Copy } from "lucide-react";
import { readAndCompressImage } from "@/lib/upload";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { CURRENCIES, currency } from "@/lib/market";
import { launchToken } from "@/lib/account.functions";
import { launchOnPumpFun, useSolanaWallet, type PumpLaunchResult } from "@/lib/solana/wallet";
import { isLaunchable } from "@/lib/registry/reward-currencies";

export const Route = createFileRoute("/launch")({
  validateSearch: (search: Record<string, unknown>): { pair?: string } =>
    typeof search["pair"] === "string" ? { pair: search["pair"] } : {},
  head: () => ({
    meta: [
      { title: "Launch a token on Bankpad" },
      {
        name: "description",
        content:
          "Mint your coin on Bankpad in under a minute: pick a national reward currency, set a creator tax, and let holders earn.",
      },
      { property: "og:title", content: "Launch a token on Bankpad" },
      {
        property: "og:description",
        content: "Pick a country currency, set your creator tax, and pay holders rewards in real money.",
      },
    ],
  }),
  component: LaunchPage,
});

function LaunchPage() {
  const [name, setName] = useState("");
  const [ticker, setTicker] = useState("");
  const [desc, setDesc] = useState("");
  const search = Route.useSearch();
  const initialPair = search.pair && isLaunchable(search.pair) ? search.pair : "USD";
  const [pair, setPair] = useState(initialPair);
  const [devBuy, setDevBuy] = useState("");
  const [image, setImage] = useState<string>("");
  const [imageBusy, setImageBusy] = useState(false);
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [result, setResult] = useState<PumpLaunchResult | null>(null);

  const { address, connected: isConnected } = useSolanaWallet();

  const queryClient = useQueryClient();
  const submit = useServerFn(launchToken);

  const c = currency(pair);
  const currencyLaunchable = isLaunchable(pair);
  const devBuySol = Number(devBuy) || 0;

  const formValid = useMemo(() => {
    if (name.trim().length < 2 || name.trim().length > 32) return false;
    if (!/^[A-Z0-9]{2,10}$/.test(ticker)) return false;
    if (!image) return false;
    if (devBuy && (!(devBuySol >= 0) || devBuySol > 100)) return false;
    return true;
  }, [name, ticker, image, devBuy, devBuySol]);

  async function handleLaunch() {
    if (!isConnected || !address) {
      toast.error("Connect your Solana wallet to launch a coin");
      return;
    }
    if (!image) {
      toast.error("Add an image for your coin");
      return;
    }

    setBusy(true);
    setResult(null);
    try {
      setStage("Uploading metadata and building the launch");
      const out = await launchOnPumpFun({
        name: name.trim(),
        symbol: ticker.trim().toUpperCase(),
        imageDataUrl: image,
        description: desc.trim().slice(0, 280),
        twitter: twitter.trim(),
        telegram: telegram.trim(),
        website: website.trim(),
        devBuySol,
      });
      setResult(out);
      toast.success(`${ticker} is live on pump.fun`);

      // Best effort: record the launch for Explore and Dashboard. Never blocks.
      void submit({
        data: {
          name: name.trim(),
          ticker: ticker.trim().toUpperCase(),
          emoji: image,
          pair,
          description: desc.trim().slice(0, 280),
          website: website.trim(),
          twitter: twitter.trim(),
          telegram: telegram.trim(),
          creatorTaxBps: 0,
          onChainAddress: out.mint,
          launchTxHash: out.signature,
        },
      })
        .then(() => queryClient.invalidateQueries())
        .catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not launch that coin";
      toast.error(/reject|denied|cancel/i.test(msg) ? "You cancelled the launch in your wallet" : msg);
    } finally {
      setBusy(false);
      setStage("");
    }
  }

  return (
    <div className="min-h-screen">
      <Navbar />

      <section className="section-glow border-b border-border/60 bg-vault/70 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <h1 className="text-3xl font-bold sm:text-4xl">Open a new coin</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Every Bankpad coin pays its holders in a real national currency. Fill in the paperwork, connect your Solana
            wallet, and launch on pump.fun.
          </p>

          {result && (
            <div className="glass-panel mt-5 rounded-2xl border border-primary/40 p-5">
              <p className="text-sm font-semibold text-primary">Your coin is live on pump.fun</p>
              <p className="mt-3 text-[11px] uppercase tracking-wide text-muted-foreground">Contract address</p>
              <div className="mt-1 flex items-center gap-2">
                <p className="num flex-1 break-all text-sm">{result.mint}</p>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(result.mint);
                    toast.success("Address copied");
                  }}
                  className="text-muted-foreground hover:text-primary"
                >
                  <Copy className="size-4" />
                </button>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={result.pumpUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                >
                  Open on pump.fun <ExternalLink className="size-4" />
                </a>
                <a
                  href={`https://solscan.io/tx/${result.signature}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm"
                >
                  Transaction <ExternalLink className="size-4" />
                </a>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.35fr_1fr]">
        {/* Form */}
        <div className="space-y-6">
          <Panel title="Token details" step="01">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Token name">
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Pepe Reserve"
                  className="glass-control"
                />
              </Field>
              <Field label="Ticker">
                <Input
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value.toUpperCase().slice(0, 8))}
                  placeholder="PEPE"
                  className="glass-control num uppercase"
                />
              </Field>
            </div>
            <Field label="Description">
              <Textarea
                value={desc}
                onChange={(e) => setDesc(e.target.value.slice(0, 280))}
                placeholder="Tell holders what this coin stands for."
                rows={4}
                className="glass-control resize-none"
              />
              <p className="num mt-1 text-right text-[11px] text-muted-foreground">{desc.length}/280</p>
            </Field>
            <Field label="Image">
              <ImageUploader
                image={image}
                busy={imageBusy}
                onPick={async (file) => {
                  setImageBusy(true);
                  try {
                    const dataUrl = await readAndCompressImage(file);
                    setImage(dataUrl);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Could not read that image");
                  } finally {
                    setImageBusy(false);
                  }
                }}
                onClear={() => setImage("")}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                PNG, JPEG, WebP or GIF. Resized to 512px and compressed on your device before
                it leaves your browser.
              </p>
            </Field>
          </Panel>

          <Panel title="Reward currency" step="02">
            <p className="-mt-2 mb-4 text-sm text-muted-foreground">
              Pick the national currency your holders earn as rewards. Every trade routes a share of the fees
              back to holders, paid in this currency. Only launchable currencies have a live reward-token
              contract behind them.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CURRENCIES.map((cur) => {
                const live = isLaunchable(cur.code);
                const selected = pair === cur.code;
                return (
                  <button
                    key={cur.code}
                    onClick={() => live && setPair(cur.code)}
                    disabled={!live}
                    className={`relative flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all ${
                      selected
                        ? "border-primary/60 bg-primary/10 shadow-[var(--shadow-vault)]"
                        : live
                          ? "glass-control border-border hover:-translate-y-0.5 hover:border-primary/40"
                          : "glass-control border-border opacity-45"
                    }`}
                  >
                    <span className="text-xl">{cur.flag}</span>
                    <span className="min-w-0">
                      <span className="num block text-sm font-semibold">{cur.code}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{cur.name}</span>
                    </span>
                    {!live && (
                      <span className="absolute right-2 top-2 rounded-full bg-secondary px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Soon
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="Links and dev buy" step="03">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Website">
                <Input
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://"
                  className="glass-control"
                />
              </Field>
              <Field label="Twitter">
                <Input
                  value={twitter}
                  onChange={(e) => setTwitter(e.target.value)}
                  placeholder="https://x.com/"
                  className="glass-control"
                />
              </Field>
              <Field label="Telegram">
                <Input
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  placeholder="https://t.me/"
                  className="glass-control"
                />
              </Field>
            </div>
            <Field label="Dev buy (optional, SOL)">
              <Input
                value={devBuy}
                onChange={(e) => setDevBuy(e.target.value.replace(/[^0-9.]/g, "").slice(0, 8))}
                placeholder="0"
                inputMode="decimal"
                className="glass-control num"
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Buy your own coin in the same transaction as the launch, so nobody can buy before you.
                Leave empty for no dev buy.
              </p>
            </Field>
          </Panel>

          <div className="glass-soft rounded-2xl border p-5">
            <p className="flex items-center gap-2 text-sm font-semibold">
               <Info className="size-4 text-primary" /> Fees
            </p>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <FeeRow label="Launch fee" value="Free" />
              <FeeRow label="Network cost" value="~0.02 SOL" />
              <FeeRow label="Dev buy" value={`${devBuySol || 0} SOL`} />
              <FeeRow label="Launches on" value="pump.fun" />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Your coin launches on pump.fun from your own wallet. You sign one transaction, and
              pump.fun creator rewards go straight to the wallet that launched.
            </p>
          </div>
        </div>

        {/* Preview */}
        <div className="lg:sticky lg:top-24 lg:self-start">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Live preview
          </p>
          <div className="glass-panel overflow-hidden rounded-2xl border p-5">
            <div className="flex items-start gap-3">
              <div className="relative">
                <span className="flex size-14 items-center justify-center overflow-hidden rounded-xl bg-secondary text-3xl">
                  {image ? (
                    <img src={image} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ImagePlus className="size-6 text-muted-foreground" />
                  )}
                </span>
                <span className="absolute -bottom-1 -right-1 flex size-6 items-center justify-center rounded-full border border-border bg-background text-xs">
                  {c.flag}
                </span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-lg font-semibold">{name || "Your token name"}</p>
                <p className="num text-xs text-muted-foreground">
                  {ticker || "TICKER"} · rewards in {c.code} {c.symbol}
                </p>
              </div>
            </div>
            <p className="mt-4 min-h-[40px] text-sm text-muted-foreground">
              {desc || "Your description shows up here for every trader who opens the coin."}
            </p>
            <div className="mt-4">
              <div className="mb-1.5 flex justify-between text-[11px] text-muted-foreground">
                <span>Bonding curve</span>
                <span className="num">0%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                 <div className="h-full w-0 rounded-full bg-[image:var(--gradient-primary)]" />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px] text-muted-foreground">
              <div className="rounded-lg bg-secondary/60 py-2">
                <Globe className="mx-auto size-3.5" />
              </div>
              <div className="rounded-lg bg-secondary/60 py-2">
                <Twitter className="mx-auto size-3.5" />
              </div>
              <div className="rounded-lg bg-secondary/60 py-2">
                <Send className="mx-auto size-3.5" />
              </div>
            </div>
          </div>

          {!isConnected ? (
            <div className="glass-soft mt-5 flex items-start gap-3 rounded-xl border p-4 text-sm">
              <Wallet className="mt-0.5 size-4 shrink-0 text-primary" />
              <div>
                <p className="font-semibold">Connect a wallet to launch</p>
                <p className="text-xs text-muted-foreground">
                  Launching signs one transaction on Solana. Use the Connect wallet button in the top
                  right, or from any page.
                </p>
              </div>
            </div>
          ) : !currencyLaunchable ? (
            <div className="glass-soft mt-5 flex items-start gap-3 rounded-xl border p-4 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" />
              <div>
                <p className="font-semibold">Pick a launchable reward currency</p>
                <p className="text-xs text-muted-foreground">
                  {pair} is on the roster but its reward-token contract isn't live yet. USD (USDG) is the
                  first launchable currency. More arrive as their pools clear the depth floor.
                </p>
              </div>
            </div>
          ) : null}

          <Button
            size="lg"
            disabled={busy || !formValid}
            onClick={handleLaunch}
            className="mt-5 w-full bg-[image:var(--gradient-primary)] text-base font-semibold text-primary-foreground transition-transform hover:scale-[1.02]"
          >
            {busy ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" /> {stage || "Confirm in your wallet"}
              </>
            ) : !isConnected ? (
              "Connect wallet to launch"
            ) : (
              `Launch ${ticker || "token"} on pump.fun`
            )}
          </Button>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            One signature from your wallet. Your coin trades on pump.fun the moment it lands.{" "}
            {!isConnected && (
              <Link to="/auth" search={{ next: "/launch" }} className="text-primary hover:underline">
                Learn more
              </Link>
            )}
          </p>
        </div>
      </section>

      <Footer />
    </div>
  );
}

function Panel({ title, step, children }: { title: string; step: string; children: React.ReactNode }) {
  return (
    <div className="glass-panel rounded-2xl border p-5 transition-colors hover:border-primary/30 sm:p-6">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <span className="num text-xs text-muted-foreground">{step}</span>
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="mb-2 block text-xs uppercase tracking-wide text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function FeeRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-secondary/60 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="num text-sm font-semibold">{value}</p>
    </div>
  );
}

function ImageUploader({
  image,
  busy,
  onPick,
  onClear,
}: {
  image: string;
  busy: boolean;
  onPick: (file: File) => void;
  onClear: () => void;
}) {
  const inputId = "bankpad-launch-image";
  return (
    <div className="flex items-center gap-4">
      <label
        htmlFor={inputId}
        className="glass-control relative flex size-24 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed text-muted-foreground transition-all hover:border-primary/40 hover:text-primary"
      >
        {busy ? (
          <Loader2 className="size-5 animate-spin" />
        ) : image ? (
          <img src={image} alt="Launch image" className="h-full w-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-1 text-center">
            <ImagePlus className="size-6" />
            <span className="text-[10px] uppercase tracking-wide">Upload</span>
          </div>
        )}
      </label>
      <div className="flex flex-1 flex-col gap-2">
        <label
          htmlFor={inputId}
          className="glass-control inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-all hover:border-primary/40"
        >
          <ImagePlus className="size-4" /> Choose image
        </label>
        {image && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-2 self-start text-xs text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-3.5" /> Remove
          </button>
        )}
      </div>
      <input
        id={inputId}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
    </div>
  );
}
