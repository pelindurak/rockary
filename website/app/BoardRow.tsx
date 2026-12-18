// One leaderboard row: rank, card thumbnail, initials, score, medal name, comment. Used by /leaderboard and the home preview.
export interface Entry {
  entry_id: string;
  rank: number;
  initials: string;
  overall: number;
  medal: string;
  comment: string;
  card_url: string;
}

export const MEDAL_NAMES: Record<string, string> = {
  diamond: "Diamond medal",
  gold: "Gold medal",
  silver: "Silver medal",
  bronze: "Bronze medal",
  bad_rock: "Bad rock",
};

export default function BoardRow({ entry, highlight, onOpen }: { entry: Entry; highlight?: boolean; onOpen?: (entry: Entry) => void }) {
  const body = (
    <>
      <b className="rank">{entry.rank}</b>
      <img className="thumb" src={entry.card_url} alt="" loading="lazy" decoding="async" width={64} height={64} />
      <span className="who">
        <span className="initials">{entry.initials}</span>
        <span className="note">{entry.comment}</span>
      </span>
      <span className="pts">
        <span className="sc">{entry.overall.toFixed(1)}</span>
        <span className={`medal-name small medal-${entry.medal}`}>{MEDAL_NAMES[entry.medal] ?? entry.medal}</span>
      </span>
    </>
  );
  const cls = `row${highlight ? " hl" : ""}`;
  return onOpen ? (
    <button type="button" id={entry.entry_id} className={cls} onClick={() => onOpen(entry)} aria-label={`${entry.initials}, ${entry.overall.toFixed(1)}. Open card`}>
      {body}
    </button>
  ) : (
    <div id={entry.entry_id} className={cls}>{body}</div>
  );
}
