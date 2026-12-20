"use client";
// A rock on the leaderboard: arcade name picker, comment, and the call to /api/entry. Shared spec 3.6.
import { useEffect, useState } from "react";
import Link from "next/link";

interface Props {
  ratingId: string;
  editToken: string | null;
  entryId: string | null;
  rank: number | null;
  expiresAt: string | null;
  hint: string;
  onSaved?: () => void;
  onRemoved?: () => void;
}

function minutesLeft(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 60_000));
}

export default function EntryPanel({ ratingId, editToken, entryId, rank, expiresAt, hint, onSaved, onRemoved }: Props) {
  const [removed, setRemoved] = useState(false);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ rank: number; entryId: string } | null>(null);
  const [errors, setErrors] = useState<{ initials?: string; comment?: string; token?: string }>({});
  const [minutes, setMinutes] = useState(() => minutesLeft(expiresAt));

  useEffect(() => {
    const timer = setInterval(() => setMinutes(minutesLeft(expiresAt)), 30_000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  const words = comment.trim() ? comment.trim().split(/\s+/).length : 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      const response = await fetch("/api/entry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating_id: ratingId,
          edit_token: editToken,
          // No name typed means ROK.
          initials: name || "ROK",
          // An empty box means "use the hint".
          comment: comment.trim() || hint,
        }),
      });
      const reply = await response.json();
      if (reply.status === "ok") {
        setSaved({ rank: reply.rank, entryId: reply.entry_id });
        onSaved?.();
        setBusy(false);
        return;
      }
      if (reply.status === "invalid") setErrors({ [reply.field]: reply.message });
      else setErrors({ token: reply.message ?? "Something went wrong. Please try again." });
    } catch {
      setErrors({ token: "Could not save. Please try again." });
    }
    setBusy(false);
  }

  async function remove() {
    if (busy || !window.confirm("Remove your rock and its photo from Rockary?")) return;
    setBusy(true);
    setErrors({});
    try {
      const response = await fetch("/api/entry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove", rating_id: ratingId, edit_token: editToken }),
      });
      const reply = await response.json();
      if (reply.status === "removed") {
        setRemoved(true);
        onRemoved?.();
      } else setErrors({ token: reply.message ?? "Something went wrong. Please try again." });
    } catch {
      setErrors({ token: "Could not remove it. Please try again." });
    }
    setBusy(false);
  }

  const removeButton = (
    <button type="button" className="btn" disabled={busy} onClick={remove}>
      Remove my rock
    </button>
  );

  if (removed) {
    return (
      <section className="slab">
        <h2>Removed. Your rock is off the leaderboard.</h2>
      </section>
    );
  }

  const standing = rank ? `Your rock is #${rank} on the leaderboard!` : "Your rock is on the leaderboard!";

  // Already named (a repeat of a photo), or the time to edit has run out: just link to the board.
  if (!editToken || saved) {
    const place = saved?.rank ?? rank;
    const target = saved?.entryId ?? entryId;
    return (
      <section className="slab">
        <h2>{saved ? `Saved. You're #${place} on the leaderboard!` : standing}</h2>
        <p>
          <Link className="btn main" href={target ? `/leaderboard#${target}` : "/leaderboard"}>See it on the leaderboard</Link>{" "}
          {editToken && removeButton}
        </p>
        {errors.token && <p className="error" role="alert">{errors.token}</p>}
      </section>
    );
  }

  return (
    <section className="slab">
      <form onSubmit={submit}>
        <h2>{standing}</h2>
        <p>Add your name and where you found it.</p>
        <div className="field-label" id="name-label">Your name</div>
        <input
          id="name"
          className="text name-input"
          type="text"
          value={name}
          placeholder="ROK"
          maxLength={3}
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-labelledby="name-label"
          onChange={(e) => setName(e.target.value.replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, 3))}
        />
        <div className="hint">3 letters, A to Z. Left empty, you are ROK.</div>
        {errors.initials && <p className="error" role="alert">{errors.initials}</p>}

        <label className="field-label" htmlFor="where">Where did you find it?</label>
        <input
          id="where"
          className="text"
          type="text"
          value={comment}
          placeholder={hint}
          autoComplete="off"
          onChange={(e) => setComment(e.target.value)}
          aria-describedby="where-help where-count"
        />
        <div className="hint" id="where-help">
          5 words, 50 characters. Caveman talk welcome. Left empty, we keep: {hint}
        </div>
        <div className="hint" id="where-count">
          {words} {words === 1 ? "word" : "words"}, {comment.length} {comment.length === 1 ? "character" : "characters"}
        </div>
        {errors.comment && <p className="error" role="alert">{errors.comment}</p>}
        {errors.token && <p className="error" role="alert">{errors.token}</p>}

        <p className="actions">
          <button type="submit" className="btn main" disabled={busy}>Save</button>{" "}
          {removeButton}
        </p>
        {minutes !== null && minutes > 0 && (
          <p className="hint">You have {minutes} {minutes === 1 ? "minute" : "minutes"} to add your name.</p>
        )}
      </form>
    </section>
  );
}
