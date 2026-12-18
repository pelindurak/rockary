"use client";
// "Your rock made the top 100!": arcade name picker, comment, and the call to /api/claim. Shared spec 3.6.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface Props {
  ratingId: string;
  claimToken: string;
  expiresAt: string | null;
  hint: string;
  onSkip: () => void;
}

const A = 65;
const letterAt = (code: number) => String.fromCharCode(A + ((code - A + 26) % 26));

function minutesLeft(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 60_000));
}

export default function JoinPanel({ ratingId, claimToken, expiresAt, hint, onSkip }: Props) {
  const router = useRouter();
  const [letters, setLetters] = useState(["A", "A", "A"]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ initials?: string; comment?: string; token?: string }>({});
  const [minutes, setMinutes] = useState(() => minutesLeft(expiresAt));
  const slots = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    const timer = setInterval(() => setMinutes(minutesLeft(expiresAt)), 30_000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  function setLetter(index: number, letter: string) {
    setLetters((current) => current.map((l, i) => (i === index ? letter : l)));
  }
  function step(index: number, delta: number) {
    setLetter(index, letterAt(letters[index].charCodeAt(0) + delta));
  }
  function typed(index: number, value: string) {
    const letter = value.replace(/[^a-zA-Z]/g, "").slice(-1).toUpperCase();
    if (!letter) return;
    setLetter(index, letter);
    slots.current[index + 1]?.focus();
  }
  function onKey(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowUp") (event.preventDefault(), step(index, 1));
    else if (event.key === "ArrowDown") (event.preventDefault(), step(index, -1));
    else if (event.key === "ArrowLeft") slots.current[index - 1]?.focus();
    else if (event.key === "ArrowRight") slots.current[index + 1]?.focus();
    else if (event.key === "Backspace") (event.preventDefault(), slots.current[index - 1]?.focus());
  }

  const words = comment.trim() ? comment.trim().split(/\s+/).length : 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      const response = await fetch("/api/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating_id: ratingId,
          claim_token: claimToken,
          initials: letters.join(""),
          // An empty box means "use the hint".
          comment: comment.trim() || hint,
        }),
      });
      const reply = await response.json();
      if (reply.status === "ok") {
        router.push(`/leaderboard#${reply.entry_id}`);
        return;
      }
      if (reply.status === "invalid") setErrors({ [reply.field]: reply.message });
      else setErrors({ token: reply.message ?? "Something went wrong. Please try again." });
    } catch {
      setErrors({ token: "No connection. Check your internet and try again." });
    }
    setBusy(false);
  }

  return (
    <section className="slab">
      <form onSubmit={submit}>
        <h2>Your rock made the top 100!</h2>

        <div className="field-label" id="name-label">Your name</div>
        <div className="slots" role="group" aria-labelledby="name-label">
          {letters.map((letter, i) => (
            <div className="slot" key={i}>
              <button type="button" className="arrow" aria-label={`Letter ${i + 1} up`} onClick={() => step(i, 1)}>▲</button>
              <input
                ref={(el) => {
                  slots.current[i] = el;
                }}
                className="slot-letter"
                value={letter}
                aria-label={`Letter ${i + 1}`}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(e) => typed(i, e.target.value)}
                onKeyDown={(e) => onKey(i, e)}
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className="arrow" aria-label={`Letter ${i + 1} down`} onClick={() => step(i, -1)}>▼</button>
            </div>
          ))}
        </div>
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
          aria-describedby="where-count"
        />
        <div className="hint" id="where-count">
          5 words, 50 characters. Caveman talk welcome. {words} {words === 1 ? "word" : "words"}, {comment.length} characters
        </div>
        {errors.comment && <p className="error" role="alert">{errors.comment}</p>}
        {errors.token && <p className="error" role="alert">{errors.token}</p>}

        <p className="actions">
          <button type="submit" className="btn main" disabled={busy}>Add to leaderboard</button>{" "}
          <button type="button" className="btn" onClick={onSkip} disabled={busy}>Skip</button>
        </p>
        {minutes !== null && minutes > 0 && (
          <p className="hint">You have {minutes} {minutes === 1 ? "minute" : "minutes"} to add your rock.</p>
        )}
      </form>
    </section>
  );
}
