"use client";
// Cave wall, campfire light and the shared SVG filters. Look only.
import { useEffect, useRef } from "react";

export default function CaveBackdrop() {
  const fireRef = useRef<HTMLDivElement>(null);
  const texRef = useRef<HTMLDivElement>(null);

  // Small tiled grain, made once. Plain alpha speckle: no SVG noise filter, no blend mode.
  useEffect(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d");
    if (!ctx || !texRef.current) return;
    const img = ctx.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() < 0.5 ? 0 : 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.random() * 22;
    }
    ctx.putImageData(img, 0, 0);
    texRef.current.style.backgroundImage = `url(${c.toDataURL()})`;
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Set on the fire layer only, so the flicker never restyles the whole page.
    const root = fireRef.current;
    if (!root) return;
    let frame = 0;
    let last = 0;
    let scrolling = false;
    let scrollTimer = 0;
    const onScroll = () => {
      scrolling = true;
      clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => { scrolling = false; }, 150);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    const tick = (ms: number) => {
      frame = requestAnimationFrame(tick);
      // ~20 fps is plenty for a flicker; hold it still while scrolling so scroll gets the whole frame.
      if (ms - last < 50 || document.hidden || scrolling) return;
      last = ms;
      const s = ms / 1000;
      let f = 0.6 + 0.12 * Math.sin(s * 7.1) + 0.09 * Math.sin(s * 13.7 + 1.3) + 0.06 * Math.sin(s * 23.3 + 0.4) + 0.05 * Math.sin(s * 3.1);
      if (Math.random() < 0.03) f += 0.12;
      f = Math.max(0.35, Math.min(0.95, f));
      root.style.setProperty("--f", f.toFixed(3));
      root.style.setProperty("--x", (50 + 7 * Math.sin(s * 1.3) + 3 * Math.sin(s * 4.1)).toFixed(1) + "%");
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(scrollTimer);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <>
      <div className="wl wall" aria-hidden="true" />
      <svg className="wl art" width="100%" height="100%" aria-hidden="true">
        <defs>
          <pattern id="tile" width="1000" height="640" patternUnits="userSpaceOnUse">
            <g fill="none" stroke="#2a140c" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" filter="url(#spray)">
              <g transform="translate(40 470)"><path d="M0 40c10-30 40-40 80-35l30-15 10 12-20 8c10 15 5 30 0 40M20 40l-5 35M60 42l5 35M100 38l4 35" fill="#2a140c" /></g>
              <g transform="translate(300 500)"><circle cx="10" cy="0" r="7" /><path d="M10 7v35M10 18l-14 12M10 18l22-14M10 42l-10 28M10 42l12 28M32 4l40-20" /></g>
              <g transform="translate(700 480)"><path d="M0 45c20-20 60-25 100-10l25-25-10-18 18 10 12-18 3 22-14 25c-4 20-4 35-4 48M20 40l-4 40M70 45l4 38" fill="#2a140c" /></g>
              <g transform="translate(900 495)"><circle cx="10" cy="0" r="7" /><path d="M10 7v35M10 18l-16-14M10 18l16 8M10 42l-8 28M10 42l14 28M-16 -10l-8 -26" /></g>
              <g transform="translate(560 510) scale(.9)"><circle cx="0" cy="0" r="14" /><path d="M0-30v-14M0 30v14M-30 0h-14M30 0h14M-21-21l-10-10M21 21l10 10M21-21l10-10M-21 21l-10 10" /></g>
              <g transform="translate(150 90)"><path d="M0 45c20-20 60-25 100-10l25-25-10-18 18 10 12-18 3 22-14 25c-4 20-4 35-4 48M20 40l-4 40M70 45l4 38" fill="#2a140c" /></g>
              <g transform="translate(620 230)"><circle cx="10" cy="0" r="7" /><path d="M10 7v35M10 18l-14 12M10 18l22-14M10 42l-10 28M10 42l12 28M32 4l40-20" /></g>
              <g transform="translate(260 300)"><path d="M0 40c10-30 40-40 80-35l30-15 10 12-20 8c10 15 5 30 0 40M20 40l-5 35M60 42l5 35M100 38l4 35" fill="#2a140c" /></g>
              <g transform="translate(880 340) scale(.8)"><circle cx="0" cy="0" r="14" /><path d="M0-30v-14M0 30v14M-30 0h-14M30 0h14M-21-21l-10-10M21 21l10 10M21-21l10-10M-21 21l-10 10" /></g>
              <g transform="translate(470 80)" fill="#6b1f10" stroke="none" opacity=".8"><ellipse cx="0" cy="40" rx="22" ry="25" /><path d="M-18 25l-12-35M-6 15l-4-45M8 13l2-52M22 20l8-40M30 45l30-22" stroke="#6b1f10" strokeWidth="9" /></g>
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#tile)" />
      </svg>
      <div ref={fireRef} className="layer fire" aria-hidden="true" />
      <div ref={texRef} className="wl tex" aria-hidden="true" />
      <div className="layer dark" aria-hidden="true" />
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <filter id="spray"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="2" result="t" /><feDisplacementMap in="SourceGraphic" in2="t" scale="7" /></filter>
        <filter id="edge" x="-3%" y="-3%" width="106%" height="106%"><feTurbulence type="fractalNoise" baseFrequency=".02" numOctaves="2" seed="5" result="w" /><feDisplacementMap in="SourceGraphic" in2="w" scale="7" /></filter>
        <filter id="paint" x="-3%" y="-3%" width="106%" height="106%">
          <feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="3" result="w" />
          <feDisplacementMap in="SourceGraphic" in2="w" scale="8" result="d" />
          <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="9" result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -3 2.3" result="m" />
          <feComposite in="d" in2="m" operator="in" />
        </filter>
      </svg>
    </>
  );
}
