"use client";
// Minimal upload form: pick a photo, shrink it in the browser, send it to /api/rate.
// Styling comes later from the design elements.
import { useState } from "react";
import { blobToBase64, shrinkPhotoInBrowser } from "@/lib/shrink-client";

interface RateReply {
  status: "ok" | "rejected" | "error";
  message?: string;
  overall?: number;
  medal?: string;
  card_url?: string;
}

export default function Home() {
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<RateReply | null>(null);

  async function onPick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setReply(null);
    try {
      const small = await shrinkPhotoInBrowser(file);
      const response = await fetch("/api/rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: await blobToBase64(small) }),
      });
      setReply(await response.json());
    } catch {
      setReply({ status: "error", message: "Could not read that photo. Try a JPG, PNG or WebP." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: 24 }}>
      <h1>Rockary</h1>
      <p>Rate your rock. Earn a medal. Make the top 100.</p>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        onChange={(event) => onPick(event.target.files?.[0])}
      />
      {busy && <p>Judging your rock...</p>}
      {reply?.status === "ok" && reply.card_url && (
        <>
          <p>
            Score: {reply.overall} / 10. {reply.medal === "bad_rock" ? "Bad rock." : `${reply.medal} medal.`}
          </p>
          <img src={reply.card_url} alt="Your rock card" style={{ maxWidth: "100%" }} />
        </>
      )}
      {reply && reply.status !== "ok" && <p>{reply.message}</p>}
    </main>
  );
}
