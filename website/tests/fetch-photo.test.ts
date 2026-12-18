import { describe, expect, it } from "vitest";
import { fetchPhoto, hostAllowed, parseHosts } from "../lib/fetch-photo";

const HOSTS = ["photos.example.com"];
const URL_OK = "https://photos.example.com/a.jpg";
const BYTES = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);

function fake(response: Response | Error, seen: { url?: string; init?: RequestInit } = {}) {
  return (async (url: URL, init?: RequestInit) => {
    seen.url = String(url);
    seen.init = init;
    if (response instanceof Error) throw response;
    return response;
  }) as unknown as typeof fetch;
}

/** Runs fetchPhoto and returns the bytes and the reason it gave for refusing (if any). */
async function run(url: unknown, hosts: string[], fetchImpl: typeof fetch, timeoutMs = 1000, maxBytes = 1000) {
  const reasons: string[] = [];
  const data = await fetchPhoto(url, hosts, maxBytes, { fetchImpl, timeoutMs, onRefuse: (r) => reasons.push(r) });
  return { data, reason: reasons[0] ?? null, count: reasons.length };
}

describe("parseHosts", () => {
  it("lowercases, trims and keeps plain host names", () => {
    expect(parseHosts(" Photos.Example.com , cdn.example.org ")).toEqual(["photos.example.com", "cdn.example.org"]);
  });
  it("drops anything that is not a plain host name", () => {
    expect(parseHosts("*.example.com, example.com/path, example.com:8080, localhost, https://x.com, ")).toEqual([]);
    expect(parseHosts(undefined)).toEqual([]);
  });
});

describe("hostAllowed", () => {
  it("allows the host and its subdomains, nothing that merely looks similar", () => {
    expect(hostAllowed("photos.example.com", HOSTS)).toBe(true);
    expect(hostAllowed("a.photos.example.com", HOSTS)).toBe(true);
    expect(hostAllowed("evilphotos.example.com", HOSTS)).toBe(false);
    expect(hostAllowed("photos.example.com.evil.test", HOSTS)).toBe(false);
    expect(hostAllowed("example.com", HOSTS)).toBe(false);
  });
});

describe("fetchPhoto", () => {
  it("downloads from an allowed host and refuses redirects", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const r = await run("https://photos.example.com/a.jpg?t=1", HOSTS, fake(new Response(BYTES), seen));
    expect(r.data).toEqual(Buffer.from(BYTES));
    expect(r.reason).toBeNull();
    expect(seen.init?.redirect).toBe("error");
  });

  it("refuses links it should never fetch, without making a request, and says why", async () => {
    let calls = 0;
    const f = (async () => {
      calls++;
      return new Response(BYTES);
    }) as unknown as typeof fetch;
    const cases: Array<[unknown, string]> = [
      ["http://photos.example.com/a.jpg", "not_https(http)"],
      ["https://other.example.com/a.jpg", "host_not_allowed"],
      ["https://photos.example.com:8443/a.jpg", "port_or_login_in_link"],
      ["https://user:pw@photos.example.com/a.jpg", "port_or_login_in_link"],
      ["https://127.0.0.1/a.jpg", "host_not_allowed"],
      ["https://169.254.169.254/latest/meta-data", "host_not_allowed"],
      ["file:///etc/passwd", "not_https(file)"],
      ["not a url", "bad_link"],
      ["https://photos.example.com/" + "a".repeat(3000), "bad_link"],
      [42, "bad_link"],
      [null, "bad_link"],
    ];
    for (const [url, why] of cases) {
      const r = await run(url, HOSTS, f);
      expect(r.data).toBeNull();
      expect(r.reason).toBe(why);
    }
    expect(calls).toBe(0);
  });

  it("fetches nothing when no hosts are configured", async () => {
    const r = await run(URL_OK, [], fake(new Response(BYTES)));
    expect(r).toMatchObject({ data: null, reason: "no_hosts_configured" });
  });

  it("refuses a response that says it is too big, or turns out to be", async () => {
    const declared = new Response(BYTES, { headers: { "content-length": "999999" } });
    expect(await run(URL_OK, HOSTS, fake(declared))).toMatchObject({ data: null, reason: "too_big" });
    expect(await run(URL_OK, HOSTS, fake(new Response(new Uint8Array(5000))))).toMatchObject({ data: null, reason: "too_big" });
  });

  it("returns null with a reason for errors, empty bodies and failed requests", async () => {
    expect(await run(URL_OK, HOSTS, fake(new Response("no", { status: 404 })))).toMatchObject({ reason: "http_404" });
    expect(await run(URL_OK, HOSTS, fake(new Response(new Uint8Array(0))))).toMatchObject({ reason: "empty" });
    expect(await run(URL_OK, HOSTS, fake(new TypeError("fetch failed")))).toMatchObject({ reason: "fetch_failed(TypeError)" });
  });

  it("names a refused redirect", async () => {
    const error = new TypeError("fetch failed", { cause: new Error("unexpected redirect") });
    expect(await run(URL_OK, HOSTS, fake(error))).toMatchObject({ reason: "fetch_failed(TypeError,redirect)" });
  });

  it("gives up after the timeout", async () => {
    const slow = ((_url: URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      })) as unknown as typeof fetch;
    expect(await run(URL_OK, HOSTS, slow, 30)).toMatchObject({ data: null, reason: "timeout" });
  });

  it("never puts the link in a reason", async () => {
    const r = await run("https://photos.example.com/secret-token-123.jpg", HOSTS, fake(new Response("no", { status: 403 })));
    expect(r.reason).toBe("http_403");
  });
});
