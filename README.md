# rec-eval-harness

A small, dependency-free harness for evaluating taste-based recommenders, LLM-backed or not.
Extracted from the evaluation approach I use for a movie and TV recommendation product; this repo
contains **only synthetic data** and none of that product's code.

![How an evaluation run flows: person, golden set, recommender, verify and match checks, score, leaderboard, developer who updates the recommender and runs again](docs/rec-eval-flow.gif)

The same flow as an [MP4](docs/rec-eval-flow.mp4). The profile and titles in the animation are
illustrative; the control and baseline scores come from the run in `results/`.

## What it measures

For each taste profile, the recommender sees the "taste" titles and must return 8 titles. Held-out
favorites it never saw are the ground truth.

- **recall**: share of held-out favorites the recommender re-discovers.
- **verified**: share of recommendations that resolve to a real catalog entry. This catches a
  prompt that "improves" by inventing plausible titles. The catalog is local here; swap
  `makeResolver` for a call to a real title database.
- **score** = 0.7 × recall + 0.3 × verified.
- **Control**: `control:popular` ignores taste and returns the most popular titles. A metric that
  cannot rank a real recommender above it is not measuring taste fit, so the leaderboard prints a
  warning if anything fails to beat it.
- **Comparability**: results carry a hash of the golden set; a changed benchmark never mixes with
  old runs. Leaderboard rows show mean, sample SD and n, since LLM runs are stochastic.

## Run it

Node 24+ (runs TypeScript directly, no install, no dependencies).

```bash
npm test          # 12 tests
npm run eval      # control + genre-affinity baseline, writes results/leaderboard.md
```

To score an LLM through any OpenAI-compatible endpoint (not exercised in CI; untested against a
live API in this repo, only the response parsing is tested):

```bash
LLM_API_KEY=... LLM_BASE_URL=https://api.openai.com/v1 npm run eval -- --model=<model-id> --reps=5
```

## Current output (synthetic set)

| Recommender | Mean score | Recall | Verified |
|---|---|---|---|
| baseline:genre-affinity | 0.86 | 0.80 | 1 |
| control:popular | 0.39 | 0.13 | 1 |

## Limits, stated plainly

- 3 invented profiles, 15 held-out titles, 70 catalog titles. Scores rank recommenders; they are
  not a claim about quality in general.
- Recall rewards re-finding known favorites, a proxy for taste fit and not for novelty.
- The genre baseline scores high because the synthetic profiles are genre-coherent. Real
  libraries are messier; the value here is the method and the guards, not the numbers.
- Title matching is exact on a normalized form, not fuzzy.

## Layout

```
src/metrics.ts       scoring, aggregation, control check, golden-set hash
src/catalog.ts       resolver (anti-hallucination)
src/recommenders.ts  popularity control, genre-affinity baseline
src/llm.ts           prompt variants, OpenAI-compatible adapter, response parser
src/cli.ts           runner and leaderboard
data/                synthetic catalog and golden profiles
test/                node:test suite
```

MIT licensed.
