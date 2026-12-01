import type { Rec, Recommender } from "./types.ts"

export interface PromptVariant {
  readonly name: string
  readonly system: string
  readonly user: (taste: readonly string[], count: number) => string
}

const FORMAT =
  'Reply with ONLY a JSON array of objects: [{"title": string, "type": "movie"|"tv", "year": number}].'

/** Append-only: results history is keyed by these names. */
export const VARIANTS: readonly PromptVariant[] = [
  {
    name: "baseline-v1",
    system: `You are a film and TV recommender. ${FORMAT}`,
    user: (taste, count) =>
      `I liked: ${taste.join("; ")}.\nRecommend ${count} titles I have not listed. Real titles only.`,
  },
  {
    name: "taste-analysis-v1",
    system: `You are a film and TV recommender. First infer the common themes in the user's list, then pick titles that fit them. ${FORMAT}`,
    user: (taste, count) =>
      `I liked: ${taste.join("; ")}.\nRecommend ${count} titles I have not listed. Real titles only. No commentary.`,
  },
]

/** Pull the first JSON array out of a model reply; tolerate code fences and prose. */
export function parseRecs(text: string): Rec[] | null {
  const start = text.indexOf("[")
  const end = text.lastIndexOf("]")
  if (start < 0 || end <= start) return null
  try {
    const raw: unknown = JSON.parse(text.slice(start, end + 1))
    if (!Array.isArray(raw)) return null
    const recs: Rec[] = []
    for (const item of raw) {
      if (item && typeof item === "object" && typeof (item as { title?: unknown }).title === "string") {
        const o = item as { title: string; type?: unknown; year?: unknown }
        recs.push({
          title: o.title,
          type: o.type === "movie" || o.type === "tv" ? o.type : undefined,
          year: typeof o.year === "number" ? o.year : undefined,
        })
      }
    }
    return recs.length > 0 ? recs : null
  } catch {
    return null
  }
}

export interface LlmConfig {
  readonly baseUrl: string
  readonly apiKey: string
  readonly model: string
  readonly temperature?: number
}

/**
 * Any OpenAI-compatible /chat/completions endpoint. Throws on HTTP failure or an
 * unparseable reply so a broken model shows up as a failed run, not a zero score.
 */
export function llmRecommender(cfg: LlmConfig, variant: PromptVariant): Recommender {
  return async (taste, count) => {
    const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        temperature: cfg.temperature ?? 0.7,
        messages: [
          { role: "system", content: variant.system },
          { role: "user", content: variant.user(taste, count) },
        ],
      }),
    })
    if (!res.ok) throw new Error(`${cfg.model} HTTP ${res.status}`)
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const recs = parseRecs(data.choices?.[0]?.message?.content ?? "")
    if (!recs) throw new Error(`${cfg.model}/${variant.name}: unparseable response`)
    return recs
  }
}
