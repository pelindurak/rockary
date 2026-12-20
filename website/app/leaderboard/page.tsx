"use client";
// /leaderboard: shared spec 3.7. Up to 100 rows, tap a row for the full card, #<entry_id> scrolls to and highlights a row.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import BoardRow, { MEDAL_NAMES, type Entry } from "../BoardRow";
import { downloadCard } from "@/lib/download-card";

export default function LeaderboardPage() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Entry | null>(null);
  const [highlight, setHighlight] = useState("");
  const closeButton = useRef<HTMLButtonElement>(null);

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

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      document.getElementById(open.entry_id)?.focus({ preventScroll: true });
    };
  }, [open]);

  const download = (entry: Entry) => downloadCard(entry.card_url, entry.overall);

  return (
    <main className="app wide-app">
      {/* inert while a card is open, so the keyboard stays in the popup */}
      <section className="slab" inert={open !== null}>
        <h1>Leaderboard</h1>
        <p>
          <Link className="btn" href="/">← Go back to main page</Link>
        </p>
        {failed && (
          <>
            <p className="error">No connection. Check your internet and try again.</p>
            <button type="button" className="btn" onClick={load}>Try again</button>
          </>
        )}
        {!failed && entries === null && <p role="status">Loading...</p>}
        {entries?.length === 0 && <p>No rocks yet. Be the first.</p>}
        <div className="board-rows">
          {entries?.map((entry) => (
            <BoardRow key={entry.entry_id} entry={entry} highlight={entry.entry_id === highlight} onOpen={setOpen} />
          ))}
        </div>
        {entries && entries.length > 0 && (
          <p className="after-rows">
            <button
              type="button"
              className="btn wide"
              onClick={() =>
                window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
              }
            >
              Scroll to top
            </button>
          </p>
        )}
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
              <button ref={closeButton} type="button" className="btn" onClick={() => setOpen(null)}>Close</button>
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
