import React, { useState } from "react";
import { Star, CheckCircle2, X, MessageSquarePlus, ShieldCheck } from "lucide-react";
import { BusinessProvider, Booking, ProviderReview } from "../types";
import { computeProviderTrustStats } from "../lib/reviews";
import { sanitizeClientString } from "../lib/security";

const RATING_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very good",
  5: "Excellent",
};

interface StarRatingDisplayProps {
  rating: number;
  count?: number;
  size?: "sm" | "md" | "lg";
  showAllStars?: boolean;
  showCountLabel?: boolean;
  className?: string;
}

export function StarRatingDisplay({
  rating,
  count,
  size = "sm",
  showAllStars = false,
  showCountLabel = false,
  className = "",
}: StarRatingDisplayProps) {
  const safeRating = Math.min(5, Math.max(0, Number(rating) || 0));
  const iconSize = size === "lg" ? 18 : size === "md" ? 14 : 12;
  const textSize =
    size === "lg"
      ? "text-base font-bold"
      : size === "md"
        ? "text-xs font-semibold"
        : "text-[11px] font-semibold";

  return (
    <span className={`inline-flex items-center gap-1.5 tabular-nums ${className}`}>
      {showAllStars ? (
        <span className="inline-flex items-center gap-0.5" aria-label={`${safeRating.toFixed(1)} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map((star) => {
            const filled = safeRating >= star - 0.25;
            return (
              <Star
                key={star}
                size={iconSize}
                className={
                  filled
                    ? "fill-yellow-400 text-yellow-400 shrink-0"
                    : "fill-black/5 text-black/15 shrink-0"
                }
              />
            );
          })}
        </span>
      ) : (
        <Star size={iconSize} className="fill-yellow-400 text-yellow-400 shrink-0" />
      )}
      <span className={`${textSize} text-black`}>{safeRating.toFixed(1)}</span>
      {count !== undefined && (
        <span className="text-black/45 font-medium text-xs">
          {showCountLabel
            ? `${count} ${count === 1 ? "review" : "reviews"}`
            : `(${count})`}
        </span>
      )}
    </span>
  );
}

interface InteractiveStarRatingProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

export function InteractiveStarRating({
  value,
  onChange,
  disabled = false,
}: InteractiveStarRatingProps) {
  const [hovered, setHovered] = useState<number>(0);
  const activeRating = hovered || value;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div
        role="radiogroup"
        aria-label="Star rating"
        className="inline-flex items-center gap-1"
        onMouseLeave={() => setHovered(0)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const isActive = star <= activeRating;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} ${star === 1 ? "star" : "stars"} - ${RATING_LABELS[star]}`}
              disabled={disabled}
              onMouseEnter={() => !disabled && setHovered(star)}
              onClick={() => !disabled && onChange(star)}
              onKeyDown={(e) => {
                if (disabled) return;
                if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                  e.preventDefault();
                  onChange(Math.min(5, value + 1));
                } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                  e.preventDefault();
                  onChange(Math.max(1, value - 1));
                }
              }}
              className="w-10 h-10 rounded-xl flex items-center justify-center border border-transparent hover:border-black/10 hover:bg-black/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black transition-colors cursor-pointer bg-transparent disabled:opacity-50"
            >
              <Star
                size={22}
                className={
                  isActive
                    ? "fill-yellow-400 text-yellow-400 transition-transform"
                    : "fill-black/5 text-black/20 transition-transform"
                }
              />
            </button>
          );
        })}
      </div>
      <span className="text-xs font-semibold text-black/65 tabular-nums">
        {activeRating} / 5 — {RATING_LABELS[activeRating] || "Select rating"}
      </span>
    </div>
  );
}

interface ProviderTrustSummaryProps {
  provider: Pick<BusinessProvider, "id" | "name" | "rating" | "reviewsCount">;
  reviews: ProviderReview[];
}

