import { describe, expect, it } from "vitest";
import { fetchPhoto, hostAllowed, parseHosts } from "../lib/fetch-photo";

const HOSTS = ["photos.example.com"];
const BYTES = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);

function fake(response: Response | Error, seen: { url?: string; init?: RequestInit } = {}) {
  return (async (url: URL, init?: RequestInit) => {
    seen.url = String(url);
    seen.init = init;
    if (response instanceof Error) throw response;
    return response;
  }) as unknown as typeof fetch;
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
    const data = await fetchPhoto("https://photos.example.com/a.jpg?t=1", HOSTS, 1000, 1000, fake(new Response(BYTES), seen));
    expect(data).toEqual(Buffer.from(BYTES));
    expect(seen.init?.redirect).toBe("error");
  });

  it("refuses links it should never fetch, without making a request", async () => {
    let calls = 0;
    const f = (async () => {
      calls++;
      return new Response(BYTES);
    }) as unknown as typeof fetch;
    for (const url of [
      "http://photos.example.com/a.jpg",
      "https://other.example.com/a.jpg",
      "https://photos.example.com:8443/a.jpg",
      "https://user:pw@photos.example.com/a.jpg",
      "https://127.0.0.1/a.jpg",
      "https://169.254.169.254/latest/meta-data",
      "file:///etc/passwd",
      "not a url",
      "https://photos.example.com/" + "a".repeat(3000),
      42,
      null,
    ]) {
      expect(await fetchPhoto(url, HOSTS, 1000, 1000, f)).toBeNull();
    }
    expect(calls).toBe(0);
  });

  it("fetches nothing when no hosts are configured", async () => {
    expect(await fetchPhoto("https://photos.example.com/a.jpg", [], 1000, 1000, fake(new Response(BYTES)))).toBeNull();
  });

  it("refuses a response that says it is too big, or turns out to be", async () => {
    const declared = new Response(BYTES, { headers: { "content-length": "999999" } });
    expect(await fetchPhoto("https://photos.example.com/a.jpg", HOSTS, 1000, 1000, fake(declared))).toBeNull();
    const big = new Response(new Uint8Array(5000));
    expect(await fetchPhoto("https://photos.example.com/a.jpg", HOSTS, 1000, 1000, fake(big))).toBeNull();
  });

  it("returns null for errors, empty bodies and failed requests", async () => {
    const url = "https://photos.example.com/a.jpg";
    expect(await fetchPhoto(url, HOSTS, 1000, 1000, fake(new Response("no", { status: 404 })))).toBeNull();
    expect(await fetchPhoto(url, HOSTS, 1000, 1000, fake(new Response(new Uint8Array(0))))).toBeNull();
    expect(await fetchPhoto(url, HOSTS, 1000, 1000, fake(new TypeError("redirect")))).toBeNull();
  });

  it("gives up after the timeout", async () => {
    const slow = ((_url: URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      })) as unknown as typeof fetch;
    expect(await fetchPhoto("https://photos.example.com/a.jpg", HOSTS, 1000, 30, slow)).toBeNull();
  });
});
