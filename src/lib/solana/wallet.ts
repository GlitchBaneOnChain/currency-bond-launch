// Solana wallet + pump.fun launch layer, ported from Wexo (web/sol.js).
//
// Non custodial: the creator connects their own Solana wallet through the Wallet
// Standard picker and signs the pump.fun create themselves. PumpPortal's LOCAL api
// builds the transaction (no API key, it never signs or holds anything), the fresh
// mint keypair signs in the browser, the creator's wallet signs and sends. Image and
// metadata are pinned to IPFS by our own /api/pin route so no key ships to the client.
import { ed25519 } from "@noble/curves/ed25519";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import bs58 from "bs58";
import { useSyncExternalStore } from "react";

const CHAIN = "solana:mainnet";
const LAST = "bankpad_sol_wallet";

type Features = Record<string, any>;
type Picked = { wallet: Wallet; account: WalletAccount };

let picked: Picked | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function supported(w: Wallet) {
  const f = w.features as Features;
  return (
    w.chains.some((c) => c === CHAIN) &&
    !!f["standard:connect"] &&
    !!(f["solana:signTransaction"] || f["solana:signAndSendTransaction"])
  );
}

export type WalletChoice = { name: string; icon: string; wallet: Wallet };

export function discoverWallets(): WalletChoice[] {
  if (typeof window === "undefined") return [];
  try {
    return getWallets()
      .get()
      .filter(supported)
      .map((w) => ({ name: w.name, icon: w.icon, wallet: w }));
  } catch {
    return [];
  }
}

/** Re-render when wallets register late (extensions inject after page load). */
export function onWalletsChange(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const api = getWallets();
  const a = api.on("register", cb);
  const b = api.on("unregister", cb);
  return () => {
    a();
    b();
  };
}

export function getAddress(): string | null {
  return picked ? addrOf(picked.account) : null;
}
export function getWalletName(): string | null {
  return picked ? picked.wallet.name : null;
}

/** Safe address from whatever the wallet hands back (string address, publicKey object,
 *  raw bytes). Never throws. */
function addrOf(a: any): string | null {
  if (!a) return null;
  if (typeof a.address === "string" && a.address) return a.address;
  if (a.publicKey) {
    try {
      if (typeof a.publicKey.toBase58 === "function") return a.publicKey.toBase58();
      if (a.publicKey instanceof Uint8Array || Array.isArray(a.publicKey)) return bs58.encode(Uint8Array.from(a.publicKey));
      return String(a.publicKey);
    } catch {
      return null;
    }
  }
  return null;
}

export async function connect(wallet: Wallet, silent = false): Promise<string> {
  const f = wallet.features as Features;
  const res = await f["standard:connect"].connect(silent ? { silent: true } : undefined);
  const accounts: readonly WalletAccount[] = (res && res.accounts) || wallet.accounts || [];
  const account = accounts.find((a) => a.chains?.some((c) => c === CHAIN) && addrOf(a)) || accounts.find((a) => addrOf(a));
  if (!account) throw new Error("No Solana account in that wallet. Unlock it and try again.");
  picked = { wallet, account };
  try {
    localStorage.setItem(LAST, wallet.name);
  } catch {}
  emit();
  return addrOf(account)!;
}

export function disconnect() {
  try {
    const f = picked?.wallet.features as Features | undefined;
    f?.["standard:disconnect"]?.disconnect();
  } catch {}
  picked = null;
  try {
    localStorage.removeItem(LAST);
  } catch {}
  emit();
}

/** Quietly restore the wallet the user picked last time (cleared on disconnect, so
 *  after a disconnect the next Connect always shows the full picker). */
