import { describe, expect, it } from "vitest";
import { checkComment, checkInitials, claim, hashToken, toBoard, type ClaimOutcome, type ClaimStore } from "../lib/claim";

const ID = "11111111-2222-4333-8444-555555555555";

class FakeClaimStore implements ClaimStore {
  hits = 0;
  limit = Infinity;
  outcome: ClaimOutcome = { result: "ok", entryId: "e1", rank: 12 };
  received: Array<{ ratingId: string; tokenHash: string; initials: string; comment: string }> = [];
  async allow() {
    if (this.hits >= this.limit) return false;
    this.hits++;
    return true;
  }
  async claimRating(input: { ratingId: string; tokenHash: string; initials: string; comment: string }) {
    this.received.push(input);
    return this.outcome;
  }
}

const blocked = new Set(["ASS"]);
const good = { rating_id: ID, claim_token: "tok", initials: "rok", comment: "Rock from beach. Me find." };
function run(store: FakeClaimStore, body: unknown, extra = {}) {
  return claim({ body, clientKey: "ip" }, { store, blocked, siteUrl: "https://rockary.test", ...extra });
}

describe("checkInitials", () => {
  it("uppercases and accepts exactly 3 letters", () => {
    expect(checkInitials("rok", blocked)).toEqual({ ok: true, value: "ROK" });
  });
  it("rejects wrong lengths, digits and non-strings", () => {
    for (const v of ["RO", "ROKS", "R0K", "R K", "", null, 5]) {
      expect(checkInitials(v, blocked)).toEqual({ ok: false, message: "Use exactly 3 letters." });
    }
  });
  it("rejects blocklisted names whatever the case", () => {
    expect(checkInitials("ass", blocked)).toEqual({ ok: false, message: "Not a valid name." });
  });
});

describe("checkComment", () => {
  it("accepts a normal caveman comment and tidies spaces", () => {
    expect(checkComment("  Rock   from beach. ")).toEqual({ ok: true, value: "Rock from beach." });
  });
  it("rejects an empty comment", () => {
    expect(checkComment("   ")).toEqual({ ok: false, message: "Say where you found it." });
  });
  it("rejects over 5 words or over 50 characters", () => {
    expect(checkComment("one two three four five six")).toMatchObject({ ok: false, message: "5 words and 50 characters max." });
    expect(checkComment("a".repeat(51))).toMatchObject({ ok: false, message: "5 words and 50 characters max." });
    expect(checkComment("one two three four five")).toMatchObject({ ok: true });
  });
  it("rejects links, @ and odd characters", () => {
    for (const v of ["http://x.io", "rock.com", "www rock", "me@x", "rock <b>", "rock #1", "rock \u{1F600}"]) {
      expect(checkComment(v)).toEqual({ ok: false, message: "Letters and numbers only." });
    }
  });
  it("allows . , ! ? ' - and a dot followed by a space", () => {
    expect(checkComment("Wow! Big, nice-rock. Me's")).toMatchObject({ ok: true });
  });
});

describe("claim", () => {
  it("saves a valid claim with the token hash, and builds the leaderboard link", async () => {
    const store = new FakeClaimStore();
    const r = await run(store, good);
    expect(r).toEqual({ status: "ok", entry_id: "e1", rank: 12, leaderboard_url: "https://rockary.test/leaderboard#e1" });
    expect(store.received).toEqual([{ ratingId: ID, tokenHash: hashToken("tok"), initials: "ROK", comment: "Rock from beach. Me find." }]);
  });

  it("names the field that failed, using the exact messages", async () => {
    const store = new FakeClaimStore();
    expect(await run(store, { ...good, initials: "AS" })).toEqual({ status: "invalid", field: "initials", message: "Use exactly 3 letters." });
    expect(await run(store, { ...good, initials: "ASS" })).toEqual({ status: "invalid", field: "initials", message: "Not a valid name." });
    expect(await run(store, { ...good, comment: "" })).toEqual({ status: "invalid", field: "comment", message: "Say where you found it." });
    expect(store.received).toHaveLength(0);
  });

  it("turns a missing or malformed token into the too-late message without touching the store", async () => {
    const store = new FakeClaimStore();
    for (const body of [{ ...good, claim_token: "" }, { ...good, rating_id: "nope" }, null, "x"]) {
      const r = await run(store, body);
      expect(r.status).toBe("invalid");
    }
    expect(store.received).toHaveLength(0);
  });

  it("maps the database outcomes to the spec messages", async () => {
    const store = new FakeClaimStore();
    store.outcome = { result: "bad_token" };
    expect(await run(store, good)).toEqual({ status: "invalid", field: "token", message: "Too late to join the board. Rate your rock again." });
    store.outcome = { result: "missed" };
    expect(await run(store, good)).toEqual({ status: "invalid", field: "token", message: "The board moved. Your rock just missed it." });
  });

  it("limits claims per hour, and a typo that fails the checks does not use one up", async () => {
    const store = new FakeClaimStore();
    store.limit = 1;
    await run(store, { ...good, initials: "X" });
    expect((await run(store, good)).status).toBe("ok");
    expect(await run(store, good)).toMatchObject({ status: "error", error_code: "rate_limited" });
  });

  it("refuses a rude comment, and lets one through if the check itself fails", async () => {
    const store = new FakeClaimStore();
    expect(await run(store, good, { isRude: async () => true })).toEqual({ status: "invalid", field: "comment", message: "Pick different words." });
    expect(store.received).toHaveLength(0);
    const r = await run(store, good, {
      isRude: async () => {
        throw new Error("down");
      },
    });
    expect(r.status).toBe("ok");
  });
});

describe("toBoard", () => {
  it("ranks by position and builds card links", () => {
    const rows = [
      { id: "a", initials: "AAA", comment: "x", overall: 9.7, medal: "diamond", created_at: "t1", card_path: "a.jpg" },
      { id: "b", initials: "BBB", comment: "y", overall: 8.1, medal: "gold", created_at: "t2", card_path: "b.jpg" },
    ];
    const board = toBoard(rows, (p) => `https://cdn/${p}`);
    expect(board.map((e) => [e.rank, e.entry_id, e.card_url])).toEqual([[1, "a", "https://cdn/a.jpg"], [2, "b", "https://cdn/b.jpg"]]);
  });
});
