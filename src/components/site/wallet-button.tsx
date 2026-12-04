import { useEffect, useState } from "react";
import { Loader2, Wallet, LogOut, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  connect,
  disconnect,
  discoverWallets,
  onWalletsChange,
  restoreLastWallet,
  useSolanaWallet,
  type WalletChoice,
} from "@/lib/solana/wallet";

/** The single Solana wallet connect entry point for the site. Opens a picker that
 *  lists every installed Solana wallet (Wallet Standard: Phantom, Solflare, Backpack,
 *  OKX, ...) and connects nothing until the user picks one. */
export function WalletButton({ full }: { full?: boolean }) {
  const { address, walletName } = useSolanaWallet();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [choices, setChoices] = useState<WalletChoice[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    const refresh = () => setChoices(discoverWallets());
    refresh();
    void restoreLastWallet();
    const off = onWalletsChange(() => {
      refresh();
      void restoreLastWallet();
    });
    return off;
  }, []);

  if (!mounted) {
    return <div className={`h-9 ${full ? "w-full" : "w-32"} animate-pulse rounded-md bg-secondary/60`} />;
  }

  async function pick(c: WalletChoice) {
    setBusy(c.name);
    try {
      await connect(c.wallet);
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Wallet did not connect");
    } finally {
      setBusy(null);
    }
  }

  const short = address ? `${address.slice(0, 4)}…${address.slice(-4)}` : "";

  return (
    <>
      {address ? (
        <Button
          variant="outline"
          className={`${full ? "w-full" : ""} border-primary/40 bg-primary/10 text-primary hover:bg-primary/20`}
          onClick={() => setAccountOpen(true)}
        >
          <Wallet className="mr-2 size-4" />
          <span className="num max-w-[140px] truncate text-xs">{short}</span>
        </Button>
      ) : (
        <Button
          onClick={() => {
            setChoices(discoverWallets());
            setOpen(true);
          }}
          className={`${full ? "w-full" : ""} bg-primary font-semibold text-primary-foreground shadow-[var(--shadow-glow)] transition-transform hover:scale-[1.02] hover:bg-primary`}
        >
          <Wallet className="mr-2 size-4" />
          Connect wallet
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Connect a Solana wallet</DialogTitle>
            <DialogDescription>Pick the wallet you want to launch and trade with.</DialogDescription>
          </DialogHeader>
          <div className="mt-2 space-y-2">
            {choices.length === 0 ? (
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>No Solana wallet found in this browser. Install one, then reload:</p>
                <div className="flex flex-wrap gap-2">
                  <a className="text-primary hover:underline" href="https://phantom.com/download" target="_blank" rel="noreferrer">Phantom</a>
                  <a className="text-primary hover:underline" href="https://solflare.com/download" target="_blank" rel="noreferrer">Solflare</a>
                  <a className="text-primary hover:underline" href="https://backpack.app/download" target="_blank" rel="noreferrer">Backpack</a>
                </div>
              </div>
            ) : (
              choices.map((c) => (
                <button
                  key={c.name}
                  onClick={() => pick(c)}
                  disabled={!!busy}
                  className="glass-control flex w-full items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-left transition-all hover:border-primary/40 disabled:opacity-60"
                >
                  <img src={c.icon} alt="" className="size-7 rounded-md" />
                  <span className="flex-1 text-sm font-semibold">{c.name}</span>
                  {busy === c.name && <Loader2 className="size-4 animate-spin" />}
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={accountOpen} onOpenChange={setAccountOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{walletName ?? "Wallet"}</DialogTitle>
            <DialogDescription className="num break-all">{address}</DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => {
                if (address) void navigator.clipboard?.writeText(address);
                toast.success("Address copied");
              }}
            >
              <Copy className="mr-2 size-4" /> Copy
            </Button>
            <Button
              variant="outline"
              className="flex-1 border-destructive/50 text-destructive hover:bg-destructive/10"
              onClick={() => {
                disconnect();
                setAccountOpen(false);
              }}
            >
              <LogOut className="mr-2 size-4" /> Disconnect
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Fallback while the wallet layer hydrates. Used in the mobile menu. */
export function WalletButtonSkeleton({ full }: { full?: boolean }) {
  return (
    <Button disabled className={`${full ? "w-full" : ""} bg-secondary/60 text-muted-foreground`}>
      <Loader2 className="mr-2 size-4 animate-spin" />
      Loading wallet…
    </Button>
  );
}