export async function restoreLastWallet() {
  if (picked || typeof window === "undefined") return;
  let name: string | null = null;
  try {
    name = localStorage.getItem(LAST);
  } catch {}
  if (!name) return;
  const w = discoverWallets().find((x) => x.name === name);
  if (!w) return;
  try {
    await connect(w.wallet, true);
  } catch {}
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useSolanaWallet() {
  const address = useSyncExternalStore(subscribe, getAddress, () => null);
  return { address, connected: !!address, walletName: picked?.wallet.name ?? null };
}

export type PumpLaunchInput = {
  name: string;
  symbol: string;
  imageDataUrl: string;
  description: string;
  twitter?: string;
  telegram?: string;
  website?: string;
  devBuySol?: number;
};

export type PumpLaunchResult = { mint: string; signature: string; pumpUrl: string; metadataUri: string };

/** Pin image + metadata to IPFS through our server (keeps the pinning key secret). */
export async function pinMetadata(input: PumpLaunchInput, mint?: string, creator?: string): Promise<string> {
  const res = await fetch("/api/pin", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      mint,
      creator,
      image: input.imageDataUrl,
      meta: {
        name: input.name,
        symbol: input.symbol,
        description: input.description,
        twitter: input.twitter,
        telegram: input.telegram,
        website: input.website,
      },
    }),
  });
  const pin = (await res.json().catch(() => ({}))) as { uri?: string; error?: string };
  if (!pin.uri) throw new Error(pin.error || "Metadata upload failed");
  return pin.uri;
}

/** Ask PumpPortal's local api to build the pump.fun create (plus optional dev buy). */
export async function buildCreateTx(opts: {
  creator: string;
  mint: string;
  name: string;
  symbol: string;
  uri: string;
  devBuySol: number;
}): Promise<Uint8Array> {
  const resp = await fetch("https://pumpportal.fun/api/trade-local", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      publicKey: opts.creator,
      action: "create",
      tokenMetadata: { name: opts.name, symbol: opts.symbol, uri: opts.uri },
      mint: opts.mint,
      denominatedInSol: "true",
      amount: Number(opts.devBuySol) || 0,
      slippage: 10,
      priorityFee: 0.00005,
      pool: "pump",
    }),
  });
  if (resp.status !== 200) {
    const t = await resp.text().catch(() => "");
    throw new Error(`pump.fun rejected the launch (${resp.status}) ${t.slice(0, 120)}`.trim());
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (bytes.length < 100) throw new Error("pump.fun returned an empty launch transaction");
  return bytes;
}

// Minimal Solana wire-format helpers so the launch path never hands web3.js objects
// around (Bankpad ships @solana/web3.js 3.x, whose objects wallets don't expect).
function readShortVec(b: Uint8Array, o: number): [number, number] {
  let len = 0, size = 0;
  for (;;) {
    const v = b[o + size]!;
    len |= (v & 0x7f) << (7 * size);
    size++;
    if ((v & 0x80) === 0) break;
  }
  return [len, size];
}

/** Sign serialized tx bytes with the mint's ed25519 key, in place of its signature slot. */
export function signRawWithKey(tx: Uint8Array, secret: Uint8Array, pub: Uint8Array): Uint8Array {
  const out = Uint8Array.from(tx);
  const [nSig, sz] = readShortVec(out, 0);
  const msgStart = sz + nSig * 64;
  const message = out.subarray(msgStart);
  let o = msgStart + ((out[msgStart]! & 0x80) ? 1 : 0); // versioned prefix
  const numRequired = out[o]!;
  o += 3;
  const [nKeys, ksz] = readShortVec(out, o);
  o += ksz;
  let idx = -1;
  for (let i = 0; i < Math.min(nKeys, numRequired); i++) {
    const k = out.subarray(o + i * 32, o + i * 32 + 32);
    if (k.every((v, j) => v === pub[j])) { idx = i; break; }
  }
  if (idx < 0 || idx >= nSig) throw new Error("mint is not a signer in the launch transaction");
  out.set(ed25519.sign(message, secret), sz + idx * 64);
  return out;
}

