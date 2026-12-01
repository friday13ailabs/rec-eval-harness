import { appendFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { loadCatalog, makeResolver } from "./catalog.ts"
import { aggregate, evaluate, failsControl, goldenId } from "./metrics.ts"
import { genreAffinity, popularControl } from "./recommenders.ts"
import { VARIANTS, llmRecommender } from "./llm.ts"
import type { Golden, Recommender, RunResult } from "./types.ts"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const RESULTS = join(ROOT, "results", "results.jsonl")
const BOARD = join(ROOT, "results", "leaderboard.md")
const CONTROL = "control:popular"

function arg(name: string): string | undefined {
  return process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
}

function leaderboard(runs: readonly RunResult[], id: string): string {
  const rows = aggregate(runs)
  const failed = failsControl(rows, CONTROL)
  return [
    "# Leaderboard",
    "",
    `Golden set \`${id}\`. score = 0.7*recall + 0.3*verified. SD is the sample SD across runs.`,
    failed.length ? `\n**Warning:** did not beat \`${CONTROL}\`: ${failed.join(", ")}. Do not trust this table.\n` : "",
    "| Rank | Recommender | Mean | SD | n | Recall | Verified |",
    "|---|---|---|---|---|---|---|",
    ...rows.map((r, i) => `| ${i + 1} | ${r.recommender} | **${r.mean}** | ${r.sd} | ${r.n} | ${r.meanRecall} | ${r.meanVerified} |`),
    "",
  ].join("\n")
}

async function main(): Promise<void> {
  const golden = JSON.parse(readFileSync(join(ROOT, "data", "golden.json"), "utf8")) as Golden
  const catalog = loadCatalog(join(ROOT, "data", "catalog.json"))
  const isReal = makeResolver(catalog)
  const id = goldenId(golden)
  const reps = Math.max(1, Number(arg("reps") ?? 1) || 1)

  const recommenders: [string, Recommender][] = [
    [CONTROL, popularControl(catalog)],
    ["baseline:genre-affinity", genreAffinity(catalog)],
  ]
  const model = arg("model")
  if (model) {
    const apiKey = process.env.LLM_API_KEY
    if (!apiKey) throw new Error("LLM_API_KEY is not set (see README)")
    const baseUrl = process.env.LLM_BASE_URL ?? "https://api.openai.com/v1"
    for (const v of VARIANTS) recommenders.push([`llm:${model}:${v.name}`, llmRecommender({ baseUrl, apiKey, model }, v)])
  }

  mkdirSync(dirname(RESULTS), { recursive: true })
  for (let rep = 0; rep < reps; rep++) {
    for (const [name, rec] of recommenders) {
      try {
        const r = await evaluate(name, rec, golden, isReal)
        appendFileSync(RESULTS, JSON.stringify(r) + "\n")
        console.log(`${name.padEnd(40)} score=${r.score} recall=${r.recall} verified=${r.verified}`)
      } catch (e) {
        console.error(`${name}: FAILED ${e instanceof Error ? e.message : e}`)
      }
    }
  }

  const runs = existsSync(RESULTS)
    ? readFileSync(RESULTS, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as RunResult).filter((r) => r.goldenId === id)
    : []
  writeFileSync(BOARD, leaderboard(runs, id))
  console.log(`\nleaderboard -> results/leaderboard.md (${runs.length} runs on golden ${id})`)
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