export function ProviderTrustSummary({ provider, reviews }: ProviderTrustSummaryProps) {
  const stats = computeProviderTrustStats(provider, reviews);
  const distributionBase = stats.writtenCount;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-6 items-center py-4 border-y border-black/8">
      <div className="flex flex-col items-start pr-2">
        <div className="text-4xl font-bold tracking-tight text-black font-heading tabular-nums leading-none">
          {stats.averageRating.toFixed(1)}
        </div>
        <div className="mt-2">
          <StarRatingDisplay rating={stats.averageRating} size="md" showAllStars className="gap-1" />
        </div>
        <p className="text-xs text-black/50 font-medium mt-1.5 tabular-nums">
          {stats.totalCount} {stats.totalCount === 1 ? "total rating" : "total ratings"}
        </p>
      </div>

      <div className="space-y-1.5 w-full">
        {([5, 4, 3, 2, 1] as const).map((starLevel) => {
          const count = stats.breakdown[starLevel];
          const pct = distributionBase > 0 ? Math.round((count / distributionBase) * 100) : 0;
          return (
            <div key={starLevel} className="flex items-center gap-2.5 text-xs tabular-nums">
              <span className="w-10 text-black/60 font-medium shrink-0">
                {starLevel} {starLevel === 1 ? "star" : "stars"}
              </span>
              <div className="flex-1 h-2 bg-black/5 rounded-full overflow-hidden">
                <div
                  className="h-full bg-black rounded-full transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="w-8 text-right text-black/50 font-medium shrink-0">
                {count}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface ReviewFormProps {
  provider: Pick<BusinessProvider, "id" | "name" | "category">;
  defaultServiceName?: string;
  defaultClientName?: string;
  defaultClientId?: string;
  bookingId?: string;
  verifiedBooking?: boolean;
  onSubmit: (review: ProviderReview) => Promise<void> | void;
  onCancel?: () => void;
}

export function ReviewForm({
  provider,
  defaultServiceName,
  defaultClientName,
  defaultClientId,
  bookingId,
  verifiedBooking = false,
  onSubmit,
  onCancel,
}: ReviewFormProps) {
  const [rating, setRating] = useState<number>(5);
  const [clientName, setClientName] = useState<string>(defaultClientName || "");
  const [serviceName, setServiceName] = useState<string>(
    defaultServiceName || `${provider.category.charAt(0).toUpperCase() + provider.category.slice(1)} Service`
  );
  const [comment, setComment] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedName = sanitizeClientString(clientName.trim() || "Customer").slice(0, 100);
    const trimmedService = sanitizeClientString(serviceName.trim() || "General Service").slice(0, 150);
    const trimmedComment = sanitizeClientString(comment.trim());

    if (rating < 1 || rating > 5) {
      setError("Please select a star rating from 1 to 5.");
      return;
    }
    if (trimmedComment.length < 3) {
      setError("Please write a short review (at least 3 characters).");
      return;
    }
    if (trimmedComment.length > 1000) {
      setError("Review must be 1000 characters or fewer.");
      return;
    }

    setIsSubmitting(true);
    try {
      const newReview: ProviderReview = {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        providerId: provider.id,
        providerName: provider.name,
        ...(bookingId ? { bookingId } : {}),
        clientId: defaultClientId || `client-${Date.now()}`,
        clientName: trimmedName,
        serviceName: trimmedService,
        rating,
        comment: trimmedComment,
        createdAt: new Date().toISOString(),
        verifiedBooking,
      };
      await onSubmit(newReview);
      setComment("");
    } catch {
      setError("Could not save review. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-xs font-semibold text-black/60 mb-1.5">
          Your rating for {provider.name}
        </label>
        <InteractiveStarRating value={rating} onChange={setRating} disabled={isSubmitting} />
      </div>

      {!defaultClientName && (
        <div>
          <label className="block text-xs font-semibold text-black/60 mb-1.5">
            Your name
          </label>
          <input
            type="text"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            maxLength={100}
            placeholder="e.g. Alex M."
            className="w-full text-xs font-medium px-3.5 py-2.5 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black text-black"
          />
        </div>
      )}

      {!defaultServiceName && (
        <div>
          <label className="block text-xs font-semibold text-black/60 mb-1.5">
            Service completed
          </label>
          <input
            type="text"
            value={serviceName}
            onChange={(e) => setServiceName(e.target.value)}
            maxLength={150}
            placeholder="e.g. Leaky Sink Repair"
            className="w-full text-xs font-medium px-3.5 py-2.5 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black text-black"
          />
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold text-black/60">
            Written review
          </label>
          <span className="text-[11px] text-black/40 tabular-nums">
            {comment.length} / 1000
          </span>
        </div>
        <textarea
          required
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="Share arrival time, workmanship, and pricing clarity..."
          className="w-full text-xs font-medium px-3.5 py-2.5 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black text-black resize-none"
        />
      </div>

      {error && (
        <p className="text-xs font-semibold text-red-600">{error}</p>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-black/65 hover:text-black hover:bg-black/5 transition-colors cursor-pointer border-none bg-transparent whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="px-5 py-2.5 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-semibold transition-colors cursor-pointer border-none disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {isSubmitting ? "Submitting..." : "Submit Review"}
        </button>
      </div>
    </form>
  );
}

interface ProviderReviewsPanelProps {
  provider: BusinessProvider;
  reviews: ProviderReview[];
  allowWriting?: boolean;
  defaultServiceName?: string;
  defaultClientName?: string;
  defaultClientId?: string;
  onSubmitReview?: (review: ProviderReview) => Promise<void> | void;
}

export function ProviderReviewsPanel({
  provider,
  reviews,
  allowWriting = false,
  defaultServiceName,
  defaultClientName,
  defaultClientId,
  onSubmitReview,
}: ProviderReviewsPanelProps) {
  const [starFilter, setStarFilter] = useState<number | "all">("all");
  const [showWriteForm, setShowWriteForm] = useState<boolean>(false);
  const [submitSuccess, setSubmitSuccess] = useState<boolean>(false);

  const stats = computeProviderTrustStats(provider, reviews);
  const filteredReviews =
    starFilter === "all"
      ? stats.matchedReviews
      : stats.matchedReviews.filter((r) => Math.round(r.rating) === starFilter);

  const handleFormSubmit = async (review: ProviderReview) => {
    if (!onSubmitReview) return;
    await onSubmitReview(review);
    setShowWriteForm(false);
    setSubmitSuccess(true);
    setTimeout(() => setSubmitSuccess(false), 4000);
  };

  return (
    <div className="space-y-5">
      <ProviderTrustSummary provider={provider} reviews={reviews} />

      {submitSuccess && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs font-semibold text-emerald-800">
          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
          <span>Thank you. Your review has been published.</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setStarFilter("all")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer border-none whitespace-nowrap shrink-0 ${
              starFilter === "all"
                ? "bg-white text-black shadow-sm"
                : "text-black/55 hover:text-black bg-transparent"
            }`}
          >
            All ({stats.writtenCount})
          </button>
          {[5, 4, 3, 2, 1].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStarFilter(s)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer border-none whitespace-nowrap shrink-0 tabular-nums ${
                starFilter === s
                  ? "bg-white text-black shadow-sm"
                  : "text-black/55 hover:text-black bg-transparent"
              }`}
            >
              {s} {s === 1 ? "Star" : "Stars"}
            </button>
          ))}
        </div>

        {allowWriting && onSubmitReview && !showWriteForm && (
          <button
            type="button"
            onClick={() => setShowWriteForm(true)}
            className="px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-semibold transition-colors cursor-pointer border-none inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus size={14} />
            Write a Review
          </button>
        )}
      </div>

      {allowWriting && onSubmitReview && showWriteForm && (
        <div className="p-4 bg-neutral-50/70 border border-black/10 rounded-2xl">
          <ReviewForm
            provider={provider}
            defaultServiceName={defaultServiceName}
            defaultClientName={defaultClientName}
            defaultClientId={defaultClientId}
            onSubmit={handleFormSubmit}
            onCancel={() => setShowWriteForm(false)}
          />
        </div>
      )}

      {filteredReviews.length === 0 ? (
        <div className="py-8 text-center border border-black/8 rounded-2xl px-4 space-y-2">
          <ShieldCheck size={24} className="mx-auto text-black/25 stroke-[1.5]" />
          <p className="text-xs font-semibold text-black/65">
            {starFilter === "all"
              ? "No written customer reviews yet."
              : `No ${starFilter}-star written reviews yet.`}
          </p>
          <p className="text-[11px] text-black/45 max-w-xs mx-auto">
            {stats.totalCount > 0 && starFilter === "all"
              ? `${provider.name} holds a ${stats.averageRating.toFixed(1)} rating across ${stats.totalCount} completed jobs. Leave a written review to help neighbors.`
              : "Be the first to share feedback on service quality and timeliness."}
          </p>
          {allowWriting && onSubmitReview && !showWriteForm && (
            <button
              type="button"
              onClick={() => setShowWriteForm(true)}
              className="mt-2 px-4 py-2 rounded-xl bg-black text-white text-xs font-semibold hover:bg-neutral-800 transition-colors cursor-pointer border-none"
            >
              Write First Review
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-black/8">
          {filteredReviews.map((review) => {
            const dateLabel = (() => {
              const d = new Date(review.createdAt);
              return isNaN(d.getTime())
                ? "Recent"
                : d.toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  });
            })();

            return (
              <article key={review.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-black leading-tight">
                      {review.clientName}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-black/50 font-medium mt-0.5 tabular-nums">
                      <span>{review.serviceName}</span>
                      <span aria-hidden="true">/</span>
                      <span>{dateLabel}</span>
                      {review.verifiedBooking && (
                        <>
                          <span aria-hidden="true">/</span>
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 size={11} />
                            Verified booking
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <StarRatingDisplay rating={review.rating} size="sm" showAllStars />
                </div>
                <p className="text-xs text-black/75 leading-relaxed">
                  {review.comment}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface ProviderReviewsModalProps {
  provider: BusinessProvider;
  reviews: ProviderReview[];
  defaultServiceName?: string;
  defaultClientName?: string;
  defaultClientId?: string;
  onSubmitReview: (review: ProviderReview) => Promise<void> | void;
  onClose: () => void;
}

export function ProviderReviewsModal({
  provider,
  reviews,
  defaultServiceName,
  defaultClientName,
  defaultClientId,
  onSubmitReview,
  onClose,
}: ProviderReviewsModalProps) {
  return (
    <div
      className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 pointer-events-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-3xl border border-black/10 shadow-2xl p-6 max-h-[85vh] flex flex-col text-left"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-black/8 shrink-0">
          <div>
            <span className="text-[11px] font-semibold text-black/50 block">
              Customer Reviews & Trust Score
            </span>
            <h2 className="text-xl font-bold tracking-tight text-black font-heading mt-0.5">
              {provider.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reviews"
            className="p-2 rounded-full hover:bg-black/5 text-black/45 hover:text-black transition-colors cursor-pointer border-none bg-transparent shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto pr-1 pt-2 scrollbar-thin">
          <ProviderReviewsPanel
            provider={provider}
            reviews={reviews}
            allowWriting
            defaultServiceName={defaultServiceName}
            defaultClientName={defaultClientName}
            defaultClientId={defaultClientId}
            onSubmitReview={onSubmitReview}
          />
        </div>
      </div>
    </div>
  );
}

interface LeaveBookingReviewModalProps {
  booking: Booking;
  provider?: BusinessProvider;
  clientName?: string;
  clientId?: string;
  onSubmitReview: (review: ProviderReview) => Promise<void> | void;
  onClose: () => void;
}

export function LeaveBookingReviewModal({
  booking,
  provider,
  clientName,
  clientId,
  onSubmitReview,
  onClose,
}: LeaveBookingReviewModalProps) {
  const providerTarget: Pick<BusinessProvider, "id" | "name" | "category"> = provider || {
    id: booking.providerId || booking.providerName.toLowerCase().replace(/\s+/g, "-"),
    name: booking.providerName,
    category: "general",
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 pointer-events-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-3xl border border-black/10 shadow-2xl p-6 text-left"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-black/8 mb-4">
          <div>
            <span className="text-[11px] font-semibold text-black/50 block">
              Verified Service Review
            </span>
            <h2 className="text-xl font-bold tracking-tight text-black font-heading mt-0.5">
              Rate {booking.providerName}
            </h2>
            <p className="text-xs text-black/50 font-medium mt-0.5">
              {booking.serviceName} / {booking.scheduledTime}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review modal"
            className="p-2 rounded-full hover:bg-black/5 text-black/45 hover:text-black transition-colors cursor-pointer border-none bg-transparent shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <ReviewForm
          provider={providerTarget}
          defaultServiceName={booking.serviceName}
          defaultClientName={clientName}
          defaultClientId={clientId}
          bookingId={booking.id}
          verifiedBooking
          onSubmit={async (review) => {
            await onSubmitReview(review);
            onClose();
          }}
          onCancel={onClose}
        />
      </div>
    </div>
  );
}