/** Launch a coin on pump.fun, signed by the connected wallet. */
export async function launchOnPumpFun(input: PumpLaunchInput): Promise<PumpLaunchResult> {
  if (!picked) throw new Error("Connect a Solana wallet first");
  // Re-run connect (silently first) if the wallet lost its account, e.g. after a reload
  // or the user locking Phantom, so we never launch with an empty address.
  if (!addrOf(picked.account)) {
    try {
      await connect(picked.wallet, true);
    } catch {
      await connect(picked.wallet);
    }
  }
  const creator = getAddress();
  if (!creator) throw new Error("Wallet is not connected. Click Connect wallet and approve it, then launch again.");
  if (!input.imageDataUrl) throw new Error("Pick an image before launching");

  // 2. fresh mint key (plain ed25519 bytes), its address is the coin's CA
  let mintSecret: Uint8Array, mintPub: Uint8Array, mintAddress: string;
  try {
    mintSecret = ed25519.utils.randomPrivateKey();
    mintPub = ed25519.getPublicKey(mintSecret);
    mintAddress = bs58.encode(mintPub);
  } catch (e) {
    throw new Error("Creating the coin address failed: " + ((e as Error)?.message || e));
  }

  // 1b. image + metadata upload. The server also files the mint as a pending launch
  //     here, so the coin reaches Explore even if this tab closes after signing.
  const uri = await pinMetadata(input, mintAddress, creator);

  // 3. PumpPortal builds the create (and the atomic opening dev buy)
  let built: Uint8Array;
  try {
    built = await buildCreateTx({
      creator,
      mint: mintAddress,
      name: input.name,
      symbol: input.symbol,
      uri,
      devBuySol: input.devBuySol ?? 0,
    });
  } catch (e) {
    throw new Error("Building the launch failed: " + ((e as Error)?.message || e));
  }
  let txBytes: Uint8Array;
  try {
    txBytes = signRawWithKey(built, mintSecret, mintPub);
  } catch (e) {
    throw new Error("Signing with mint key failed: " + ((e as Error)?.message || e));
  }

  // 4. the creator's wallet signs and sends. Prefer signAndSendTransaction (the
  //    wallet uses its own RPC and simulates, which keeps Phantom's warning quiet);
  //    fall back to signTransaction + our same origin relay.
  const f = picked.wallet.features as Features;
  let signature: string;
  if (f["solana:signAndSendTransaction"]) {
    let out: any;
    try {
      [out] = await f["solana:signAndSendTransaction"].signAndSendTransaction({
        transaction: txBytes,
        account: picked.account,
        chain: CHAIN,
      });
    } catch (e) {
      throw new Error("Wallet signing failed: " + ((e as Error)?.message || e));
    }
    signature = typeof out.signature === "string" ? out.signature : bs58.encode(out.signature);
  } else {
    let out: any;
    try {
      [out] = await f["solana:signTransaction"].signTransaction({
        transaction: txBytes,
        account: picked.account,
        chain: CHAIN,
      });
    } catch (e) {
      throw new Error("Wallet signing failed: " + ((e as Error)?.message || e));
    }
    const b64 = btoa(String.fromCharCode(...new Uint8Array(out.signedTransaction)));
    const r = await fetch("/api/sol-rpc", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "sendTransaction",
        params: [b64, { encoding: "base64", maxRetries: 3 }],
      }),
    }).then((x) => x.json());
    if (!r.result) throw new Error(r.error?.message || "Could not send the launch");
    signature = r.result;
  }
  // 5. only report success once the chain confirms it without error
  await confirmLaunch(signature);
  const m = mintAddress;
  return { mint: m, signature, pumpUrl: `https://pump.fun/coin/${m}`, metadataUri: uri };
}

/** Poll the chain until the launch is confirmed. Throws with the reason if it failed,
 *  or a clear message if it has not landed within ~75s (blockhash lifetime). */
export async function confirmLaunch(signature: string, timeoutMs = 75_000): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch("/api/sol-rpc", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getSignatureStatuses",
          params: [[signature], { searchTransactionHistory: true }],
        }),
      }).then((x) => x.json());
      const st = r?.result?.value?.[0];
      if (st) {
        if (st.err) throw new Error("Launch failed on chain: " + JSON.stringify(st.err));
        if (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized") return;
      }
    } catch (e) {
      if ((e as Error)?.message?.startsWith("Launch failed on chain")) throw e;
    }
    await new Promise((res) => setTimeout(res, 2000));
  }
  throw new Error(
    "Launch not confirmed yet. Your wallet sent it, but the chain has not confirmed it within 75 seconds. Check the transaction on Solscan before trying again: " +
      signature,
  );
}
