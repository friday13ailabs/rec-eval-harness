import type { CatalogEntry, Recommender } from "./types.ts"
import { normalizeTitle } from "./normalize.ts"

/**
 * Unpersonalised control: the globally most popular titles, ignoring taste.
 * Every comparison must beat this, or the metric is not measuring taste fit.
 */
export function popularControl(catalog: readonly CatalogEntry[]): Recommender {
  const ranked = [...catalog].sort((a, b) => a.popularity - b.popularity)
  return (_taste, count) => ranked.slice(0, count).map(({ title, type, year }) => ({ title, type, year }))
}

/**
 * Non-LLM baseline: weight genres by how often they appear in the taste signal,
 * score unseen catalog titles by summed genre weight, break ties by popularity.
 */
export function genreAffinity(catalog: readonly CatalogEntry[]): Recommender {
  const byKey = new Map(catalog.map((e) => [normalizeTitle(e.title), e]))
  return (taste, count) => {
    const seen = new Set(taste.map(normalizeTitle))
    const weights = new Map<string, number>()
    for (const t of taste) {
      for (const g of byKey.get(normalizeTitle(t))?.genres ?? []) {
        weights.set(g, (weights.get(g) ?? 0) + 1)
      }
    }
    return catalog
      .filter((e) => !seen.has(normalizeTitle(e.title)))
      .map((e) => ({ e, s: e.genres.reduce((a, g) => a + (weights.get(g) ?? 0), 0) }))
      .sort((a, b) => b.s - a.s || a.e.popularity - b.e.popularity)
      .slice(0, count)
      .map(({ e }) => ({ title: e.title, type: e.type, year: e.year }))
  }
}
