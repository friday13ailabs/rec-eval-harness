import { createHash } from "node:crypto"
import type { Golden, Rec, Recommender, RunResult } from "./types.ts"
import { titlesMatch } from "./normalize.ts"

export const REC_COUNT = 8
/** score = 0.7 * recall + 0.3 * verified (same weighting as the original harness). */
export const RECALL_WEIGHT = 0.7

/** Content hash. Scores are only comparable within one golden id. */
export function goldenId(golden: Golden): string {
  return createHash("sha256").update(JSON.stringify(golden.profiles)).digest("hex").slice(0, 12)
}

export function combine(recall: number, verified: number): number {
  return RECALL_WEIGHT * recall + (1 - RECALL_WEIGHT) * verified
}

const round3 = (n: number): number => Number(n.toFixed(3))

export async function evaluate(
  name: string,
  recommend: Recommender,
  golden: Golden,
  isReal: (rec: Rec) => boolean,
  now: () => Date = () => new Date(),
): Promise<RunResult> {
  const byProfile: Record<string, number> = {}
  const matched: string[] = []
  const titles: string[] = []
  let verifiedCount = 0
  let recCount = 0
  let holdoutTotal = 0

  for (const profile of golden.profiles) {
    const recs = await recommend(profile.taste, REC_COUNT)
    const hits = profile.holdout.filter((h) => recs.some((r) => titlesMatch(r.title, h)))
    byProfile[profile.name] = round3(hits.length / profile.holdout.length)
    matched.push(...hits)
    holdoutTotal += profile.holdout.length
    for (const r of recs) {
      titles.push(r.title)
      recCount += 1
      if (isReal(r)) verifiedCount += 1
    }
  }

  const recall = holdoutTotal > 0 ? matched.length / holdoutTotal : 0
  const verified = recCount > 0 ? verifiedCount / recCount : 0
  return {
    ts: now().toISOString(),
    recommender: name,
    goldenId: goldenId(golden),
    recall: round3(recall),
    verified: round3(verified),
    score: round3(combine(recall, verified)),
    byProfile,
    matched,
    recs: titles,
  }
}

export interface Aggregate {
  readonly recommender: string
  readonly n: number
  readonly mean: number
  /** Sample standard deviation; 0 when n < 2. */
  readonly sd: number
  readonly meanRecall: number
  readonly meanVerified: number
}

export function aggregate(runs: readonly RunResult[]): Aggregate[] {
  const groups = new Map<string, RunResult[]>()
  for (const r of runs) groups.set(r.recommender, [...(groups.get(r.recommender) ?? []), r])
  const rows = [...groups.entries()].map(([recommender, rs]) => {
    const n = rs.length
    const mean = rs.reduce((a, r) => a + r.score, 0) / n
    const sd = n > 1 ? Math.sqrt(rs.reduce((a, r) => a + (r.score - mean) ** 2, 0) / (n - 1)) : 0
    return {
      recommender,
      n,
      mean: round3(mean),
      sd: round3(sd),
      meanRecall: round3(rs.reduce((a, r) => a + r.recall, 0) / n),
      meanVerified: round3(rs.reduce((a, r) => a + r.verified, 0) / n),
    }
  })
  return rows.sort((a, b) => b.mean - a.mean)
}

/**
 * The benchmark's sanity check: a metric that cannot rank a real recommender
 * above the unpersonalised control is not measuring taste fit, and any ordering
 * between real recommenders is noise. Returns names that fail to beat it.
 */
export function failsControl(rows: readonly Aggregate[], control: string): string[] {
  const c = rows.find((r) => r.recommender === control)
  if (!c) return []
  return rows.filter((r) => r.recommender !== control && r.mean <= c.mean).map((r) => r.recommender)
}
