import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { loadCatalog, makeResolver } from "../src/catalog.ts"
import { aggregate, combine, evaluate, failsControl, goldenId } from "../src/metrics.ts"
import { genreAffinity, popularControl } from "../src/recommenders.ts"
import { parseRecs } from "../src/llm.ts"
import { normalizeTitle, titlesMatch } from "../src/normalize.ts"
import type { Golden } from "../src/types.ts"

const golden = JSON.parse(readFileSync(new URL("../data/golden.json", import.meta.url), "utf8")) as Golden
const catalog = loadCatalog(new URL("../data/catalog.json", import.meta.url).pathname)
const isReal = makeResolver(catalog)
const fixedNow = () => new Date("2026-01-01T00:00:00Z")

test("golden set: every title is in the catalog and taste/holdout never overlap", () => {
  for (const p of golden.profiles) {
    for (const t of [...p.taste, ...p.holdout]) assert.ok(isReal({ title: t }), `${t} missing from catalog`)
    const taste = new Set(p.taste.map(normalizeTitle))
    for (const h of p.holdout) assert.ok(!taste.has(normalizeTitle(h)), `${h} leaks into taste`)
  }
})

test("title matching is exact on the normalized form, not substring", () => {
  assert.ok(titlesMatch("Amélie", "amelie"))
  assert.ok(titlesMatch("Spider-Man: Into the Spider-Verse", "spider man into the spider verse"))
  assert.ok(!titlesMatch("Heat", "Heathers"))
})

test("score weights recall 0.7 and verified 0.3", () => {
  assert.equal(combine(1, 0), 0.7)
  assert.ok(Math.abs(combine(0, 1) - 0.3) < 1e-9)
})

test("a hallucinated title lowers verified but not recall", async () => {
  const rec = () => [{ title: "Interstellar" }, { title: "The Quantum Orchard" }]
  const r = await evaluate("t", rec, { profiles: [golden.profiles[0]] }, isReal, fixedNow)
  assert.equal(r.verified, 0.5)
  assert.equal(r.recall, 0.2)
})

test("year and type must agree with the catalog entry", () => {
  assert.ok(isReal({ title: "Interstellar", type: "movie", year: 2014 }))
  assert.ok(!isReal({ title: "Interstellar", type: "tv" }))
  assert.ok(!isReal({ title: "Interstellar", year: 1999 }))
})

test("evaluation is deterministic for deterministic recommenders", async () => {
  const a = await evaluate("g", genreAffinity(catalog), golden, isReal, fixedNow)
  const b = await evaluate("g", genreAffinity(catalog), golden, isReal, fixedNow)
  assert.deepEqual(a, b)
})

test("genre-affinity beats the popularity control, and all its recs are real", async () => {
  const control = await evaluate("control", popularControl(catalog), golden, isReal, fixedNow)
  const base = await evaluate("genre", genreAffinity(catalog), golden, isReal, fixedNow)
  assert.ok(base.score > control.score, `${base.score} <= ${control.score}`)
  assert.equal(base.verified, 1)
  assert.deepEqual(failsControl(aggregate([control, base]), "control"), [])
})

test("sanity check flags a recommender that does not beat the control", async () => {
  const control = await evaluate("control", popularControl(catalog), golden, isReal, fixedNow)
  const same = await evaluate("copy", popularControl(catalog), golden, isReal, fixedNow)
  assert.deepEqual(failsControl(aggregate([control, same]), "control"), ["copy"])
})

test("recommenders never return a title from the taste signal", () => {
  for (const p of golden.profiles) {
    const seen = new Set(p.taste.map(normalizeTitle))
    for (const r of genreAffinity(catalog)(p.taste, 12)) assert.ok(!seen.has(normalizeTitle(r.title)))
  }
})

test("golden id changes when the benchmark changes", () => {
  const changed: Golden = { profiles: [{ ...golden.profiles[0], holdout: ["Dark"] }] }
  assert.notEqual(goldenId(golden), goldenId(changed))
})

test("aggregate computes mean and sample SD", () => {
  const mk = (score: number) => ({ recommender: "x", score, recall: 0, verified: 0 }) as never
  const [row] = aggregate([mk(0.4), mk(0.6)])
  assert.equal(row.mean, 0.5)
  assert.equal(row.sd, 0.141)
})

test("parseRecs tolerates fences and rejects junk", () => {
  const ok = parseRecs('```json\n[{"title":"Dark","type":"tv","year":2017}]\n```')
  assert.deepEqual(ok, [{ title: "Dark", type: "tv", year: 2017 }])
  assert.equal(parseRecs("no json here"), null)
  assert.equal(parseRecs("[1,2,3]"), null)
})
