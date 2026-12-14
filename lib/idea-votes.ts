export const VOTE_CHOICES = ["Support", "Not yet", "Abstain"] as const;

export type VoteChoice = (typeof VOTE_CHOICES)[number];

export type VoteTally = {
  support: number;
  notYet: number;
  abstain: number;
};

const SUPPORT = new Set(["support", "yes", "y", "thumbs up", "thumb up", "thumbs-up", "thumbsup", "👍", "+1"]);
const NOT_YET = new Set(["not yet", "notyet", "oppose", "needs work", "not convinced", "no", "n", "👎"]);

export function emptyTally(): VoteTally {
  return { support: 0, notYet: 0, abstain: 0 };
}

/** Map stored labels, including older thumbs-up / oppose values, onto the three choices. */
export function normalizeVoteChoice(value: unknown): VoteChoice | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim().toLowerCase();
  if (!clean) return null;
  if (SUPPORT.has(clean)) return "Support";
  if (NOT_YET.has(clean)) return "Not yet";
  if (clean === "abstain") return "Abstain";
  return null;
}

export function addTally(tally: VoteTally, choice: VoteChoice, delta: number): VoteTally {
  const next = { ...tally };
  if (choice === "Support") next.support += delta;
  else if (choice === "Not yet") next.notYet += delta;
  else next.abstain += delta;
  return {
    support: Math.max(0, next.support),
    notYet: Math.max(0, next.notYet),
    abstain: Math.max(0, next.abstain),
  };
}

export function turnout(tally: VoteTally) {
  return tally.support + tally.notYet + tally.abstain;
}

export function splitTotal(tally: VoteTally) {
  return tally.support + tally.notYet;
}

export function turnoutLabel(tally: VoteTally) {
  const total = turnout(tally);
  if (total === 0) return "No one has weighed in";
  const head = total === 1 ? "1 weighed in" : `${total} weighed in`;
  if (tally.abstain <= 0) return head;
  const abstained = tally.abstain === 1 ? "1 abstain" : `${tally.abstain} abstains`;
  return `${head}, including ${abstained}`;
}

export function cleanReason(value: unknown): { ok: true; reason: string | null } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, reason: null };
  if (typeof value !== "string") return { ok: false, error: "Keep the note to 280 characters." };
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return { ok: true, reason: null };
  if ([...text].length > 280) return { ok: false, error: "Keep the note to 280 characters." };
  return { ok: true, reason: text };
}

/** Unique leader with at least two picks. Ties, including ties of 1, get no badge. */
export function topPickId(counts: Record<number, number> | undefined): number | null {
  if (!counts) return null;
  let bestId: number | null = null;
  let best = 0;
  let tied = false;
  for (const [key, count] of Object.entries(counts)) {
    if (!Number.isFinite(count) || count <= 0) continue;
    if (count > best) {
      best = count;
      bestId = Number(key);
      tied = false;
    } else if (count === best) {
      tied = true;
    }
  }
  if (tied || best < 2 || bestId == null) return null;
  return bestId;
}
