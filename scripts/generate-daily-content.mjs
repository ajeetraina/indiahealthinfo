#!/usr/bin/env node
/**
 * Daily regional-content pipeline for indiahealthinfo.
 *
 * Picks the next GUIDES_PER_RUN unused (country x treatment) combinations (spread
 * across different countries/treatments), asks OpenAI to draft each as
 * an educational guide in the house style, validates it, appends it to
 * content/daily-guides.json, and renders a 1200x630 brand SVG to
 * public/blog/<slug>.svg (fallback/brand card). It then generates editorial
 * photos with the OpenAI Images API (a hero plus up to two in-article images),
 * saved as public/blog/<slug>-hero.webp, <slug>-1.webp, <slug>-2.webp. The
 * GitHub Actions workflow opens a DRAFT pull request with the result; nothing
 * is published until a human editor reviews and merges it. Drafts are marked
 * aiAssisted and review.status "not-reviewed" (see lib/review.ts).
 *
 * Usage:
 *   OPENAI_API_KEY=sk-... node scripts/generate-daily-content.mjs
 *   node scripts/generate-daily-content.mjs --mock              # no API calls, no photos
 *   OPENAI_API_KEY=sk-... node scripts/generate-daily-content.mjs --backfill-images
 *       # add photos to existing guides (daily + hand-written) that don't have them yet;
 *       # BACKFILL_LIMIT (default 3) caps how many guides are processed per run
 *
 * Env:
 *   OPENAI_API_KEY       required unless --mock
 *   OPENAI_MODEL         default "gpt-4o"
 *   OPENAI_IMAGE_MODEL   optional; by default the best image model the key can
 *                        access is chosen (newest gpt-image-*, else dall-e-3)
 *   IMAGE_QUALITY        low | medium | high (default "medium"; gpt-image only)
 *   GUIDES_PER_RUN       new guide drafts per run (default 1)
 */
