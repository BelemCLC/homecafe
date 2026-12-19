import type { Home } from "./homes.js";

export function numeric(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function listingDate(value?: string) {
  const timestamp = Date.parse(value ?? "");
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

export function acres(value: unknown) {
  const sqft = numeric(value);
  return sqft === null ? null : Number((sqft / 43560).toFixed(2));
}

export function https(value: unknown) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return undefined;
  try {
    const url = new URL(value);
    url.protocol = "https:";
    return url.href;
  } catch { return undefined; }
}

export function safeMessage(message: string) {
  for (const key of [process.env.REALTY_API_KEY, process.env.RENTCAST_API_KEY]) {
    if (key) message = message.replaceAll(key, "[redacted]");
  }
  return message;
}

// Share in-flight work as well as successful responses. Never cache failures.
type Mapped = {homes:Home[]; rowsReceived:number};
type Batch = Mapped & {fetchedAt:number};
const cache = new Map<string, {expires: number; result: Promise<Batch>}>();
export function cached(url: URL, load: () => Promise<Mapped>) {
  const key = url.href;
  const now = Date.now();
  for (const [id, entry] of cache) if (entry.expires <= now) cache.delete(id);
  const hit = cache.get(key);
  if (hit) return hit.result;
  const result = load().then(batch=>({...batch,fetchedAt:Date.now()})).catch(error => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, {expires: now + 3600000, result});
  return result;
}

export function request(url: URL, headers: Record<string,string>) {
  return fetch(url, { headers, signal: AbortSignal.timeout(12000), redirect: "error" });
}
