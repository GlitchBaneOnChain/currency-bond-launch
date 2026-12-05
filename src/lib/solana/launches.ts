// Tells the server about a fresh launch so it appears on Explore. The server verifies
// the coin on chain before recording it. Pending mints are kept in localStorage and
// retried (also whenever Explore opens) until the server has recorded them.
const KEY = "bankpad_pending_launches";

function read(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}
function write(v: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v.slice(-20)));
  } catch {}
}

export async function recordOnce(mint: string): Promise<boolean> {
  try {
    const r = await fetch("/api/launches", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mint }),
    });
    if (r.status === 200) return true;
    if (r.status === 422 || r.status === 400) return true; // permanently rejected, stop retrying
  } catch {}
  return false;
}

export async function recordLaunch(mint: string) {
  write([...read().filter((m) => m !== mint), mint]);
  for (let i = 0; i < 15; i++) {
    if (await recordOnce(mint)) {
      write(read().filter((m) => m !== mint));
      return true;
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  return false;
}

export async function flushPendingLaunches() {
  for (const m of read()) {
    if (await recordOnce(m)) write(read().filter((x) => x !== m));
  }
}
