"use client";
// Simulated run of the Rockary flow: photo, judging, score and medal, leaderboard, name and comment.
// Everything here is canned. It never calls /api and never writes anything.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import BoardRow, { type Entry } from "../BoardRow";
import { AGENT_PROFILE_URL } from "@/lib/links";
import { reveal } from "@/lib/reveal";

// The example ASI:One chat. Paste the share link of a finished Rockary chat here; the button hides while this is empty.
const ASI_CHAT_URL = "https://asi1.ai/shared-chat/76be9129-d4a8-4d74-ad63-b7085cc191df";

const DEMO = { overall: 8.7, medal: "gold", rank: 4, initials: "ROK", comment: "Rock from beach. Me find." };

const BOARD: Entry[] = [
  { entry_id: "d1", rank: 1, initials: "AMY", overall: 9.8, medal: "diamond", comment: "Creek bed. Shiny. Me keep.", card_url: "/demo/medal-diamond.png" },
  { entry_id: "d2", rank: 2, initials: "BOB", overall: 9.1, medal: "gold", comment: "Under big tree. Me happy.", card_url: "/demo/medal-gold.png" },
  { entry_id: "d3", rank: 3, initials: "LEO", overall: 8.9, medal: "gold", comment: "Mountain top. Cold hands.", card_url: "/demo/medal-gold.png" },
];

type Mode = "web" | "chat";
type Step = number; // how far the run has got; each mode has its own list of beats

// Beats per mode: [label shown in the progress list, ms to wait before the next beat]
const WEB_BEATS: [string, number][] = [
  ["Pick a rock photo", 1400],
  ["The rock judge looks at it", 2200],
  ["Score, medal and card appear", 2200],
  ["The rock lands on the leaderboard", 1600],
  ["Name and comment are typed in", 2600],
  ["Saved, now on the Top 10", 0],
];
const CHAT_BEATS: [string, number][] = [
  ["Send a photo and \"Rate my rock\"", 1500],
  ["Rockary is judging", 2200],
  ["Score, medal and card come back", 2200],
  ["A form asks for a name and comment", 2600],
  ["Saved, the rock is on the board", 0],
];

function useTyped(target: string, active: boolean) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!active) {
      setText("");
      return;
    }
    let i = 0;
    const timer = setInterval(() => {
      i += 1;
      setText(target.slice(0, i));
      if (i >= target.length) clearInterval(timer);
    }, 70);
    return () => clearInterval(timer);
  }, [target, active]);
  return text;
}

