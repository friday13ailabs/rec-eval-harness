import { readFileSync } from "node:fs"
import type { CatalogEntry, Rec } from "./types.ts"
import { normalizeTitle } from "./normalize.ts"

export function loadCatalog(path: string): CatalogEntry[] {
  return JSON.parse(readFileSync(path, "utf8")) as CatalogEntry[]
}

/**
 * Anti-hallucination check. A recommendation is "verified" if it resolves to a
 * real catalog entry. The catalog is a local stand-in for an external title
 * database (TMDB in the original setup); swap this function for an API lookup
 * and nothing else changes. A year, when given, must be within one year.
 */
export function makeResolver(catalog: readonly CatalogEntry[]): (rec: Rec) => boolean {
  const byKey = new Map<string, CatalogEntry[]>()
  for (const e of catalog) {
    const k = normalizeTitle(e.title)
    byKey.set(k, [...(byKey.get(k) ?? []), e])
  }
  return (rec) => {
    const hits = byKey.get(normalizeTitle(rec.title)) ?? []
    return hits.some(
      (e) =>
        (rec.type === undefined || rec.type === e.type) &&
        (rec.year === undefined || Math.abs(rec.year - e.year) <= 1),
    )
  }
}
