# IndiaHealthInfo — SEO & GEO audit (2026-12-26)

Scope: the repo on `main` (commit 677773f) and the live site at https://indiahealthinfo.com.
Method: read the source code; used curl on the live HTML, robots.txt and sitemap; sent requests with crawler user-agent strings; compared templated guides by hand.

## What is already sound
- Pages are statically exported (`output: "export"`, `trailingSlash: true`), so all article content is in crawlable HTML. Cloudflare Pages serves it, and Pages Functions are used only for `/admin` and `/api/admin`.
- URLs consistently end in a trailing slash. Requests without one get a 308 redirect to the slashed URL, and unknown paths return a real 404.
- robots.txt is `User-agent: * / Allow: /` and lists the sitemap.
- Requests sent with Googlebot, OAI-SearchBot, PerplexityBot and GPTBot user-agent strings all got HTTP 200. These requests came from a non-crawler IP, so Cloudflare's verified-bot rules were not tested. That still needs a check in the Cloudflare dashboard.
- Every page except `/cosmetic/` declares a canonical URL.
- The root layout outputs Organization and WebSite JSON-LD. Each guide outputs Article, BreadcrumbList and, when it has FAQs, FAQPage.
- `/community/` is set to `noindex` and is clearly labelled as fictional examples, which meets the disclosure constraint.
- The analytics dashboard (PostHog via Pages Functions) refuses to show invented metrics when it is not configured.

## Findings, by priority

### P0 — risk to the whole domain
1. **Mass-produced country × treatment pipeline.** `scripts/generate-daily-content.mjs` combines 14 countries with 20 treatments (280 combinations). `daily-content.yml` runs daily at 4 guides per run and **pushes straight to `main` with no human approval**. The 4 live examples (about 400 words each) share an identical H2 structure, sources block and related links, and mostly differ only in the country name. They name no author or reviewer, and their medical claims go unchecked. This conflicts directly with two of the brief's constraints: "do not create mass-produced combinations" and "require human approval". It is also the pattern most likely to trip Google's scaled-content-abuse and helpful-content signals for a YMYL (health) site. **Recommendation:** pause the cron now, and rebuild the pipeline so it produces draft PRs (Milestone 1).
2. **No named authors or medical reviewers on most YMYL content.** Only 2 guides (Dr. Shruti Srivastava) have a byline. Every other guide says "Editorial review required before relying on time-sensitive requirements", which tells readers and raters that nobody has reviewed it. Reviewer profiles must be real people with credentials you can verify. I cannot create them; you need to supply them.

### P1 — duplication and cannibalisation
3. Five pairs of near-duplicate guides target the same intent:
   - `cardiac-care-india` ↔ `cardiac-care-in-india-for-uk-patients`
   - `cancer-care-india` ↔ `cancer-care-in-india-for-uk-patients`
   - `cosmetic-surgery-india` ↔ `cosmetic-surgery-india-us-patients`
   - `knee-hip-replacement-india` ↔ `knee-replacement-in-india-for-nigeria-patients`
   - `hospital-bills-hidden-costs-india` ↔ `understanding-hospital-bills-india`

   Fix: pick one primary page per intent. Merge any unique material into it, then either point the other page's canonical at it or 301-redirect the other page. Each redirect needs your approval.
4. `/blog/` and `/guides/` list the same `guides` array, so two hub pages compete with each other. Fix: make them distinct (blog for dated news, guides for evergreen content), or point one's canonical at the other.

### P1 — architecture and internal links
5. **Hubs are thin.** `/treatments/`, `/cities/` and `/countries/` are 1–3 KB of cards. Every treatment card links to the same URL, `/guides/choosing-hospital-india/`. On the homepage, all 6 specialty cards go to `/treatments/` and all 6 city cards go to `/cities/`. Search engines therefore have no landing page per treatment, country or city. The homepage even says "Country-specific editorial guides are being developed."
6. **Orphan and missing pages.**
   - `/cosmetic/` has no canonical, is not in the sitemap and is not linked from navigation.
   - `/community/` is linked from navigation but correctly left out of the sitemap.
   - The sections the brief asks for (Treatment Costs, Hospitals, Research & Data, Tools) do not exist yet.
7. **No visible breadcrumbs.** BreadcrumbList JSON-LD exists, but no breadcrumb UI is rendered. Every guide shows the same 3 hard-coded related links, and there are no contextual links inside the body text.

