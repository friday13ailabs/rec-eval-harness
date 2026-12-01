/** Case-, punctuation- and diacritic-insensitive title key. */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * Exact match on the normalized form. Deliberately NOT substring matching:
 * "Heat" must not match "Heathers", and a recommender must not score by
 * emitting a long string that happens to contain a holdout title.
 */
export function titlesMatch(a: string, b: string): boolean {
  return normalizeTitle(a) === normalizeTitle(b)
}
