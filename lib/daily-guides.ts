import dailyGuidesData from "@/content/daily-guides.json";

// Guides produced by the automated daily regional-content pipeline
// (scripts/generate-daily-content.mjs). The canonical data lives in
// content/daily-guides.json; this module gives it a stable type and is
// spread into the `guides` array in lib/content.ts.
export interface DailyGuide {
  slug: string;
  title: string;
  category: string;
  summary: string;
  date: string;
  lead?: readonly string[];
  sections: readonly {heading: string; body: string}[];
  faqs?: readonly (readonly [string, string])[];
  sources: readonly (readonly [string, string])[];
  related?: readonly string[];
}

export const dailyGuides = dailyGuidesData as unknown as readonly DailyGuide[];
export const dailyGuideSlugs = new Set<string>(dailyGuides.map(g => g.slug));
