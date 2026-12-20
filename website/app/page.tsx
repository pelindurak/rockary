"use client";
// Minimal upload form: pick a photo, shrink it in the browser, send it to /api/rate.
// Cave-wall styling lives in globals.css and CaveBackdrop.tsx.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import BoardRow, { MEDAL_NAMES, type Entry } from "./BoardRow";
import EntryPanel from "./EntryPanel";
import { downloadCard } from "@/lib/download-card";
import { reveal } from "@/lib/reveal";
import { blobToBase64, shrinkPhotoInBrowser } from "@/lib/shrink-client";

interface RateReply {
  status: "ok" | "rejected" | "error";
  message?: string;
  overall?: number;
  medal?: string;
  card_url?: string;
  rating_id?: string;
  on_board?: boolean;
  rank?: number | null;
  entry_id?: string | null;
  edit_token?: string | null;
  edit_expires_at?: string | null;
  comment_hint?: string;
}

export default function Home() {
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<RateReply | null>(null);
  /** The owner deleted this rock, so its card and photo must not stay on screen. */
  const [removed, setRemoved] = useState(false);
  /** The owner saved the name and comment, so the rock is finished. */
  const [saved, setSaved] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [top, setTop] = useState<Entry[] | null>(null);
  const [topFailed, setTopFailed] = useState(false);
  /** The picked photo, shown dimmed while it is judged. */
  const [preview, setPreview] = useState("");
  const pickPhoto = () => fileInput.current?.click();

  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);

  function loadTop() {
    setTopFailed(false);
    fetch("/api/leaderboard", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => setTop((data.entries ?? []).slice(0, 10)))
      .catch(() => setTopFailed(true));
  }

  useEffect(loadTop, []);

  async function onPick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setReply(null);
    setRemoved(false);
    setSaved(false);
    setPreview("");
    let small: Blob;
    try {
      small = await shrinkPhotoInBrowser(file);
    } catch {
      setReply({ status: "error", message: "Could not read that photo. Try a JPG, PNG or WebP." });
      setBusy(false);
      return;
    }
    setPreview(URL.createObjectURL(small));
    try {
      const response = await fetch("/api/rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: await blobToBase64(small) }),
      });
      const next: RateReply = await response.json();
      setReply(next);
      if (next.status === "ok" && next.on_board) loadTop();
    } catch {
      // No connection, or the server answered with something that isn't ours (a gateway timeout page).
      setReply({ status: "error", message: "Could not reach the rock judge. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  // A rock waiting to be saved or removed takes the place of the upload box.
  const pending =
    reply?.status === "ok" &&
    (reply.medal === "bad_rock" || (reply.on_board && !!reply.edit_token && !saved && !removed));

  return (
    <main className="app cols">
      {/* Always rendered: "Try again" must work while the upload box is hidden. */}
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        hidden
        onChange={(event) => {
          onPick(event.target.files?.[0]);
          // Cleared so that picking the same photo again (a retry) fires onChange.
          event.target.value = "";
        }}
      />
      <div className="col">
      {!pending && !(busy && preview) && (
      <section className="slab center">
        <h1 className="logo">
          <img src="/images/logo.png" alt="Rockary" width={1600} height={420} />
        </h1>
        <p>Rate your rock. Earn a medal. Make the top 100.</p>
        <button
          type="button"
          className="hand"
          disabled={busy}
          onClick={pickPhoto}
          aria-label="Upload a rock photo"
        >
          <img src="/images/hand.png" alt="" width={1280} height={1280} />
          <span>Upload a rock photo</span>
        </button>
        <p className="hint">
          A good rock goes on the public leaderboard with its photo. You can remove it for 30 minutes after rating it.
        </p>
      </section>
      )}
      {busy && preview && (
        <section className="slab center" ref={reveal}>
          <div className="judging">
            <img src={preview} alt="Your photo" />
            <span className="spinner" aria-hidden="true" />
          </div>
          <p role="status">Judging your rock...</p>
        </section>
      )}
      {reply?.status === "ok" && reply.card_url && !removed && (
        <section className="slab" ref={reveal}>
          <img src={reply.card_url} alt="Your rock card" className="card-frame" />
          <div className="res">
            <div className="score">
              {reply.overall}
              <small> / 10</small>
            </div>
            <div className={`medal-name medal-${reply.medal}`}>
              {reply.medal === "bad_rock" ? "Bad rock" : (MEDAL_NAMES[reply.medal ?? ""] ?? reply.medal)}
            </div>
          </div>
          <p className="after-rows">
            <button type="button" className="btn main" onClick={() => downloadCard(reply.card_url!, reply.overall ?? 0)}>
              Download image
            </button>
            {reply.medal === "bad_rock" && (
              <>{" "}<button type="button" className="btn main" onClick={pickPhoto}>Try again</button></>
            )}
          </p>
        </section>
      )}
      {reply?.status === "ok" && reply.on_board && reply.rating_id && (
        <EntryPanel
          key={reply.rating_id}
          ratingId={reply.rating_id}
          editToken={reply.edit_token ?? null}
          entryId={reply.entry_id ?? null}
          rank={reply.rank ?? null}
          expiresAt={reply.edit_expires_at ?? null}
          hint={reply.comment_hint ?? "Me find rock."}
          onSaved={() => {
            setSaved(true);
            loadTop();
          }}
          onRemoved={() => {
            setRemoved(true);
            loadTop();
          }}
        />
      )}
      {reply && reply.status !== "ok" && (
        <section className="slab center" ref={reveal}>
          <p className="error">{reply.message}</p>
          <button type="button" className="btn main" onClick={pickPhoto}>
            {reply.status === "rejected" ? "Try another photo" : "Try again"}
          </button>
        </section>
      )}
      </div>
      <div className="col">
      <section className="slab">
        <h2>Top 10</h2>
        {topFailed && (
          <>
            <p>Could not load the leaderboard.</p>
            <p><button type="button" className="btn" onClick={loadTop}>Try again</button></p>
          </>
        )}
        {!topFailed && top === null && <p role="status">Loading...</p>}
        {top?.length === 0 && <p>No rocks yet. Be the first.</p>}
        {top?.map((entry) => (
          <BoardRow key={entry.entry_id} entry={entry} />
        ))}
        <p className="after-rows">
          <Link className="btn main wide" href="/leaderboard">See the top 100</Link>
        </p>
      </section>
      </div>
    </main>
  );
}