/** A drawn stand-in for the rock photo, so the demo needs no photo file. */
function RockPicture({ medal }: { medal?: boolean }) {
  if (medal) {
    // The same card the site makes: the medal is placed by the real card code (scripts/demo-card.mjs).
    return (
      <div className="demo-picture">
        <img src="/demo/rock-gold-card.jpg" alt="A rock wearing a gold medal" width={720} height={720} style={{ display: "block", width: "100%", height: "auto" }} />
      </div>
    );
  }
  return (
    <div className="demo-picture" role="img" aria-label="A grey rock on a plain background">
      <svg viewBox="0 0 400 300" aria-hidden="true">
        <rect width="400" height="300" fill="#6f6256" />
        <rect y="210" width="400" height="90" fill="#574c42" />
        <ellipse cx="205" cy="232" rx="150" ry="22" fill="rgba(0,0,0,0.3)" />
        <path d="M70 215 C60 160 105 95 170 85 C235 72 305 100 330 160 C348 200 330 228 290 232 L110 234 C85 234 74 228 70 215Z" fill="#8c8479" />
        <path d="M120 130 C150 105 200 98 245 108 C215 118 170 125 120 130Z" fill="#a9a094" />
        <path d="M190 190 C230 175 280 178 322 195 C310 222 270 230 230 230 C205 228 190 215 190 190Z" fill="#6d665c" />
        <circle cx="150" cy="170" r="5" fill="#5e574e" />
        <circle cx="178" cy="150" r="4" fill="#5e574e" />
        <circle cx="260" cy="150" r="6" fill="#a9a094" />
        <path d="M105 190 C150 182 190 196 220 188" stroke="#b9b0a2" strokeWidth="5" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/** The way out of the simulation: rating a real photo happens on the home page. */
function UploadOwn({ main }: { main?: boolean }) {
  return (
    <Link className={`btn wide${main ? " main" : ""}`} href="/">
      Upload your own rock
    </Link>
  );
}

export default function DemoPlayer() {
  const [mode, setMode] = useState<Mode>("web");
  const [step, setStep] = useState<Step>(-1); // -1 = not started
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const beats = mode === "web" ? WEB_BEATS : CHAT_BEATS;
  const last = beats.length - 1;
  const running = step >= 0 && step < last;
  const done = step === last;

  useEffect(() => {
    clearTimeout(timer.current);
    if (step < 0 || step >= last) return;
    timer.current = setTimeout(() => setStep((s) => s + 1), beats[step][1]);
    return () => clearTimeout(timer.current);
  }, [step, last, beats]);

  function play() {
    clearTimeout(timer.current);
    setStep(0);
  }
  function switchMode(next: Mode) {
    clearTimeout(timer.current);
    setMode(next);
    setStep(-1);
  }

  const typingActive = mode === "web" ? step >= 4 : step >= 3;
  const typedName = useTyped(DEMO.initials, typingActive);
  const typedComment = useTyped(DEMO.comment, typingActive && typedName.length === DEMO.initials.length);

  const board: Entry[] = [
    ...BOARD,
    ...(done && mode === "web"
      ? [{ entry_id: "you", rank: DEMO.rank, initials: DEMO.initials, overall: DEMO.overall, medal: DEMO.medal, comment: DEMO.comment, card_url: "/demo/medal-gold.png" }]
      : []),
  ];

  return (
    <div className="cols">
      <div className="col">
      <section className="slab center">
        <h1 className="logo">
          <img src="/images/logo.png" alt="Rockary" width={1600} height={420} />
        </h1>
        <h2>Demo</h2>
        <p>Watch a rock get rated, win a medal and join the leaderboard. Simulated: no photo is uploaded and nothing is saved.</p>
        <div className="demo-tabs" role="group" aria-label="What to demo">
          <button type="button" className={`btn${mode === "web" ? " main" : ""}`} aria-pressed={mode === "web"} onClick={() => switchMode("web")}>
            On the website
          </button>{" "}
          <button type="button" className={`btn${mode === "chat" ? " main" : ""}`} aria-pressed={mode === "chat"} onClick={() => switchMode("chat")}>
            In ASI:One chat
          </button>
        </div>
        <p className="after-rows">
          <button type="button" className="btn main wide" onClick={play} disabled={running}>
            {running ? "Playing..." : done ? "Play it again" : "Play the demo"}
          </button>
        </p>
        <p>
          <UploadOwn />
        </p>
        {step >= 0 && (
          <ol className="demo-steps" aria-label="Progress">
            {beats.map(([label], i) => (
              <li key={label} className={i < step || done ? "is-done" : i === step ? "is-now" : ""} aria-current={i === step && !done ? "step" : undefined}>
                {label}
              </li>
            ))}
          </ol>
        )}
      </section>
      </div>

      <div className="col">
      <section className="slab center">
        <h2>Try it for real</h2>
        <p>Upload a photo of your own rock and get its real score.</p>
        <p>
          <UploadOwn main />
        </p>
        {ASI_CHAT_URL && (
          <p>
            <a className="btn" href={ASI_CHAT_URL} target="_blank" rel="noopener noreferrer">See an example ASI:One chat</a>
          </p>
        )}
        <p>
          <a className="btn" href={AGENT_PROFILE_URL} target="_blank" rel="noopener noreferrer">Rockary on Agentverse</a>
        </p>
      </section>
      </div>

      <div className="col">
      {step < 0 && (
        // Keeps the right column filled before the first play; hidden on narrow screens, where the demo stacks below.
        <section className="slab center demo-idle">
          <h2>The demo plays here</h2>
          <p>Press &quot;Play the demo&quot; and watch a rock get rated.</p>
        </section>
      )}
      {mode === "web" ? (
        <>
          {step >= 0 && (
            <section className="slab center" ref={reveal}>
              <RockPicture />
              {step === 1 && <p role="status">Judging your rock...</p>}
            </section>
          )}
          {step >= 2 && (
            <section className="slab" ref={reveal}>
              <RockPicture medal />
              <div className="res">
                <div className="score">
                  {DEMO.overall}
                  <small> / 10</small>
                </div>
                <div className="medal-name medal-gold">Gold medal</div>
              </div>
              <p className="after-rows">
                <UploadOwn main />
              </p>
            </section>
          )}
          {step >= 3 && !done && (
            <section className="slab" ref={reveal}>
              <h2>Your rock is #{DEMO.rank} on the leaderboard!</h2>
              <p>Add your name and where you found it.</p>
              <div className="field-label">Your name</div>
              <div className="text name-input demo-field" aria-label="Your name">{typedName || "\u00a0"}</div>
              <div className="field-label">Where did you find it?</div>
              <div className="text demo-field" aria-label="Where did you find it">{typedComment || "\u00a0"}</div>
            </section>
          )}
          {done && (
            <section className="slab" ref={reveal}>
              <h2>Saved. You&apos;re #{DEMO.rank} on the leaderboard!</h2>
            </section>
          )}
          {step >= 3 && (
            <section className="slab">
              <h2>Top 10</h2>
              {board.map((entry) => (
                <BoardRow key={entry.entry_id} entry={entry} highlight={entry.entry_id === "you"} />
              ))}
            </section>
          )}
        </>
      ) : (
        step >= 0 && (
          <section className="slab demo-chat" aria-label="Simulated ASI:One chat">
            <div className="bubble me" ref={reveal}>
              <RockPicture />
              Rate my rock
            </div>
            {step >= 1 && step < 2 && <div className="bubble bot" role="status" ref={reveal}>Rockary is typing...</div>}
            {step >= 2 && (
              <div className="bubble bot" ref={reveal}>
                <RockPicture medal />
                <b>Rockary score: {DEMO.overall} / 10. Gold medal.</b>
                <p>Your rock is #{DEMO.rank} on the Rockary leaderboard!</p>
                <p className="demo-link">See the leaderboard</p>
              </div>
            )}
            {step >= 3 && (
              <div className="bubble bot" ref={reveal}>
                <b>You&apos;re #{DEMO.rank} on the leaderboard!</b>
                <p>Add your name and where you found your rock.</p>
                <div className="field-label">Your name (3 letters)</div>
                <div className="text demo-field">{typedName || "\u00a0"}</div>
                <div className="field-label">Where did you find it?</div>
                <div className="text demo-field">{typedComment || "\u00a0"}</div>
                <p className="actions">
                  <span className={`btn main${done ? " demo-pressed" : ""}`}>Save</span> <span className="btn">Not now</span>
                </p>
              </div>
            )}
            {done && (
              <div className="bubble bot" ref={reveal}>Rockary: Saved. You&apos;re #{DEMO.rank} on the board!</div>
            )}
            {step >= 2 && <UploadOwn main />}
          </section>
        )
      )}
      </div>
    </div>
  );
}
