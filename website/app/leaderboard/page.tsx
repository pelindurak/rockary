"use client";
// /leaderboard: shared spec 3.7. Up to 100 rows, tap a row for the full card, #<entry_id> scrolls to and highlights a row.
import Link from "next/link";
import { useEffect, useState } from "react";
import BoardRow, { MEDAL_NAMES, type Entry } from "../BoardRow";

export default function LeaderboardPage() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Entry | null>(null);
  const [highlight, setHighlight] = useState("");

  async function load() {
    setFailed(false);
    try {
      const response = await fetch("/api/leaderboard", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setEntries((await response.json()).entries);
    } catch {
      setFailed(true);
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!entries) return;
    const id = window.location.hash.slice(1);
    if (!id) return;
    setHighlight(id);
    document.getElementById(id)?.scrollIntoView({ block: "center" });
  }, [entries]);

  async function download(entry: Entry) {
    try {
      const blob = await (await fetch(entry.card_url)).blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rockary-${entry.overall.toFixed(1)}.jpg`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      window.open(entry.card_url, "_blank", "noopener");
    }
  }

  return (
    <main className="app">
      <section className="slab">
        <h1>Leaderboard</h1>
        <p>
          <Link className="btn" href="/">Rate a rock</Link>
        </p>
        {failed && (
          <>
            <p className="error">No connection. Check your internet and try again.</p>
            <button type="button" className="btn" onClick={load}>Try again</button>
          </>
        )}
        {!failed && entries === null && <p role="status">Loading...</p>}
        {entries?.length === 0 && <p>No rocks yet. Be the first.</p>}
        {entries?.map((entry) => (
          <BoardRow key={entry.entry_id} entry={entry} highlight={entry.entry_id === highlight} onOpen={setOpen} />
        ))}
      </section>

      {open && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label={`Card of ${open.initials}`} onClick={() => setOpen(null)}>
          <div className="overlay-box" onClick={(e) => e.stopPropagation()}>
            <img className="card-frame" src={open.card_url} alt={`Rock card of ${open.initials}`} />
            <p className="overlay-line">
              <b>{open.initials}</b> {open.overall.toFixed(1)} / 10 · {MEDAL_NAMES[open.medal] ?? open.medal}
            </p>
            <p>
              <button type="button" className="btn main" onClick={() => download(open)}>Download image</button>{" "}
              <button type="button" className="btn" onClick={() => setOpen(null)}>Close</button>
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
