import { imageKey } from "./image-key";

export type CoverOwner = {
  id: number;
  title: string;
  imageUrl: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  question?: string;
  summary?: string | null;
  category?: string;
  geoLevel?: string;
  imageAlt?: string | null;
  imageCredit?: string | null;
  imageLicense?: string | null;
  imageSourceUrl?: string | null;
  imageProvider?: string | null;
  status?: string;
};

export type SharedCoverReport = {
  problemsWithImage: number;
  problemsSharing: number;
  problemsSharingAny: number;
  sharedImageCount: number;
  groups: { imageKey: string; imageUrl: string; owners: CoverOwner[] }[];
};

/** Problems whose saved cover is also on another problem, idea, or meeting. */
export function sharedCoverReport(problems: CoverOwner[], otherUrls: string[]): SharedCoverReport {
  const withPhoto = problems.filter((problem) => problem.imageUrl && problem.imageUrl.trim());
  const counts = new Map<string, number>();
  for (const problem of withPhoto) counts.set(imageKey(problem.imageUrl!), (counts.get(imageKey(problem.imageUrl!)) || 0) + 1);
  const others = new Set(otherUrls.map((url) => url.trim()).filter(Boolean).map(imageKey));
  const problemOnly = withPhoto.filter((problem) => (counts.get(imageKey(problem.imageUrl!)) || 0) > 1);
  const sharing = withPhoto.filter((problem) => {
    const key = imageKey(problem.imageUrl!);
    return (counts.get(key) || 0) > 1 || others.has(key);
  });
  const groups = new Map<string, CoverOwner[]>();
  for (const problem of sharing) {
    const key = imageKey(problem.imageUrl!);
    groups.set(key, [...(groups.get(key) || []), problem]);
  }
  return {
    problemsWithImage: withPhoto.length,
    problemsSharing: problemOnly.length,
    problemsSharingAny: sharing.length,
    sharedImageCount: new Set(problemOnly.map((problem) => imageKey(problem.imageUrl!))).size,
    groups: [...groups.entries()].map(([key, owners]) => ({ imageKey: key, imageUrl: owners[0].imageUrl || "", owners })),
  };
}
