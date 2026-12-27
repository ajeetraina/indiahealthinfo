# Regional-content draft pipeline

> **Changed 2026-12-26 (SEO/GEO audit, Milestone 1).** The daily auto-publish
> cron is **paused**. The workflow now runs only on demand and opens a **draft
> pull request** for human editorial review. Nothing reaches `main`, or the
> live site, until a person reviews and merges it. See
> `docs/seo-geo-audit-2026-12-26.md` for the reasons (scaled templated content
> on a YMYL site, and no human approval).

## What it does

When run from **Actions → Draft regional content → Run workflow**:

1. Picks the next unused **country × treatment** combination(s). The default is
   **1 per run**; `guides_per_run` changes it.
2. Asks **OpenAI** to draft an educational guide in the house style. Every
   citation is filtered against a fixed allowlist of official sources, so the
   model cannot introduce invented links.
3. Marks the draft `aiAssisted: true` and `review: {status: "not-reviewed"}`.
   The page says the guide was drafted with AI assistance and is "Not yet
   medically reviewed".
4. Runs `tsc` + `next build`.
5. Runs `scripts/check-references.mjs` on the new slugs. This checks only that
   each link resolves, not that it supports the text.
6. Pushes a `content/draft-<date>-<run>` branch and opens a **draft PR** whose
   body contains a reviewer checklist and the reference report.

A human editor must confirm that the draft adds country-specific value, checks
the medical claims against the sources, and then merges. Merging deploys.

**One-time setting needed:** *Settings → Actions → General → Workflow
permissions → "Allow GitHub Actions to create and approve pull requests"*.
Without it, the branch is pushed but the PR step fails, and the log prints a
link to open the PR by hand.

## Medical review status

`lib/review.ts` holds the `reviewers` registry, which is empty until a real
reviewer has been verified. A guide shows "Medically reviewed by …" only when
`review` is `{status: "reviewed", reviewer: "<key>", date: "YYYY-MM-DD"}` and
`<key>` exists in the registry. An unknown reviewer key fails the build. An
optional `updated: "YYYY-MM-DD"` field sets the visible update date and
`dateModified`.

## Check references locally

```bash
npm run content:check-refs -- <slug> [<slug> ...]   # or --all; add --strict to exit 1 on failures
```

## Files

| File | Role |
| --- | --- |
| `scripts/generate-daily-content.mjs` | Generator (rotation, OpenAI call, validation, SVG) |
| `content/daily-guides.json` | Accumulating data store (one entry per day) |
| `lib/daily-guides.ts` | Types the JSON and exports `dailyGuides` |
| `lib/content.ts` | Spreads `dailyGuides` into the site's `guides` array |
| `.github/workflows/daily-content.yml` | Manual trigger → draft PR (cron paused) |
| `scripts/check-references.mjs` | Link check for draft references |
| `lib/review.ts` | Verified medical reviewer registry + review status |

## One-time setup

1. Add the repo secret **`OPENAI_API_KEY`**
   (`Settings → Secrets and variables → Actions → New repository secret`).
2. Enable *"Allow GitHub Actions to create and approve pull requests"* (see above).
3. Run it from **Actions → Draft regional content → Run workflow**.

Optional: change the model by editing `OPENAI_MODEL` in the workflow
(default `gpt-4o`). Do not re-add a `schedule:` trigger unless drafts still go
through PR review.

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
