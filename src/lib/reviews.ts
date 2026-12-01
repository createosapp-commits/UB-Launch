import { BusinessProvider, ProviderReview } from "../types";

export const REVIEWS_STORAGE_KEY = "service_map_provider_reviews";

export function loadLocalReviews(): ProviderReview[] {
  try {
    const raw = localStorage.getItem(REVIEWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalReview(review: ProviderReview): ProviderReview[] {
  const existing = loadLocalReviews();
  const deduped = [review, ...existing.filter((r) => r.id !== review.id)];
  try {
    localStorage.setItem(REVIEWS_STORAGE_KEY, JSON.stringify(deduped));
    window.dispatchEvent(new Event("reviews-updated"));
  } catch (e) {
    console.error("Failed to save review locally:", e);
  }
  return deduped;
}

export function mergeReviews(
  remote: ProviderReview[],
  local: ProviderReview[]
): ProviderReview[] {
  const map = new Map<string, ProviderReview>();
  local.forEach((r) => {
    if (r?.id) map.set(r.id, r);
  });
  remote.forEach((r) => {
    if (r?.id) map.set(r.id, r);
  });
  return Array.from(map.values()).sort((a, b) => {
    const ta = Date.parse(a.createdAt || "") || 0;
    const tb = Date.parse(b.createdAt || "") || 0;
    return tb - ta;
  });
}

export interface ProviderTrustStats {
  averageRating: number;
  totalCount: number;
  writtenCount: number;
  breakdown: Record<1 | 2 | 3 | 4 | 5, number>;
  matchedReviews: ProviderReview[];
}

export function getReviewsForProvider(
  provider: Pick<BusinessProvider, "id" | "name">,
  allReviews: ProviderReview[]
): ProviderReview[] {
  const targetName = provider.name.trim().toLowerCase();
  return allReviews.filter(
    (r) =>
      r.providerId === provider.id ||
      r.providerName.trim().toLowerCase() === targetName
  );
}

export function computeProviderTrustStats(
  provider: Pick<BusinessProvider, "id" | "name" | "rating" | "reviewsCount">,
  allReviews: ProviderReview[]
): ProviderTrustStats {
  const matchedReviews = getReviewsForProvider(provider, allReviews);
  const breakdown: Record<1 | 2 | 3 | 4 | 5, number> = {
    5: 0,
    4: 0,
    3: 0,
    2: 0,
    1: 0,
  };

  let sum = 0;
  for (const r of matchedReviews) {
    const clamped = Math.min(5, Math.max(1, Math.round(r.rating))) as
      | 1
      | 2
      | 3
      | 4
      | 5;
    breakdown[clamped] += 1;
    sum += r.rating;
  }

  const writtenCount = matchedReviews.length;
  const baseCount = Math.max(0, Number(provider.reviewsCount) || 0);
  const baseRating = Number(provider.rating) || 5.0;

  if (writtenCount === 0) {
    return {
      averageRating: Math.round(baseRating * 10) / 10,
      totalCount: baseCount,
      writtenCount: 0,
      breakdown,
      matchedReviews,
    };
  }

  // For new/custom providers that start with 0 or 1 placeholder review,
  // compute the exact live average directly from customer reviews.
  if (baseCount <= 1) {
    return {
      averageRating: Math.round((sum / writtenCount) * 10) / 10,
      totalCount: writtenCount,
      writtenCount,
      breakdown,
      matchedReviews,
    };
  }

  const totalCount = baseCount + writtenCount;
  const weighted = (baseRating * baseCount + sum) / totalCount;
  return {
    averageRating: Math.round(weighted * 10) / 10,
    totalCount,
    writtenCount,
    breakdown,
    matchedReviews,
  };
}
