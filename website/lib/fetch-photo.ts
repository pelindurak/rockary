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

/** Returns the photo's bytes, or null if the link isn't allowed, can't be fetched, or is too big. */
export async function fetchPhoto(
  rawUrl: unknown,
  hosts: string[],
  maxBytes: number,
  timeoutMs = 5000,
  fetchImpl: typeof fetch = fetch,
): Promise<Buffer | null> {
  if (typeof rawUrl !== "string" || rawUrl.length > 2048 || hosts.length === 0) return null;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  // Plain https only, on the standard port, with no login in the link.
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return null;
  if (!hostAllowed(url.hostname, hosts)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Redirects are refused: a trusted host could otherwise bounce us to one that isn't.
    const response = await fetchImpl(url, { redirect: "error", signal: controller.signal });
    if (!response.ok || !response.body) return null;
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) return null;

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return total === 0 ? null : Buffer.concat(chunks);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