import {readFileSync, writeFileSync, existsSync, readdirSync, mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_FILE = join(ROOT, "content", "daily-guides.json");
// Photos for the hand-written guides in lib/*.ts, keyed by slug:
// {"<slug>": {"image": {src, alt}, "sections": {"<section index>": {src, alt}}}}
const LIBRARY_IMAGES_FILE = join(ROOT, "content", "guide-images.json");
const LIB_DIR = join(ROOT, "lib");
const BLOG_DIR = join(ROOT, "public", "blog");
const MOCK = process.argv.includes("--mock");
const BACKFILL = process.argv.includes("--backfill-images");
const MODEL = process.env.OPENAI_MODEL || "gpt-4o";
let IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "";
const IMAGE_QUALITY = process.env.IMAGE_QUALITY || "medium";
const INLINE_IMAGES = 2;

// --- Region x treatment matrix -------------------------------------------------
// `sources` on each entry are the only URLs the model may cite; the output is
// filtered against this allowlist so no invented links can reach production.
const CORE_SOURCES = [
  ["Indian Visa Online — official portal", "https://indianvisaonline.gov.in/"],
  ["Indian Visa Online — e-Visa information", "https://indianvisaonline.gov.in/evisa/tvoa.html"],
  ["National Accreditation Board for Hospitals & Healthcare Providers (NABH)", "https://nabh.co/"],
  ["CDC — Medical Tourism", "https://wwwnc.cdc.gov/travel/page/medical-tourism"],
  ["CDC — Travelers' Health: India", "https://wwwnc.cdc.gov/travel/destinations/traveler/none/india"],
  ["World Health Organization", "https://www.who.int/"],
];

const COUNTRIES = [
  {slug: "uk", name: "the United Kingdom", adj: "UK", sources: [
    ["UK Government — Foreign travel advice: India", "https://www.gov.uk/foreign-travel-advice/india"],
  ]},
  {slug: "usa", name: "the United States", adj: "US", sources: [
    ["U.S. Department of State — India travel information", "https://travel.state.gov/content/travel/en/international-travel/International-Travel-Country-Information-Pages/India.html"],
    ["Medicare.gov — Travel outside the U.S.", "https://www.medicare.gov/coverage/travel-outside-the-u.s."],
  ]},
  {slug: "canada", name: "Canada", adj: "Canadian", sources: [
    ["Government of Canada — Travel advice: India", "https://travel.gc.ca/destinations/india"],
  ]},
  {slug: "bangladesh", name: "Bangladesh", adj: "Bangladeshi", sources: []},
  {slug: "nepal", name: "Nepal", adj: "Nepali", sources: []},
  {slug: "nigeria", name: "Nigeria", adj: "Nigerian", sources: []},
  {slug: "australia", name: "Australia", adj: "Australian", sources: [
    ["Smartraveller (Australian Government) — India", "https://www.smartraveller.gov.au/destinations/asia/india"],
  ]},
  {slug: "uae", name: "the United Arab Emirates", adj: "UAE", sources: []},
  {slug: "oman", name: "Oman", adj: "Omani", sources: []},
  {slug: "kenya", name: "Kenya", adj: "Kenyan", sources: []},
  {slug: "tanzania", name: "Tanzania", adj: "Tanzanian", sources: []},
  {slug: "iraq", name: "Iraq", adj: "Iraqi", sources: []},
  {slug: "sri-lanka", name: "Sri Lanka", adj: "Sri Lankan", sources: []},
  {slug: "maldives", name: "the Maldives", adj: "Maldivian", sources: []},
];

const TREATMENTS = [
  {slug: "cardiac-care", label: "Cardiac care"},
  {slug: "orthopaedic-care", label: "Orthopaedic care"},
  {slug: "cancer-care", label: "Cancer care"},
  {slug: "fertility-care", label: "Fertility care"},
  {slug: "dental-care", label: "Dental care"},
  {slug: "eye-care", label: "Eye care"},
  {slug: "cosmetic-surgery", label: "Cosmetic surgery"},
  {slug: "neurosurgery", label: "Neurosurgery and spine care"},
  {slug: "organ-transplant", label: "Organ transplant care"},
  {slug: "bariatric-surgery", label: "Bariatric (weight-loss) surgery"},
  {slug: "hair-transplant", label: "Hair transplant"},
  {slug: "knee-replacement", label: "Knee replacement surgery"},
  {slug: "hip-replacement", label: "Hip replacement surgery"},
  {slug: "kidney-transplant", label: "Kidney transplant"},
  {slug: "liver-transplant", label: "Liver transplant"},
  {slug: "bone-marrow-transplant", label: "Bone marrow transplant"},
  {slug: "urology", label: "Urology care"},
  {slug: "gastroenterology", label: "Gastroenterology and liver care"},
  {slug: "paediatric-heart-surgery", label: "Paediatric heart surgery"},
  {slug: "robotic-surgery", label: "Robotic surgery"},
];

// Related guides that always exist in the library.
const RELATED = ["medical-travel-checklist", "choosing-hospital-india", "treatment-cost-estimate-india"];

// --- Helpers -------------------------------------------------------------------
function todayISO() {
  // Workflows set no clock override; use real UTC date. Local --mock runs too.
  return new Date().toISOString().slice(0, 10);
}

function dayNumber() {
  return Math.floor(Date.now() / 86_400_000);
}

function collectExistingSlugs() {
  const slugs = new Set();
  for (const f of readdirSync(LIB_DIR)) {
    if (!f.endsWith(".ts")) continue;
    const txt = readFileSync(join(LIB_DIR, f), "utf8");
    for (const m of txt.matchAll(/slug:"([^"]+)"/g)) slugs.add(m[1]);
  }
  for (const g of loadData()) slugs.add(g.slug);
  return slugs;
}

function loadData() {
  if (!existsSync(DATA_FILE)) return [];
  const txt = readFileSync(DATA_FILE, "utf8").trim();
  return txt ? JSON.parse(txt) : [];
}

function xmlEscape(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildSvg(treatmentLabel, countryAdj) {
  const headline = xmlEscape(treatmentLabel.toUpperCase());
  const subtitle = xmlEscape(`For ${countryAdj} patients`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#082e57"/><stop offset="1" stop-color="#447e9e"/></linearGradient></defs><rect width="1200" height="630" fill="url(#bg)"/><circle cx="980" cy="70" r="275" fill="#fff" opacity=".055"/><circle cx="1010" cy="520" r="255" fill="#fff" opacity=".055"/><path d="M0 530q270-100 550 0t650-25v125H0" fill="#fff" opacity=".07"/><text x="80" y="125" fill="#a8dcef" font-size="24" font-weight="700" font-family="Arial,sans-serif" letter-spacing="4">INDIAHEALTHINFO</text><rect x="80" y="168" width="66" height="6" rx="3" fill="#f0ad76"/><text x="80" y="285" fill="#fff" font-size="46" font-weight="700" font-family="Arial,sans-serif">${headline}</text><text x="80" y="342" fill="#d3e8f3" font-size="29" font-family="Arial,sans-serif">${subtitle}</text><text x="80" y="540" fill="#c3e0ee" font-size="21" font-family="Arial,sans-serif">Independent healthcare travel information</text><circle cx='845' cy='345' r='162' fill='#fff' opacity='.95'/><path d='M753 358h53l27-62 37 116 27-54h57' stroke='#168e8c' stroke-width='15' fill='none' stroke-linejoin='round' stroke-linecap='round'/><path d='M802 230q43-32 86 0' stroke='#f0ad76' stroke-width='13' fill='none' stroke-linecap='round'/></svg>`;
}

// --- OpenAI --------------------------------------------------------------------
async function draftWithOpenAI(country, treatment, allowedSources) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set (use --mock to run without it).");

  const system = [
    "You are an editor for IndiaHealthInfo, an independent, non-promotional information service for international patients considering healthcare travel to India.",
    "House style: careful, neutral, educational. Never guarantee outcomes, quote prices, name specific hospitals/doctors, or claim India is 'better' or 'cheaper'. Always frame medical, visa and insurance matters as things the reader must verify with qualified professionals and official sources. Use British-neutral English. No marketing language, no emojis.",
    "You must return STRICT JSON only, matching the requested schema. Do not invent citations: use ONLY the provided sources, copied verbatim.",
  ].join(" ");

  const sourceList = allowedSources.map(([n, u], i) => `${i + 1}. ${n} — ${u}`).join("\n");
  const user = `Write an educational guide titled around "${treatment.label} in India for ${country.name}".

Return JSON with exactly these keys:
{
  "title": string (<= 70 chars, specific, no clickbait),
  "summary": string (one sentence, <= 160 chars),
  "lead": [string, string]  (two short intro paragraphs),
  "sections": [ {"heading": string, "body": string} ]  (4 to 5 sections; each body 2-4 sentences),
  "faqs": [ [question, answer] ]  (3 to 4 pairs),
  "sourceIndexes": [number]  (indexes from the allowed-sources list below that you actually relied on; 3 to 5 of them)
}

Cover, in a way specific to ${country.adj} patients: deciding with a home clinician first, verifying the Indian provider/accreditation, visa and documentation to confirm via official sources, costs/insurance questions, and recovery/follow-up after returning to ${country.name}. Make the ${country.adj}-specific angle concrete (e.g. where that country's patients typically verify travel, insurance or follow-up), without inventing facts.

Allowed sources (cite only these, by index):
${sourceList}`;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {"Content-Type": "application/json", Authorization: `Bearer ${key}`},
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.5,
      response_format: {type: "json_object"},
      messages: [
        {role: "system", content: system},
        {role: "user", content: user},
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error("OpenAI returned no content.");
  return JSON.parse(content);
}

// --- Images --------------------------------------------------------------------
// Fixed style + safety frame wrapped around every scene the model proposes, so
// the look stays consistent and nothing graphic, branded or text-bearing ships.
const IMAGE_STYLE = [
  "Editorial documentary-style photograph for an independent healthcare information website.",
  "Realistic, natural light, warm and calm, reassuring, shallow depth of field, 35mm look, uncluttered composition.",
  "Strictly no text, letters, numbers, signage, logos, brand names or watermarks anywhere in the image.",
  "No blood, no open wounds, no surgery in progress, no needles or injections, no graphic or distressing medical detail.",
  "People are ordinary, non-famous adults depicted with dignity; respectful, non-stereotyped portrayal.",
].join(" ");

async function openAIChat(messages, {temperature = 0.5} = {}) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set (use --mock to run without it).");
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {"Content-Type": "application/json", Authorization: `Bearer ${key}`},
    body: JSON.stringify({model: MODEL, temperature, response_format: {type: "json_object"}, messages}),
  });
  if (!res.ok) throw new Error(`OpenAI API ${res.status}: ${await res.text()}`);
  const content = (await res.json()).choices?.[0]?.message?.content;
  if (!content) throw new Error("OpenAI returned no content.");
  return JSON.parse(content);
}

