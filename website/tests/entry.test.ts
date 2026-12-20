import { describe, expect, it } from "vitest";
import { checkComment, checkInitials, updateEntry, hashToken, toBoard, type EntryOutcome, type EntryStore } from "../lib/entry";

const ID = "11111111-2222-4333-8444-555555555555";

class FakeEntryStore implements EntryStore {
  hits = 0;
  limit = Infinity;
  outcome: EntryOutcome = { result: "ok", entryId: "e1", rank: 12 };
  received: Array<{ ratingId: string; tokenHash: string; initials: string; comment: string }> = [];
  async allow() {
    if (this.hits >= this.limit) return false;
    this.hits++;
    return true;
  }
  async updateEntry(input: { ratingId: string; tokenHash: string; initials: string; comment: string }) {
    this.received.push(input);
    return this.outcome;
  }
  removals: Array<{ ratingId: string; tokenHash: string }> = [];
  removable = true;
  async removeRock(input: { ratingId: string; tokenHash: string }) {
    this.removals.push(input);
    return this.removable;
  }
}

const blocked = new Set(["ASS"]);
const good = { rating_id: ID, edit_token: "tok", initials: "rok", comment: "Rock from beach. Me find." };
function run(store: FakeEntryStore, body: unknown, extra = {}) {
  return updateEntry({ body, clientKey: "ip" }, { store, blocked, siteUrl: "https://rockary.test", ...extra });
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

describe("updateEntry", () => {
  it("saves a valid name and comment with the token hash, and builds the leaderboard link", async () => {
    const store = new FakeEntryStore();
    const r = await run(store, good);
    expect(r).toEqual({ status: "ok", entry_id: "e1", rank: 12, leaderboard_url: "https://rockary.test/leaderboard#e1" });
    expect(store.received).toEqual([{ ratingId: ID, tokenHash: hashToken("tok"), initials: "ROK", comment: "Rock from beach. Me find." }]);
  });

  it("names the field that failed, using the exact messages", async () => {
    const store = new FakeEntryStore();
    expect(await run(store, { ...good, initials: "AS" })).toEqual({ status: "invalid", field: "initials", message: "Use exactly 3 letters." });
    expect(await run(store, { ...good, initials: "ASS" })).toEqual({ status: "invalid", field: "initials", message: "Not a valid name." });
    expect(await run(store, { ...good, comment: "" })).toEqual({ status: "invalid", field: "comment", message: "Say where you found it." });
    expect(store.received).toHaveLength(0);
  });

  it("turns a missing or malformed token into the too-late message without touching the store", async () => {
    const store = new FakeEntryStore();
    for (const body of [{ ...good, edit_token: "" }, { ...good, rating_id: "nope" }, null, "x"]) {
      const r = await run(store, body);
      expect(r.status).toBe("invalid");
    }
    expect(store.received).toHaveLength(0);
  });

  it("maps an expired or wrong token to the spec message", async () => {
    const store = new FakeEntryStore();
    store.outcome = { result: "bad_token" };
    expect(await run(store, good)).toEqual({ status: "invalid", field: "token", message: "Too late to add your name. Rate your rock again." });
  });

  it("gives the agent the same limit as its ratings, not a single visitor's", async () => {
    const asked: Array<[string, number]> = [];
    const store = new FakeEntryStore();
    store.allow = (async (bucket: string, max: number) => (asked.push([bucket, max]), true)) as typeof store.allow;
    await updateEntry(
      { body: { action: "remove", rating_id: "00000000-0000-0000-0000-000000000000", edit_token: "t" }, clientKey: "ip", agent: true },
      { store, blocked, siteUrl: "https://rockary.test" },
    );
    expect(asked).toEqual([["remove:agent", 300]]);
  });

  it("limits name changes per minute, and a typo that fails the checks does not use one up", async () => {
    const store = new FakeEntryStore();
    store.limit = 1;
    await run(store, { ...good, initials: "X" });
    expect((await run(store, good)).status).toBe("ok");
    expect(await run(store, good)).toMatchObject({ status: "error", error_code: "rate_limited" });
  });

  it("refuses a rude comment, and lets one through if the check itself fails", async () => {
    const store = new FakeEntryStore();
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
    const board = toBoard(rows, (p: string) => `https://cdn/${p}`);
    expect(board.map((e) => [e.rank, e.entry_id, e.card_url])).toEqual([[1, "a", "https://cdn/a.jpg"], [2, "b", "https://cdn/b.jpg"]]);
  });
});

describe("phone numbers", () => {
  it("are refused however they are spaced", () => {
    for (const v of ["call me 555 123 4567", "555-123-4567", "5,5,5,1,2,3,4"]) {
      expect(checkComment(v)).toEqual({ ok: false, message: "No phone numbers in the note." });
    }
    expect(checkComment("Beach 2024, rock 12.")).toMatchObject({ ok: true });
  });
});

describe("remove", () => {
  const body = { action: "remove", rating_id: ID, edit_token: "tok" };
  it("deletes with the token and needs no name or comment", async () => {
    const store = new FakeEntryStore();
    expect(await run(store, body)).toEqual({ status: "removed" });
    expect(store.removals).toEqual([{ ratingId: ID, tokenHash: hashToken("tok") }]);
  });
  it("says so when the token is wrong, expired or missing", async () => {
    const store = new FakeEntryStore();
    store.removable = false;
    const bad = { status: "invalid", field: "token", message: "Too late to remove this rock." };
    expect(await run(store, body)).toEqual(bad);
    expect(await run(store, { action: "remove", rating_id: ID })).toEqual(bad);
    expect(store.received).toEqual([]);
  });
});
