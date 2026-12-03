import { getMember } from "@/lib/auth";
import { csvResponse } from "@/lib/csv";
import { getProblems, getToday } from "@/lib/data";

export async function GET() {
  if (!(await getMember())) return new Response("Please log in", { status: 401 });
  const [today, problems] = await Promise.all([getToday(), getProblems()]);
  return csvResponse(
    `kebun-cili-problems-${today}.csv`,
    ["Date", "What's wrong", "Solution", "Photos"],
    [...problems].reverse().map((p) => [p.foundOn, p.title, p.solution, p.photos.length]),
  );
}