// Ask for scene descriptions + alt text tailored to the finished guide.
// Flatten any section shape used in lib/*.ts (body string/array, points, list, table, after).
function sectionText(s) {
  const parts = [];
  if (Array.isArray(s.body)) parts.push(...s.body); else if (s.body) parts.push(s.body);
  if (Array.isArray(s.points)) parts.push(...s.points.map(p => p.join(" ")));
  if (Array.isArray(s.list)) parts.push(...s.list);
  if (s.table?.rows) parts.push(...s.table.rows.map(r => r.join(" / ")));
  if (s.after) parts.push(s.after);
  return parts.join(" ").slice(0, 600);
}

async function briefImages(guide, audience) {
  const outline = guide.sections.map((s, i) => `${i}. ${s.heading}: ${sectionText(s)}`).join("\n");
  const raw = await openAIChat([
    {role: "system", content: "You are a photo editor for IndiaHealthInfo, a neutral, non-promotional information site for international patients considering healthcare travel to India. You commission calm, realistic editorial photographs. Return STRICT JSON only."},
    {role: "user", content: `Guide title: ${guide.title}
Summary: ${guide.summary}
Audience: ${audience}
Sections:
${outline}

Return JSON:
{
  "hero": {"scene": string, "alt": string},
  "sections": [ {"index": number, "scene": string, "alt": string} ]  (exactly ${INLINE_IMAGES}, for the ${INLINE_IMAGES} sections that benefit most from a picture; distinct indexes from the list above)
}

"scene": 1-3 sentences describing a realistic photograph: who is in it, where, what they are doing, the mood. Good subjects: a patient and companion talking with a clinician in a bright consultation room, someone reviewing printed medical records or a travel itinerary at home, a calm hospital corridor or recovery room in India, a physiotherapy session, packing for a trip, a video follow-up call after returning home, an Indian city street or airport arrival. Make the hero specific to the guide's topic. Never depict an operation in progress, blood, needles, a named or branded hospital, readable text, documents with legible writing, or national flags. Do not describe people by skin colour or stereotype; "an international patient", "a middle-aged couple" etc. is fine.
"alt": concise, literal alt text (<= 125 chars) describing the image for screen readers.`},
  ], {temperature: 0.7});

  const ok = b => b && isNonEmptyString(b.scene) && isNonEmptyString(b.alt);
  if (!ok(raw.hero)) throw new Error("Image brief missing hero");
  const seen = new Set();
  const sections = (Array.isArray(raw.sections) ? raw.sections : [])
    .filter(b => ok(b) && Number.isInteger(b.index) && b.index >= 0 && b.index < guide.sections.length && !seen.has(b.index) && seen.add(b.index))
    .slice(0, INLINE_IMAGES);
  return {hero: raw.hero, sections};
}

