import dailyGuidesData from "@/content/daily-guides.json";
import libraryImagesData from "@/content/guide-images.json";
import type {GuideReview} from "@/lib/review";

// Guides produced by the automated daily regional-content pipeline
// (scripts/generate-daily-content.mjs). The canonical data lives in
// content/daily-guides.json; this module gives it a stable type and is
// spread into the `guides` array in lib/content.ts.
export interface GuideImage {
  src: string;
  alt: string;
}

export interface DailyGuide {
  slug: string;
  title: string;
  category: string;
  summary: string;
  date: string;
  lead?: readonly string[];
  image?: GuideImage;
  sections: readonly {heading: string; body: string; image?: GuideImage}[];
  faqs?: readonly (readonly [string, string])[];
  sources: readonly (readonly [string, string])[];
  related?: readonly string[];
  aiAssisted?: boolean;
  review?: GuideReview;
}

export const dailyGuides = dailyGuidesData as unknown as readonly DailyGuide[];
export const dailyGuideSlugs = new Set<string>(dailyGuides.map(g => g.slug));

// Photos for hand-written guides (lib/*.ts), written by the backfill in
// scripts/generate-daily-content.mjs. Daily guides store theirs inline.
const libraryImages = libraryImagesData as unknown as Record<string, {image?: GuideImage; sections?: Record<string, GuideImage>}>;

// True when a guide has a generated photo (rather than the SVG card).
export function hasPhoto(g: {slug: string}): boolean {
  return !!((g as {image?: GuideImage}).image?.src || libraryImages[g.slug]?.image?.src);
}

// Featured image for any guide: the generated photo when there is one,
// otherwise the brand SVG card at /blog/<slug>.svg.
export function guideImage(g: {slug: string; title: string}): GuideImage {
  const img = (g as {image?: GuideImage}).image ?? libraryImages[g.slug]?.image;
  return img?.src ? img : {src: `/blog/${g.slug}.svg`, alt: `${g.title} featured illustration`};
}

// In-article photo for section `index` of a guide, if any.
export function sectionImage(g: {slug: string; sections: readonly object[]}, index: number): GuideImage | undefined {
  const inline = (g.sections[index] as {image?: GuideImage} | undefined)?.image;
  return inline?.src ? inline : libraryImages[g.slug]?.sections?.[String(index)];
}
