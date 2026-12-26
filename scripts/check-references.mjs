#!/usr/bin/env node
/**
 * Reference checker for content/daily-guides.json.
 *
 * Checks that every source/reference URL of the given guides resolves, and
 * prints a Markdown report (used in the body of draft content PRs).
 *
 * This checks only that each link is reachable. It does NOT confirm that the
 * page supports the claim; a human reviewer still has to do that.
 *
 * Usage:
 *   node scripts/check-references.mjs <slug> [<slug> ...]
 *   node scripts/check-references.mjs --all
 *   add --strict to exit 1 when any URL fails.
 */
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const strict = args.includes("--strict");
const all = args.includes("--all");
const slugs = args.filter(a => !a.startsWith("--"));
const guides = JSON.parse(readFileSync(join(ROOT, "content", "daily-guides.json"), "utf8"));
const selected = all ? guides : guides.filter(g => slugs.includes(g.slug));
const missing = slugs.filter(s => !guides.some(g => g.slug === s));

async function check(url) {
  for (const method of ["HEAD", "GET"]) {
    try {
      const res = await fetch(url, {method, redirect: "follow", signal: AbortSignal.timeout(15000), headers: {"User-Agent": "Mozilla/5.0 (compatible; IndiaHealthInfo-reference-check/1.0)"}});
      // Some official sites reject HEAD or bots; fall through to GET before failing.
      if (res.ok || method === "GET") return {ok: res.ok, status: String(res.status), final: res.url};
    } catch (e) {
      if (method === "GET") return {ok: false, status: e.name === "TimeoutError" ? "timeout" : "error", final: ""};
    }
  }
}

let failures = 0;
const out = [];
for (const s of missing) out.push(`- ⚠️ Unknown slug \`${s}\``);
for (const g of selected) {
  const refs = [...(g.sources || []), ...(g.references || [])];
  out.push(`\n### ${g.title}\n\`/guides/${g.slug}/\` · ${refs.length} reference(s)\n`);
  if (!refs.length) { out.push("- ⚠️ No references — add primary sources before publishing."); failures++; continue; }
  out.push("| Result | Reference | HTTP |", "| --- | --- | --- |");
  const results = await Promise.all(refs.map(([, u]) => check(u)));
  refs.forEach(([name, url], i) => {
    const r = results[i];
    if (!r.ok) failures++;
    out.push(`| ${r.ok ? "✅" : "❌"} | [${name.replace(/\|/g, "\\|")}](${url}) | ${r.status} |`);
  });
}
out.push(`\n_Link check only: confirm that each source supports the text before approving._ ${failures ? `**${failures} problem(s) found.**` : "All references resolved."}`);
console.log(out.join("\n"));
if (strict && failures) process.exit(1);
