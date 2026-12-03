import type { Problem } from "./types";

// "Seen before?": past problems that share words with this one (title first,
// then the solution), so dad's earlier fix shows up next to a new problem.

const STOP = new Set(
  "the and with for that this ada yang dan ini itu dia tak tidak lagi pun dah sudah juga dekat pada untuk dari daripada kena buat".split(" "),
);

export const words = (text: string) =>
  [...new Set(text.toLowerCase().normalize("NFKD").split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)))];

export function similarProblems(text: string, problems: Problem[], skipId?: string, limit = 3) {
  const mine = words(text);
  if (mine.length === 0) return [];
  return problems
    .filter((p) => p.id !== skipId)
    .map((p) => {
      const title = words(p.title);
      const rest = words(p.solution ?? "");
      const score = mine.reduce((s, w) => s + (title.includes(w) ? 2 : rest.includes(w) ? 1 : 0), 0);
      return { problem: p, score };
    })
    .filter((x) => x.score >= 2)
    .sort((a, z) => z.score - a.score || z.problem.foundOn.localeCompare(a.problem.foundOn))
    .slice(0, limit)
    .map((x) => x.problem);
}
