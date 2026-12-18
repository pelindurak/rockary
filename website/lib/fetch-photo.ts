// Downloads a photo from a link the agent was given, for POST /api/rate { image_url }.
// The link comes from a chat message, so it is untrusted: the server only fetches it if the host is on
// the PHOTO_HOSTS list, it is plain https, and the response is small. Anything else returns null.

/** "a.example.com, b.example.org" -> ["a.example.com", "b.example.org"]. Entries that aren't plain host names are dropped. */
export function parseHosts(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter((h) => /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(h) && h.includes("."));
}

/** The host matches an entry exactly, or is a subdomain of it (an entry `example.com` allows `x.example.com`). */
export function hostAllowed(hostname: string, hosts: string[]): boolean {
  const host = hostname.toLowerCase();
  return hosts.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

export interface FetchOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Called with a short reason code when the photo is refused. Never holds the link or photo data. */
  onRefuse?: (reason: string) => void;
}

/** Returns the photo's bytes, or null if the link isn't allowed, can't be fetched, or is too big. */
export async function fetchPhoto(
  rawUrl: unknown,
  hosts: string[],
  maxBytes: number,
  { timeoutMs = 5000, fetchImpl = fetch, onRefuse = () => undefined }: FetchOptions = {},
): Promise<Buffer | null> {
  const refuse = (reason: string): null => {
    onRefuse(reason);
    return null;
  };
  if (typeof rawUrl !== "string" || rawUrl.length > 2048) return refuse("bad_link");
  if (hosts.length === 0) return refuse("no_hosts_configured");
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return refuse("bad_link");
  }
  // Plain https only, on the standard port, with no login in the link.
  if (url.protocol !== "https:") return refuse(`not_https(${url.protocol.replace(":", "")})`);
  if (url.port !== "" || url.username || url.password) return refuse("port_or_login_in_link");
  if (!hostAllowed(url.hostname, hosts)) return refuse("host_not_allowed");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Redirects are refused: a trusted host could otherwise bounce us to one that isn't.
    const response = await fetchImpl(url, { redirect: "error", signal: controller.signal });
    if (!response.ok || !response.body) return refuse(`http_${response.status}`);
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) return refuse("too_big");

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel();
        return refuse("too_big");
      }
      chunks.push(value);
    }
    return total === 0 ? refuse("empty") : Buffer.concat(chunks);
  } catch (error) {
    // A refused redirect shows up as a TypeError whose cause names it.
    const name = error instanceof Error ? error.name : "error";
    return refuse(controller.signal.aborted ? "timeout" : `fetch_failed(${name}${redirected(error) ? ",redirect" : ""})`);
  } finally {
    clearTimeout(timer);
  }
}

function redirected(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}` : "";
  return /redirect/i.test(text);
}