// Pick the best image model this API key can actually use.
async function resolveImageModel() {
  if (IMAGE_MODEL) return IMAGE_MODEL;
  const res = await fetch("https://api.openai.com/v1/models", {
    headers: {Authorization: `Bearer ${process.env.OPENAI_API_KEY}`},
  });
  if (!res.ok) throw new Error(`Models API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const ids = ((await res.json()).data || []).map(m => m.id);
  const imageIds = ids.filter(id => /^(gpt-image|dall-e)/.test(id));
  console.log(`  image models available to this key: ${imageIds.join(", ") || "(none)"}`);
  const ver = id => (id.match(/gpt-image-(\d+(?:\.\d+)?)/) || [, "0"])[1];
  const gpt = imageIds
    .filter(id => /^gpt-image-\d+(\.\d+)?$/.test(id)) // full models, not -mini or dated snapshots
    .sort((a, b) => parseFloat(ver(b)) - parseFloat(ver(a)));
  const pick = gpt[0] || (imageIds.includes("dall-e-3") ? "dall-e-3" : imageIds.find(id => id.startsWith("gpt-image")));
  if (!pick) throw new Error("No image generation model is available to this OpenAI key");
  IMAGE_MODEL = pick;
  return pick;
}

let sharpMod;
async function toWebp(buf) {
  if (sharpMod === undefined) {
    try { sharpMod = (await import("sharp")).default; } catch { sharpMod = null; }
  }
  if (!sharpMod) return null;
  return sharpMod(buf).resize({width: 1536, withoutEnlargement: true}).webp({quality: 78}).toBuffer();
}

// Writes <outBase>.webp (or .png if it can't be converted); returns the file name.
async function generateImage(scene, outBase) {
  const key = process.env.OPENAI_API_KEY;
  const model = await resolveImageModel();
  const dalle = model.startsWith("dall-e");
  const body = dalle
    ? {model, prompt: `${IMAGE_STYLE}\n\nScene: ${scene}`, size: "1792x1024", quality: "standard", style: "natural", response_format: "b64_json", n: 1}
    : {model, prompt: `${IMAGE_STYLE}\n\nScene: ${scene}`, size: "1536x1024", quality: IMAGE_QUALITY, output_format: "webp", output_compression: 78, n: 1};
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: {"Content-Type": "application/json", Authorization: `Bearer ${key}`},
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = new Error(`Images API ${res.status}: ${(await res.text()).slice(0, 300)}`);
        // 4xx other than rate limiting won't succeed on retry.
        if (res.status >= 400 && res.status < 500 && res.status !== 429) { err.fatal = true; }
        throw err;
      }
      const b64 = (await res.json()).data?.[0]?.b64_json;
      if (!b64) throw new Error("Images API returned no image data");
      let buf = Buffer.from(b64, "base64");
      let ext = dalle ? "png" : "webp";
      if (dalle) {
        const webp = await toWebp(buf);
        if (webp) { buf = webp; ext = "webp"; }
      }
      const file = `${outBase}.${ext}`;
      writeFileSync(join(BLOG_DIR, file), buf);
      return file;
    } catch (err) {
      lastErr = err;
      console.warn(`  image attempt ${attempt} failed: ${err.message}`);
      if (err.fatal) break;
      if (attempt < 3) await new Promise(r => setTimeout(r, 4000 * attempt));
    }
  }
  throw lastErr;
}

// Generates a hero + inline photos for a guide. Never throws; returns
// {image?, sections: {index: img}, made}. Missing photos fall back to the SVG.
async function makeImages(guide, audience) {
  const out = {image: undefined, sections: {}, made: 0};
  let brief;
  try {
    brief = await briefImages(guide, audience);
  } catch (err) {
    console.log(`::warning::Image brief failed for ${guide.slug}: ${err.message}`);
    return out;
  }
  const jobs = [
    {scene: brief.hero.scene, alt: brief.hero.alt, base: `${guide.slug}-hero`, apply: img => (out.image = img)},
    ...brief.sections.map((b, n) => ({
      scene: b.scene, alt: b.alt, base: `${guide.slug}-${n + 1}`,
      apply: img => (out.sections[b.index] = img),
    })),
  ];
  for (const j of jobs) {
    try {
      const file = await generateImage(j.scene, j.base);
      console.log(`  [${guide.slug}] generated ${file} (${IMAGE_MODEL})`);
      j.apply({src: `/blog/${file}`, alt: j.alt.trim()});
      out.made++;
    } catch (err) {
      console.log(`::warning::Image ${j.base} failed: ${err.message}`);
      if (err.fatal || /image generation model/.test(err.message)) break; // same error would repeat for the rest
    }
  }
  return out;
}

// Daily guides store photos inline in content/daily-guides.json.
async function addImages(guide, countryName) {
  const r = await makeImages(guide, `patients from ${countryName}`);
  if (r.image) guide.image = r.image;
  for (const [i, img] of Object.entries(r.sections)) guide.sections[i].image = img;
  return r.made;
}

function countryNameForSlug(slug) {
  const c = COUNTRIES.find(c => slug.endsWith(`-for-${c.slug}-patients`));
  return c ? c.name : "outside India";
}

function loadLibraryImages() {
  return existsSync(LIBRARY_IMAGES_FILE) ? JSON.parse(readFileSync(LIBRARY_IMAGES_FILE, "utf8")) : {};
}

// Load the hand-written guides (the merged `guides` export of lib/content.ts,
// minus daily ones) by transpiling the data-only TS modules with typescript.
async function loadLibraryGuides() {
  const ts = (await import("typescript")).default;
  const dir = mkdtempSync(join(tmpdir(), "ihi-guides-"));
  try {
    for (const f of ["content", "milestone2-guides"]) {
      const src = readFileSync(join(LIB_DIR, `${f}.ts`), "utf8");
      const js = ts.transpileModule(src, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}}).outputText
        .replace(/from\s*["']@\/lib\/([\w-]+)["']/g, (_, m) => `from "./${m}.mjs"`);
      writeFileSync(join(dir, `${f}.mjs`), js);
    }
    // Stub: daily guides are handled separately and their module imports JSON.
    writeFileSync(join(dir, "daily-guides.mjs"), "export const dailyGuides=[];export const dailyGuideSlugs=new Set();");
    const mod = await import(pathToFileURL(join(dir, "content.mjs")).href);
    return mod.guides;
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

async function backfillImages() {
  const limit = Math.max(1, parseInt(process.env.BACKFILL_LIMIT || "3", 10) || 3);
  const data = loadData();
  const libImages = loadLibraryImages();
  const dailySlugs = new Set(data.map(g => g.slug));
  const library = (await loadLibraryGuides()).filter(g => !dailySlugs.has(g.slug));

  const todo = [
    ...data.filter(g => !g.image).map(g => ({kind: "daily", g})),
    ...library.filter(g => !libImages[g.slug]?.image).map(g => ({kind: "library", g})),
  ].slice(0, limit);
  if (!todo.length) return console.log("Every guide already has photos.");
  console.log(`Backfilling photos for ${todo.length} guide(s) (limit ${limit}).`);

  // A few guides at a time; each guide's images are generated sequentially.
  const CONCURRENCY = 3;
  let next = 0;
  const save = () => {
    writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + "\n");
    writeFileSync(LIBRARY_IMAGES_FILE, JSON.stringify(libImages, null, 2) + "\n");
  };
  await Promise.all(Array.from({length: CONCURRENCY}, async () => {
    while (next < todo.length) {
      const {kind, g} = todo[next++];
      if (kind === "daily") {
        const made = await addImages(g, countryNameForSlug(g.slug));
        console.log(`  [${g.slug}] ${made} image(s) added`);
      } else {
        const r = await makeImages(g, "international patients researching healthcare travel to India");
        if (r.image) libImages[g.slug] = {image: r.image, sections: r.sections};
        console.log(`  [${g.slug}] ${r.made} image(s) added`);
      }
      save();
    }
  }));
}

function draftMock(country, treatment) {
  return {
    title: `${treatment.label} in India: notes for ${country.adj} patients`,
    summary: `Questions ${country.adj} patients can work through before arranging ${treatment.label.toLowerCase()} in India.`,
    lead: [
      `This educational overview outlines the practical questions ${country.adj} patients often research before considering ${treatment.label.toLowerCase()} in India. It is not medical, legal or immigration advice.`,
      `Confirm every time-sensitive detail with a qualified professional and the relevant official source before making a decision.`,
    ],
    sections: [
      {heading: "Start with your own clinician", body: `Discuss the diagnosis and whether travelling from ${country.name} for ${treatment.label.toLowerCase()} is appropriate, and which records the receiving team will need.`},
      {heading: "Verify the hospital and clinician", body: "Check the facility's accreditation and the treating clinician's credentials independently, and request a written treatment plan."},
      {heading: "Confirm visa and documentation", body: "Use official Indian government sources to confirm the visa route and documents required for your nationality before booking travel."},
      {heading: "Plan costs, insurance and recovery", body: `Ask for an itemised written estimate, confirm in writing what your insurer covers, and arrange follow-up care for your return to ${country.name}.`},
    ],
    faqs: [
      ["Is treatment abroad covered by my insurance?", "Coverage for planned treatment abroad depends on your specific policy. Ask your insurer in writing before arranging care."],
      ["When is it safe to travel home after treatment?", "There is no single timeline. Get individual guidance from the treating team before booking a return journey."],
    ],
    sourceIndexes: [0, 2, 4],
  };
}

function isNonEmptyString(x) {
  return typeof x === "string" && x.trim().length > 0;
}

function validate(raw, allowedSources) {
  if (!isNonEmptyString(raw.title)) throw new Error("Invalid title");
  if (!isNonEmptyString(raw.summary)) throw new Error("Invalid summary");
  if (!Array.isArray(raw.sections) || raw.sections.length < 3)
    throw new Error("Need at least 3 sections");
  const sections = raw.sections
    .filter(s => s && isNonEmptyString(s.heading) && isNonEmptyString(s.body))
    .map(s => ({heading: s.heading.trim(), body: s.body.trim()}));
  if (sections.length < 3) throw new Error("Too few valid sections after filtering");

  const lead = Array.isArray(raw.lead) ? raw.lead.filter(isNonEmptyString).map(s => s.trim()) : [];

  const faqs = Array.isArray(raw.faqs)
    ? raw.faqs
        .filter(p => Array.isArray(p) && isNonEmptyString(p[0]) && isNonEmptyString(p[1]))
        .map(p => [p[0].trim(), p[1].trim()])
    : [];

  // Resolve cited sources strictly from the allowlist.
  let sources = [];
  if (Array.isArray(raw.sourceIndexes)) {
    sources = raw.sourceIndexes
      .map(i => allowedSources[i])
      .filter(Boolean);
  }
  // Always guarantee at least the core official references.
  if (sources.length < 3) sources = allowedSources.slice(0, 4);
  // Dedupe by URL.
  const seen = new Set();
  sources = sources.filter(([, u]) => (seen.has(u) ? false : seen.add(u)));

  return {title: raw.title.trim(), summary: raw.summary.trim(), lead, sections, faqs, sources};
}

// --- Main ----------------------------------------------------------------------
// How many new guide drafts to create per run (default 1). Override with GUIDES_PER_RUN.
const GUIDES_PER_RUN = Math.max(1, parseInt(process.env.GUIDES_PER_RUN || "1", 10) || 1);

// Pick up to `n` unused combos, starting from today's rotation offset and
// preferring a different country and treatment for each pick so a single day
// doesn't publish four guides for the same audience.
function pickCombos(existing, n) {
  const combos = [];
  for (const c of COUNTRIES) for (const t of TREATMENTS) combos.push({country: c, treatment: t, slug: `${t.slug}-in-india-for-${c.slug}-patients`});
  // Stride through the matrix so consecutive days don't walk one country's list.
  const start = (dayNumber() * 7) % combos.length;
  const ordered = combos.map((_, i) => combos[(start + i) % combos.length]).filter(x => !existing.has(x.slug));
  const picked = [];
  const usedC = new Set(), usedT = new Set();
  for (const strict of [true, false]) {
    for (const x of ordered) {
      if (picked.length >= n) break;
      if (picked.includes(x)) continue;
      if (strict && (usedC.has(x.country.slug) || usedT.has(x.treatment.slug))) continue;
      picked.push(x);
      usedC.add(x.country.slug);
      usedT.add(x.treatment.slug);
    }
  }
  return {picked, remaining: ordered.length};
}

async function generateGuide({country, treatment, slug}) {
  const allowedSources = [...CORE_SOURCES, ...country.sources];
  console.log(`Generating: ${slug}  (${MOCK ? "mock" : MODEL})`);

  const raw = MOCK ? draftMock(country, treatment) : await draftWithOpenAI(country, treatment, allowedSources);
  const v = validate(raw, allowedSources);

  const guide = {
    slug,
    title: v.title,
    category: "Treatments",
    summary: v.summary,
    date: todayISO(),
    lead: v.lead,
    sections: v.sections,
    faqs: v.faqs,
    sources: v.sources,
    related: RELATED,
    // Disclosed on the page. Only a named, verified reviewer may change status to "reviewed".
    aiAssisted: true,
    review: {status: "not-reviewed"},
  };

  if (!MOCK) {
    const made = await addImages(guide, country.name);
    console.log(`  Photos generated: ${made}/${1 + INLINE_IMAGES}`);
  }

  // Save after each guide so a later failure doesn't discard earlier ones.
  const data = loadData();
  data.push(guide);
  writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + "\n");
  writeFileSync(join(BLOG_DIR, `${slug}.svg`), buildSvg(treatment.label, country.adj));
  console.log(`  Added guide "${guide.title}" and public/blog/${slug}.svg`);
}

async function main() {
  if (BACKFILL) return backfillImages();
  const {picked, remaining} = pickCombos(collectExistingSlugs(), GUIDES_PER_RUN);
  if (!picked.length) {
    console.log("All region x treatment combinations already published. Nothing to generate today.");
    return;
  }
  console.log(`Publishing ${picked.length} guide(s) this run; ${remaining} unused combination(s) before this run.`);
  if (remaining - picked.length < GUIDES_PER_RUN * 14) {
    console.log(`::warning::Only ${remaining - picked.length} combinations left — add COUNTRIES/TREATMENTS soon.`);
  }

  let ok = 0;
  for (const combo of picked) {
    try {
      await generateGuide(combo);
      ok++;
    } catch (err) {
      console.log(`::warning::Failed to generate ${combo.slug}: ${err.message}`);
    }
  }
  console.log(`Generated ${ok}/${picked.length} guide(s). Total daily guides: ${loadData().length}`);
  if (ok === 0) throw new Error("no guides were generated");
}

main().catch(err => {
  console.error("Daily content generation failed:", err.message);
  process.exit(1);
});