### P2 — metadata and structured data
8. **Homepage.** The title is "Medical Travel to India: Treatment, Visa & City Guides", which is acceptable. The H1, "Explore healthcare in India, with clarity.", contains no topical keyword. The meta description ("Independent healthcare travel information…") never says "medical tourism".
9. **Sitemap.** No `lastmod` is set; give each URL its real publication or update date. Every entry has `changefreq: monthly`, which crawlers ignore.
10. **Schema gaps.**
    - No `MedicalWebPage`, and no `reviewedBy` or `lastReviewed`.
    - `Person` appears only inline.
    - `dateModified` is always set to `datePublished`.
    - Organization has no `sameAs`, contact point or `publishingPrinciples`; it should link to `/editorial-policy/`.
11. **Dates.** Pages show no fact-check date and no corrections log, and there is no `/corrections/` page.
12. **Discovery files.** There is no `llms.txt`. It is optional and not a ranking factor, but cheap to generate from `guides`.

### P2 — GEO (being cited in AI answers)
13. Guides have no opening "key facts" or TL;DR block, and few comparison tables (only the antibiotics guide has one). Primary-source references are inconsistent: many guides list 0–3 sources and almost no inline citations. AI answer engines tend to cite concise, self-contained, sourced statements, so all three gaps matter.

### P3 — analytics
14. `docs/ANALYTICS.md` itself says that the AI-bot, search-engine-attribution and newly-published modules are scaffolds. Search Console is not connected, and there is no detection of AI referrers (chatgpt.com, perplexity.ai, gemini.google.com, copilot.microsoft.com). Content freshness and editorial status are not tracked anywhere.

### Not yet measured
- Mobile Core Web Vitals and a Lighthouse run. I will run Lighthouse CI locally in Milestone 2.
- Cloudflare Bot Fight Mode and "Block AI bots" settings. These are dashboard settings; please check them, or give me API access.
- Indexed versus non-indexed counts, which need Search Console access.

## Proposed milestones (each one is its own PR with build, lint and checks)

| # | Milestone | Main changes | Verification |
|---|-----------|--------------|--------------|
| 1 | **Contain risk** | Pause the daily cron. Change the pipeline to open a draft PR per guide with a reference-check report. Add `reviewStatus`, `reviewedBy` and `lastReviewed` fields and show "Not yet medically reviewed" honestly. | Workflow dry run; no direct pushes to main |
| 2 | **Technical foundations** | Sitemap `lastmod`; canonical for `/cosmetic/`; visible breadcrumbs; Organization `sameAs` and `publishingPrinciples`; MedicalWebPage, `reviewedBy` and Person schema; corrections page; `llms.txt`; Lighthouse CI, pa11y, schema validation and link-check scripts in `build.yml` | Rich Results / validator output, Lighthouse and pa11y reports |
| 3 | **Deduplicate** | Merge the 5 near-duplicate pairs; 301-redirect via `public/_redirects` **after your approval of the list** | Redirect curl checks; no URL lost from the sitemap |
| 4 | **Homepage and hubs** | New homepage H1, title and description; homepage cards link to their exact pages; real `/treatments/<slug>/`, `/countries/<slug>/` (USA, Canada, UK, Nigeria, Bangladesh, Kenya, UAE, Nepal) and `/cities/<slug>/` pages. Each country page carries unique, sourced facts (visa route, its official travel advisory, insurance notes, flight and follow-up logistics). | Content uniqueness check (shingle overlap < 30%) |
| 5 | **New sections** | Treatment Costs (method and how to read estimates, no invented prices); Hospitals (how to verify, linking to NABH and JCI directories, no rankings); Research & Data (WHO, MoT, MoHFW, World Bank figures with citations) | Every number has a source URL and access date |
| 6 | **Tools (client-side, static)** | 1) Travel cost calculator using only user inputs, with assumptions shown; 2) Treatment cost comparison where the user enters quotes, with no prices of ours; 3) Accreditation explorer that links to official NABH/JCI search (no scraped data unless licensed); 4) Visa finder built from official e-Visa categories by nationality, with source links and a checked-on date; 5) Hospital estimate comparison (inclusions and exclusions checklist) | Unit tests; axe checks; no network calls |
| 7 | **Editorial pipeline** | Research → reference verifier (URL is live and the claim is supported) → draft → medical-claim checklist → required human approval (CODEOWNERS on `content/`) | Sample run produces a PR, not a publish |
| 8 | **Analytics** | AI-referrer classification; organic landing pages; country breakdown; Search Console API (needs a service account); indexed vs non-indexed; freshness and review-status panels sourced from the content files; internal-link opportunity report from the build | Dashboard shows "not connected" until credentials exist |

## Decisions needed from the owner
1. Approve pausing the daily auto-publish cron, and moving it to the draft-PR model.
2. Name the real medical reviewer(s), with registration or credentials that can be verified, or confirm that pages should display "not yet medically reviewed" until reviewers are available.
3. Approve the merge and redirect list in finding 3.
4. Grant Search Console access (service account JSON as a Cloudflare secret) for Milestone 8, and check the Cloudflare bot settings.
