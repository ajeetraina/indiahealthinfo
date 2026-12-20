# Daily regional-content pipeline

Publishes one new region-specific guide per day, fully automated.

## What it does

Each day a GitHub Actions cron job:

1. Picks the next unused **country × treatment** combination (deterministic
   rotation, skips anything already published).
   - Countries: UK, US, Canada, Bangladesh, Nepal, Nigeria
   - Treatments: cardiac, orthopaedic, cancer, fertility, dental, eye, cosmetic,
     neuro/spine, transplant, bariatric, hair, knee (12)
   - → 72 combinations (~2.5 months) before the matrix is exhausted.
2. Asks **OpenAI** to draft an educational guide in the house style
   (neutral, non-promotional, no prices/hospital names, verify-with-officials
   framing).
3. Validates the JSON and filters every citation against a fixed allowlist of
   official sources (Indian visa portal, NABH, CDC, WHO, the country's own
   government travel page) — the model **cannot** introduce invented links.
4. Appends the guide to `content/daily-guides.json` and renders a brand SVG to
   `public/blog/<slug>.svg`.
5. Runs `tsc` + `next build` to guarantee the site still compiles.
6. Commits and pushes to `main` → Cloudflare Pages auto-deploys.

The new guide appears at `/guides/<slug>/`, in the `/blog/` listing, and in the
sitemap automatically (all driven by the `guides` array in `lib/content.ts`).

## Files

| File | Role |
| --- | --- |
| `scripts/generate-daily-content.mjs` | Generator (rotation, OpenAI call, validation, SVG) |
| `content/daily-guides.json` | Accumulating data store (one entry per day) |
| `lib/daily-guides.ts` | Types the JSON and exports `dailyGuides` |
| `lib/content.ts` | Spreads `dailyGuides` into the site's `guides` array |
| `.github/workflows/daily-content.yml` | Daily cron (02:20 UTC) + manual trigger |

## One-time setup

1. Add the repo secret **`OPENAI_API_KEY`**
   (`Settings → Secrets and variables → Actions → New repository secret`).
2. That's it. The workflow also runs on-demand via **Actions → Daily regional
   content → Run workflow**.

Optional: change the model by editing `OPENAI_MODEL` in the workflow
(default `gpt-4o`), or the schedule via the `cron` line.

## Run it locally

```bash
# Real draft (needs a key in your shell):
OPENAI_API_KEY=sk-... npm run content:daily

# No API call — deterministic template content, for testing the plumbing:
node scripts/generate-daily-content.mjs --mock
```

Then `npm run build` and open `out/guides/<slug>/index.html`.

## Notes

- **Unreviewed content goes live.** By design the pipeline pushes straight to
  `main` with no human gate. To add review instead, change the workflow's final
  step to push a branch and `gh pr create` rather than committing to `main`.
- CI bot commits are **not** SSH-signed (that is a local-dev requirement); if
  `main` ever enforces signed commits via branch protection, the push step will
  need a signing key or an exemption for `github-actions[bot]`.
- When the 72-combination matrix is exhausted the script logs a message and
  makes no commit. Extend `COUNTRIES` / `TREATMENTS` in the script to add more.
