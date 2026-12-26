// Medical review status for guides.
//
// A guide counts as medically reviewed only when it names a reviewer listed in
// `reviewers` below. Each entry must be a real person whose qualifications and
// professional registration have been verified by the editor. Never add
// placeholder or invented reviewers. Until a guide has a verified reviewer,
// pages say "Not yet medically reviewed".

export type GuideReview =
  | {status: "not-reviewed"}
  | {status: "reviewed"; reviewer: string; date: string};

export interface Reviewer {
  name: string;
  credentials: string;   // e.g. "MBBS, MD (Internal Medicine)"
  registration: string;  // e.g. "Registered with <council>, reg. no. …" (verified by the editor)
  url: string;           // public profile that lets readers verify the person
}

export const reviewers: Record<string, Reviewer> = {};

export type ResolvedReview =
  | {reviewed: false}
  | {reviewed: true; reviewer: Reviewer; date: string};

export function resolveReview(g: {slug: string; review?: GuideReview}): ResolvedReview {
  const r = g.review;
  if (!r || r.status !== "reviewed") return {reviewed: false};
  const reviewer = reviewers[r.reviewer];
  // Fail the build rather than show an unverifiable "reviewed" label.
  if (!reviewer) throw new Error(`Guide "${g.slug}" names unknown medical reviewer "${r.reviewer}". Add a verified entry to lib/review.ts.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) throw new Error(`Guide "${g.slug}" has an invalid review date "${r.date}".`);
  return {reviewed: true, reviewer, date: r.date};
}
