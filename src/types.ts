export interface CatalogEntry {
  readonly title: string
  readonly type: "movie" | "tv"
  readonly year: number
  readonly genres: readonly string[]
  /** 1 = most popular. Used by the popularity control and as a tie-breaker. */
  readonly popularity: number
}

export interface Profile {
  readonly name: string
  readonly taste: readonly string[]
  readonly holdout: readonly string[]
}

export interface Golden {
  readonly note?: string
  readonly profiles: readonly Profile[]
}

export interface Rec {
  readonly title: string
  readonly type?: "movie" | "tv"
  readonly year?: number
}

/** A recommender maps a taste signal to `count` titles. May be async (LLM). */
export type Recommender = (taste: readonly string[], count: number) => Promise<Rec[]> | Rec[]

export interface RunResult {
  readonly ts: string
  readonly recommender: string
  readonly goldenId: string
  readonly recall: number
  readonly verified: number
  readonly score: number
  readonly byProfile: Readonly<Record<string, number>>
  readonly matched: readonly string[]
  readonly recs: readonly string[]
}
