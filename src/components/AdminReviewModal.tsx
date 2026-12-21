import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  User,
  X
} from "lucide-react";
import type { User as FirebaseUser } from "firebase/auth";
import { Booking, BusinessProvider, ProviderReview } from "../types";
import { GlassButton } from "@/components/ui/apple-tahoe-liquid-glass-button";
import {
  deleteProviderFromFirestore,
  getBookingsFromFirestore,
  getProvidersFromFirestore,
  getReviewsFromFirestore,
  getWhopPaymentsFromFirestore,
  isBusinessSubscriptionActive,
  isVerifiedAdminUser,
  signInWithGoogleAccount,
  updateProviderApprovalInFirestore,
  updateCancellationRequestDecisionInFirestore,
  type WhopPaymentRecord
} from "../firebaseService";
import { formatZar } from "../lib/currency";
import { GoogleIcon } from "./GoogleIcon";

interface AdminReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  adminUser: FirebaseUser | null;
  allowUnverifiedPrompt?: boolean;
  onAdminVerified?: (user: FirebaseUser) => void;
}

type AdminTab = "applications" | "active" | "payments" | "bookings" | "reviews";
type ApplicationFilter = "all" | "pending" | "paid" | "unpaid" | "approved" | "rejected";
type ActiveAvailabilityFilter = "all" | "online" | "busy" | "offline";
type PaymentFilter = "all" | "paid" | "failed" | "other";
type BookingFilter = "all" | "pending" | "accepted" | "in_progress" | "completed" | "cancelled";

export function AdminReviewModal({
  isOpen,
  onClose,
  adminUser,
  allowUnverifiedPrompt = false,
  onAdminVerified
}: AdminReviewModalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>("applications");

  // Live Firestore collections (zero mock data)
  const [adminProviders, setAdminProviders] = useState<BusinessProvider[]>([]);
  const [adminWhopPayments, setAdminWhopPayments] = useState<WhopPaymentRecord[]>([]);
  const [adminBookings, setAdminBookings] = useState<Booking[]>([]);
  const [adminReviews, setAdminReviews] = useState<ProviderReview[]>([]);

  const [isAdminLoading, setIsAdminLoading] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [adminActionNotice, setAdminActionNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Filters & search
  const [providerFilter, setProviderFilter] = useState<ApplicationFilter>("all");
  const [providerSearch, setProviderSearch] = useState("");
  const [activeAvailabilityFilter, setActiveAvailabilityFilter] = useState<ActiveAvailabilityFilter>("all");
  const [activeBusinessSearch, setActiveBusinessSearch] = useState("");
  const [expandedActiveBusinessId, setExpandedActiveBusinessId] = useState<string | null>(null);
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("all");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [bookingFilter, setBookingFilter] = useState<BookingFilter>("all");
  const [bookingSearch, setBookingSearch] = useState("");
  const [reviewSearch, setReviewSearch] = useState("");

  // Interactive row states
  const [expandedAdminProviderId, setExpandedAdminProviderId] = useState<string | null>(null);
  const [adminActionBusyId, setAdminActionBusyId] = useState<string | null>(null);
  const [confirmDeleteProviderId, setConfirmDeleteProviderId] = useState<string | null>(null);

  // Google Verification Gate (for email/password admin sessions)
  const [isVerifyingGoogle, setIsVerifyingGoogle] = useState(false);
  const [verifyError, setVerifyError] = useState("");

  const isAdminUser = isVerifiedAdminUser(adminUser);

  const handleVerifyAdminWithGoogle = async () => {
    setVerifyError("");
    setIsVerifyingGoogle(true);
    const { user, error, redirected } = await signInWithGoogleAccount({ flow: "admin_verify" });
    if (redirected) {
      return;
    }
    setIsVerifyingGoogle(false);
    if (!user) {
      setVerifyError(error || "Google sign-in was cancelled or failed.");
      return;
    }
    if (!isVerifiedAdminUser(user)) {
      setVerifyError(
        `Signed in as ${user.email || "unknown account"}. Please select the verified administrator Google account (urbandashapp@gmail.com).`
      );
      return;
    }
    onAdminVerified?.(user);
  };

  const getVerifiedPaymentForProvider = (
    prov: BusinessProvider
  ): {
    state: "paid" | "unpaid" | "failed" | "refunded" | "cancelled";
    reference: string;
    subscriptionStatus: string;
    verifiedAt?: string;
    source: "whop_webhook" | "provider_record" | "none";
  } => {
    const emailNorm = String(prov.email || "").trim().toLowerCase();
    const matchedPayments = adminWhopPayments
      .filter((wp) => {
        if (wp.providerId && wp.providerId === prov.id) return true;
        if (prov.firebaseUid && wp.firebaseUid && wp.firebaseUid === prov.firebaseUid) return true;
        if (emailNorm && wp.providerEmail && wp.providerEmail.trim().toLowerCase() === emailNorm) return true;
        return false;
      })
      .sort((a, b) =>
        String(b.updatedAt || b.verifiedAt || "").localeCompare(String(a.updatedAt || a.verifiedAt || ""))
      );

    const latestPayment = matchedPayments[0];
    const hasVerifiedPaidWebhook = matchedPayments.some((wp) => wp.paymentStatus === "paid");

    if (
      latestPayment?.refunded === true ||
      String(latestPayment?.eventType || "").toLowerCase().includes("refund")
    ) {
      return {
        state: "refunded",
        reference:
          latestPayment?.whopPaymentId ||
          latestPayment?.whopMembershipId ||
          prov.whopPaymentId ||
          prov.whopMembershipId ||
          "None",
        subscriptionStatus: latestPayment?.subscriptionStatus || prov.subscriptionStatus || "cancelled",
        verifiedAt: latestPayment?.paymentDate || latestPayment?.verifiedAt,
        source: "whop_webhook"
      };
    }

    if (
      latestPayment?.paymentStatus === "cancelled" ||
      prov.paymentStatus === "cancelled" ||
      (latestPayment?.subscriptionStatus === "cancelled" && !hasVerifiedPaidWebhook)
    ) {
      return {
        state: "cancelled",
        reference:
          latestPayment?.whopPaymentId ||
          latestPayment?.whopMembershipId ||
          prov.whopPaymentId ||
          prov.whopMembershipId ||
          "None",
        subscriptionStatus: latestPayment?.subscriptionStatus || prov.subscriptionStatus || "cancelled",
        verifiedAt: latestPayment?.paymentDate || latestPayment?.verifiedAt,
        source: latestPayment ? "whop_webhook" : "provider_record"
      };
    }

    if (hasVerifiedPaidWebhook) {
      const paidRecord = matchedPayments.find((wp) => wp.paymentStatus === "paid") || latestPayment;
      return {
        state: "paid",
        reference:
          paidRecord?.whopPaymentId ||
          paidRecord?.whopMembershipId ||
          prov.whopPaymentId ||
          prov.whopMembershipId ||
          paidRecord?.id ||
          "Verified",
        subscriptionStatus: paidRecord?.subscriptionStatus || prov.subscriptionStatus || "active",
        verifiedAt: paidRecord?.paymentDate || paidRecord?.verifiedAt || prov.paidAt,
        source: "whop_webhook"
      };
    }

    if (
      latestPayment?.paymentStatus === "failed" ||
      prov.paymentStatus === "failed" ||
      prov.subscriptionStatus === "failed"
    ) {
      return {
        state: "failed",
        reference:
          latestPayment?.whopPaymentId ||
          latestPayment?.whopMembershipId ||
          prov.whopPaymentId ||
          prov.whopMembershipId ||
          "None",
        subscriptionStatus: latestPayment?.subscriptionStatus || prov.subscriptionStatus || "failed",
        verifiedAt: latestPayment?.paymentDate || latestPayment?.verifiedAt,
        source: latestPayment ? "whop_webhook" : "provider_record"
      };
    }

    if (prov.paymentStatus === "paid" && Boolean(prov.whopPaymentId || prov.whopMembershipId || prov.paidAt)) {
      return {
        state: "paid",
        reference: prov.whopPaymentId || prov.whopMembershipId || prov.paymentReference || "Verified",
        subscriptionStatus: prov.subscriptionStatus || "active",
        verifiedAt: prov.paidAt,
        source: "provider_record"
      };
    }

    return {
      state: "unpaid",
      reference:
        latestPayment?.whopPaymentId ||
        latestPayment?.whopMembershipId ||
        prov.whopPaymentId ||
        prov.whopMembershipId ||
        "None",
      subscriptionStatus: latestPayment?.subscriptionStatus || prov.subscriptionStatus || "inactive",
      source: latestPayment ? "whop_webhook" : "none"
    };
  };

  const formatDate = (raw?: string, fallbackId?: string): string => {
    if (raw) {
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
      }
    }
    if (fallbackId) {
      const idMatch = /^p-custom-(\d{13})$/.exec(fallbackId);
      if (idMatch) {
        const d = new Date(Number(idMatch[1]));
        if (!Number.isNaN(d.getTime())) {
          return d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
        }
      }
    }
    return "Not recorded";
  };

  const formatDateTime = (raw?: string): string => {
    if (!raw) return "—";
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleString("en-ZA", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  const buildBusinessWelcomeGmailUrl = (prov: BusinessProvider): string => {
    const recipient = String(prov.email || "").trim();
    const ownerName = String(prov.ownerName || "").trim() || "Business Owner";
    const businessName = String(prov.name || "").trim() || "your business";
    const subject = "Congratulations! Your Business Has Been Approved on UrbanDash!";
    const body = [
      `Hello ${ownerName},`,
      "",
      "Congratulations!",
      "",
      `We're excited to officially welcome ${businessName} to UrbanDash!`,
      "",
      "Your business application has been reviewed and successfully approved. Your subscription payment has also been confirmed, and your business is now officially part of the UrbanDash platform.",
      "",
      "You can now start connecting with customers, receiving service requests and growing your business through UrbanDash.",
      "",
      "Here's what happens next:",
      "",
      "- Your business profile has been approved.",
      "- Your business can become visible to customers on UrbanDash, subject to your profile and service availability settings.",
      "- You can access your business dashboard.",
      "- You can manage your services, bookings and customer interactions directly through the platform.",
      "",
      "We're thrilled to have you on board and look forward to helping your business grow.",
      "",
      "Welcome to UrbanDash!",
      "",
      "Kind regards,",
      "",
      "The UrbanDash Team",
      "https://www.urbandash.app/"
    ].join("\n");

    return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
      recipient
    )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const loadAllAdminData = async () => {
    if (!isVerifiedAdminUser(adminUser)) {
      setAdminActionNotice({
        type: "error",
        text: "Access denied. Only verified administrator urbandashapp@gmail.com may view admin data."
      });
      return;
    }
    setIsAdminLoading(true);
    setAdminActionNotice(null);
    try {
      const [remoteProviders, paymentRecords, bookingsRes, reviewsRes] = await Promise.all([
        getProvidersFromFirestore(),
        getWhopPaymentsFromFirestore(),
        getBookingsFromFirestore({ role: "admin" }),
        getReviewsFromFirestore()
      ]);

      const sortedProviders = [...remoteProviders].sort((a, b) =>
        String(b.applicationDate || b.createdAt || b.updatedAt || b.id).localeCompare(
          String(a.applicationDate || a.createdAt || a.updatedAt || a.id)
        )
      );
      const sortedPayments = [...paymentRecords].sort((a, b) =>
        String(b.updatedAt || b.verifiedAt || b.id).localeCompare(
          String(a.updatedAt || a.verifiedAt || a.id)
        )
      );
      const sortedBookings = [...(bookingsRes.data || [])].sort((a, b) =>
        String(b.createdAt || b.scheduledTime || b.id).localeCompare(
          String(a.createdAt || a.scheduledTime || a.id)
        )
      );
      const sortedReviews = [...(reviewsRes.data || [])].sort((a, b) =>
        String(b.createdAt || b.id).localeCompare(String(a.createdAt || a.id))
      );

      setAdminProviders(sortedProviders);
      setAdminWhopPayments(sortedPayments);
      setAdminBookings(sortedBookings);
      setAdminReviews(sortedReviews);
      setLastSyncedAt(
        new Date().toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      );
    } catch {
      setAdminActionNotice({
        type: "error",
        text: "Unable to load live data from Firestore. Please check your connection and permissions."
      });
    } finally {
      setIsAdminLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && isAdminUser) {
      void loadAllAdminData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isAdminUser]);

  const handleAdminApproval = async (
    providerId: string,
    status: "approved" | "rejected",
    options?: { confirmPaymentPaid?: boolean }
  ) => {
    if (!isVerifiedAdminUser(adminUser)) {
      setAdminActionNotice({
        type: "error",
        text: "Unauthorized: only verified administrator urbandashapp@gmail.com can perform this action."
      });
      return;
    }
    const targetProv = adminProviders.find((p) => p.id === providerId);
    if (!targetProv) return;

    setAdminActionNotice(null);
    setAdminActionBusyId(providerId);
    const result = await updateProviderApprovalInFirestore(providerId, status, options);
    setAdminActionBusyId(null);

    if (!result.ok) {
      setAdminActionNotice({
        type: "error",
        text: result.error || "Could not update approval status in Firestore."
      });
      return;
    }

    const patch: Partial<BusinessProvider> = {
      approvalStatus: status,
      isApproved: status === "approved",
      updatedAt: result.timestamp,
      ...(status === "approved"
        ? {
            approvedAt: result.timestamp,
            approvedBy: result.adminEmail,
            subscriptionStatus: "active",
            ...(options?.confirmPaymentPaid
              ? { paymentStatus: "paid", paidAt: result.timestamp }
              : {})
          }
        : { rejectedAt: result.timestamp, rejectedBy: result.adminEmail })
    };

    setAdminProviders((prev) => prev.map((p) => (p.id === providerId ? { ...p, ...patch } : p)));
    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) {
        const list: BusinessProvider[] = JSON.parse(saved);
        const updated = list.map((p) => (p.id === providerId ? { ...p, ...patch } : p));
        localStorage.setItem("service_map_registered_businesses", JSON.stringify(updated));
        window.dispatchEvent(new Event("businesses-updated"));
      }
    } catch {
      // ignore storage failure
    }
    setAdminActionNotice({
      type: "success",
      text: options?.confirmPaymentPaid
        ? `${targetProv.name} has been approved and marked paid by ${result.adminEmail}.`
        : `${targetProv.name} has been ${status} by ${result.adminEmail}.`
    });
  };

  const handleCancellationDecision = async (
    providerId: string,
    decision: "approved" | "declined"
  ) => {
    if (!isVerifiedAdminUser(adminUser)) return;
    const targetProv = adminProviders.find((p) => p.id === providerId);
    if (!targetProv) return;

    setAdminActionNotice(null);
    setAdminActionBusyId(providerId);
    const result = await updateCancellationRequestDecisionInFirestore(providerId, decision);
    setAdminActionBusyId(null);

    if (!result.ok) {
      setAdminActionNotice({
        type: "error",
        text: result.error || "Could not update cancellation request in Firestore."
      });
      return;
    }

    const patch: Partial<BusinessProvider> =
      decision === "approved"
        ? {
            cancellationRequested: true,
            cancellationRequestStatus: "approved",
            cancelAtPeriodEnd: true,
            subscriptionStatus: "cancelled",
            paymentStatus: "cancelled",
            subscriptionEndDate: result.timestamp,
            updatedAt: result.timestamp
          }
        : {
            cancellationRequested: false,
            cancellationRequestStatus: "declined",
            updatedAt: result.timestamp
          };

    setAdminProviders((prev) => prev.map((p) => (p.id === providerId ? { ...p, ...patch } : p)));
    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) {
        const list: BusinessProvider[] = JSON.parse(saved);
        localStorage.setItem(
          "service_map_registered_businesses",
          JSON.stringify(list.map((p) => (p.id === providerId ? { ...p, ...patch } : p)))
        );
        window.dispatchEvent(new Event("businesses-updated"));
      }
    } catch {
      // ignore storage error
    }
    setAdminActionNotice({
      type: "success",
      text:
        decision === "approved"
          ? `Approved subscription cancellation for ${targetProv.name}.`
          : `Declined cancellation request for ${targetProv.name}.`
    });
  };

  const handleDeleteProvider = async (providerId: string) => {
    if (!isVerifiedAdminUser(adminUser)) return;
    const targetProv = adminProviders.find((p) => p.id === providerId);
    if (!targetProv) return;

    setAdminActionNotice(null);
    setAdminActionBusyId(providerId);
    const ok = await deleteProviderFromFirestore(providerId);
    setAdminActionBusyId(null);
    setConfirmDeleteProviderId(null);

    if (!ok) {
      setAdminActionNotice({
        type: "error",
        text: `Failed to delete ${targetProv.name} from Firestore.`
      });
      return;
    }

    setAdminProviders((prev) => prev.filter((p) => p.id !== providerId));
    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) {
        const list: BusinessProvider[] = JSON.parse(saved);
        localStorage.setItem(
          "service_map_registered_businesses",
          JSON.stringify(list.filter((p) => p.id !== providerId))
        );
        window.dispatchEvent(new Event("businesses-updated"));
      }
    } catch {
      // ignore storage failure
    }
    setAdminActionNotice({
      type: "success",
      text: `${targetProv.name} was permanently removed from Firestore.`
    });
  };

  // Enriched provider metrics
  const enrichedProviders = useMemo(() => {
    return adminProviders.map((prov) => ({
      prov,
      payment: getVerifiedPaymentForProvider(prov),
      effectiveStatus: (prov.approvalStatus === "pending" ||
      prov.approvalStatus === "pending_review" ||
      prov.approvalStatus === "rejected" ||
      prov.approvalStatus === "approved"
        ? prov.approvalStatus
        : prov.isApproved === false
          ? "pending"
          : "approved") as "pending" | "pending_review" | "approved" | "rejected"
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminProviders, adminWhopPayments]);

  const pendingCount = enrichedProviders.filter(
    (i) => i.effectiveStatus === "pending" || i.effectiveStatus === "pending_review"
  ).length;
  const approvedCount = enrichedProviders.filter((i) => i.effectiveStatus === "approved").length;
  const rejectedCount = enrichedProviders.filter((i) => i.effectiveStatus === "rejected").length;
  const paidProvidersCount = enrichedProviders.filter((i) => i.payment.state === "paid").length;

  const filteredProviders = useMemo(() => {
    const q = providerSearch.trim().toLowerCase();
    return enrichedProviders.filter((item) => {
      if (
        providerFilter === "pending" &&
        item.effectiveStatus !== "pending" &&
        item.effectiveStatus !== "pending_review"
      )
        return false;
      if (providerFilter === "approved" && item.effectiveStatus !== "approved") return false;
      if (providerFilter === "rejected" && item.effectiveStatus !== "rejected") return false;
      if (providerFilter === "paid" && item.payment.state !== "paid") return false;
      if (providerFilter === "unpaid" && item.payment.state === "paid") return false;
      if (!q) return true;
      return [
        item.prov.name,
        item.prov.ownerName,
        item.prov.email,
        item.prov.phone,
        item.prov.category,
        item.prov.address,
        item.payment.reference
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [enrichedProviders, providerFilter, providerSearch]);

  // Active businesses (approved + active subscription per isBusinessSubscriptionActive)
  const activeBusinesses = useMemo(() => {
    const bookingsByProvider = new Map<string, { total: number; active: number; completed: number }>();
    for (const b of adminBookings) {
      const key = b.providerId || "";
      if (!key) continue;
      const entry = bookingsByProvider.get(key) || { total: 0, active: 0, completed: 0 };
      entry.total += 1;
      if (b.status === "pending" || b.status === "accepted" || b.status === "in_progress") {
        entry.active += 1;
      } else if (b.status === "completed") {
        entry.completed += 1;
      }
      bookingsByProvider.set(key, entry);
    }

    const reviewsByProvider = new Map<string, { count: number; sum: number }>();
    for (const r of adminReviews) {
      const key = r.providerId || "";
      if (!key) continue;
      const entry = reviewsByProvider.get(key) || { count: 0, sum: 0 };
      entry.count += 1;
      entry.sum += Number(r.rating) || 0;
      reviewsByProvider.set(key, entry);
    }

    return enrichedProviders
      .filter(({ prov }) => isBusinessSubscriptionActive(prov))
      .map(({ prov, payment }) => {
        const availability: "online" | "busy" | "offline" = prov.isOffline
          ? "offline"
          : prov.isBusy
            ? "busy"
            : "online";
        const bookingTotals = bookingsByProvider.get(prov.id) || { total: 0, active: 0, completed: 0 };
        const revTotals = reviewsByProvider.get(prov.id);
        const reviewCount = revTotals ? revTotals.count : prov.reviewCount || 0;
        const avgRating = revTotals && revTotals.count > 0 ? revTotals.sum / revTotals.count : prov.rating || 0;
        return {
          prov,
          payment,
          availability,
          totalBookings: bookingTotals.total,
          activeBookings: bookingTotals.active,
          completedBookings: bookingTotals.completed,
          reviewCount,
          avgRating
        };
      });
  }, [enrichedProviders, adminBookings, adminReviews]);

  const activeStats = useMemo(() => {
    const total = activeBusinesses.length;
    const online = activeBusinesses.filter((b) => b.availability === "online").length;
    const busy = activeBusinesses.filter((b) => b.availability === "busy").length;
    const offline = activeBusinesses.filter((b) => b.availability === "offline").length;
    return { total, online, busy, offline };
  }, [activeBusinesses]);

  const filteredActiveBusinesses = useMemo(() => {
    const q = activeBusinessSearch.trim().toLowerCase();
    return activeBusinesses.filter((item) => {
      if (activeAvailabilityFilter !== "all" && item.availability !== activeAvailabilityFilter) {
        return false;
      }
      if (!q) return true;
      return [
        item.prov.name,
        item.prov.ownerName,
        item.prov.email,
        item.prov.phone,
        item.prov.category,
        item.prov.address,
        item.payment.reference
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [activeBusinesses, activeAvailabilityFilter, activeBusinessSearch]);

  // Payment metrics & filtering
  const paymentStats = useMemo(() => {
    const paid = adminWhopPayments.filter((p) => p.paymentStatus === "paid").length;
    const failed = adminWhopPayments.filter(
      (p) => p.paymentStatus === "failed" || p.subscriptionStatus === "failed"
    ).length;
    const linked = adminWhopPayments.filter((p) => Boolean(p.providerId)).length;
    return { total: adminWhopPayments.length, paid, failed, linked };
  }, [adminWhopPayments]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return adminWhopPayments.filter((wp) => {
      const isPaid = wp.paymentStatus === "paid";
      const isFailed = wp.paymentStatus === "failed" || wp.subscriptionStatus === "failed";
      if (paymentFilter === "paid" && !isPaid) return false;
      if (paymentFilter === "failed" && !isFailed) return false;
      if (paymentFilter === "other" && (isPaid || isFailed)) return false;
      if (!q) return true;
      return [
        wp.id,
        wp.providerEmail,
        wp.providerId,
        wp.whopPaymentId,
        wp.whopMembershipId,
        wp.eventType,
        wp.planId
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [adminWhopPayments, paymentFilter, paymentSearch]);

  // Booking metrics & filtering
  const bookingStats = useMemo(() => {
    const active = adminBookings.filter(
      (b) => b.status === "pending" || b.status === "accepted" || b.status === "in_progress"
    ).length;
    const completed = adminBookings.filter((b) => b.status === "completed").length;
    const cancelled = adminBookings.filter(
      (b) => b.status === "declined" || b.status === "cancelled"
    ).length;
    return { total: adminBookings.length, active, completed, cancelled };
  }, [adminBookings]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return adminBookings.filter((b) => {
      if (bookingFilter === "cancelled") {
        if (b.status !== "declined" && b.status !== "cancelled") return false;
      } else if (bookingFilter !== "all" && b.status !== bookingFilter) {
        return false;
      }
      if (!q) return true;
      return [b.id, b.serviceName, b.providerName, b.clientName, b.clientEmail, b.address]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [adminBookings, bookingFilter, bookingSearch]);

  // Review metrics & filtering
  const reviewStats = useMemo(() => {
    const total = adminReviews.length;
    const avg = total > 0 ? adminReviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / total : 0;
    const fiveStar = adminReviews.filter((r) => Number(r.rating) >= 5).length;
    const low = adminReviews.filter((r) => Number(r.rating) <= 2).length;
    return { total, avg, fiveStar, low };
  }, [adminReviews]);

  const filteredReviews = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    if (!q) return adminReviews;
    return adminReviews.filter((r) =>
      [r.providerName, r.clientName, r.serviceName, r.comment]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [adminReviews, reviewSearch]);

  const tabItems: Array<{ id: AdminTab; label: string; icon: typeof Building2; badge?: number }> = [
    { id: "applications", label: "Applications", icon: Building2, badge: pendingCount > 0 ? pendingCount : undefined },
    { id: "active", label: "Active Businesses", icon: Store, badge: activeStats.total > 0 ? activeStats.total : undefined },
    { id: "payments", label: "Whop Payments", icon: CreditCard },
    { id: "bookings", label: "Bookings", icon: Calendar, badge: bookingStats.active > 0 ? bookingStats.active : undefined },
    { id: "reviews", label: "Reviews", icon: Star }
  ];

  return (
    <AnimatePresence>
      {/* Google Verification Gate if admin signed in locally via email/password only */}
      {isOpen && !isAdminUser && allowUnverifiedPrompt && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/55 backdrop-blur-md"
          />
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 15 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 15 }}
            className="relative w-full max-w-md liquid-glass-modal rounded-[2rem] p-6 sm:p-7 z-10 text-left space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold text-black/45 block mb-0.5">
                  Admin Verification Required
                </span>
                <h2 className="text-lg font-black tracking-tight text-black font-heading">
                  Verify Admin Access
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full hover:bg-black/5 text-black/40 hover:text-black cursor-pointer border-none bg-transparent"
                aria-label="Close Admin Verification"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-black/65 leading-relaxed">
              For security, opening the UrbanDash Admin Dashboard requires a verified Google sign-in for{" "}
              <span className="font-bold text-black">urbandashapp@gmail.com</span> before loading any platform data or approving businesses.
            </p>
            {verifyError && (
              <div className="px-3.5 py-2.5 rounded-2xl border bg-red-50 border-red-200 text-red-700 text-xs font-semibold">
                {verifyError}
              </div>
            )}
            <button
              type="button"
              disabled={isVerifyingGoogle}
              onClick={() => void handleVerifyAdminWithGoogle()}
              className="w-full py-3 px-4 rounded-full liquid-glass-btn-dark text-xs font-bold cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              {isVerifyingGoogle ? "Verifying..." : "Continue with Google"}
            </button>
          </motion.div>
        </div>
      )}

      {/* Full UrbanDash Admin Dashboard */}
      {isOpen && isAdminUser && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[110] isolate bg-[#F3F1FA] text-[#1A1830] font-sans flex flex-col overflow-y-auto"
        >
          {/* Subtle ambient color fields so frosted glass cards & sidebar visibly refract depth */}
          <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
            <div className="absolute -top-32 -left-24 w-[34rem] h-[34rem] rounded-full bg-[#6450FF]/20 blur-[110px]" />
            <div className="absolute top-[18%] -right-28 w-[32rem] h-[32rem] rounded-full bg-[#8C78FF]/22 blur-[120px]" />
            <div className="absolute bottom-[-8rem] left-[28%] w-[36rem] h-[36rem] rounded-full bg-[#A596FF]/24 blur-[120px]" />
          </div>

          {/* Sticky Liquid Glass Header matching landing page & BusinessDashboard */}
          <header className="liquid-glass-nav px-4 sm:px-8 py-3.5 sm:py-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 sticky top-0 z-40 shrink-0">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 liquid-glass-surface rounded-full flex items-center justify-center shadow-md overflow-hidden shrink-0">
                <img
                  src="https://lh3.googleusercontent.com/d/1n1ZeKIMw-hAv5Fp_PhqPFt4begFn3kTH"
                  alt="Urban Dash"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-black tracking-tight text-black font-heading leading-tight">
                    Urban Dash Admin
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-500/20 text-[10px] font-bold text-emerald-700">
                    <ShieldCheck size={10} /> Verified
                  </span>
                </div>
                <p className="text-xs text-black/45 font-medium mt-0.5">
                  {adminUser?.email}
                  {lastSyncedAt && <span> • Synced {lastSyncedAt}</span>}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-start md:justify-end">
              <GlassButton
                onClick={() => void loadAllAdminData()}
                disabled={isAdminLoading}
                size="sm"
                glassColor="rgba(0, 0, 0, 0.04)"
                className="text-xs font-extrabold cursor-pointer border border-black/10 text-black disabled:opacity-50"
              >
                <RefreshCw size={12} className={isAdminLoading ? "animate-spin" : ""} />
                {isAdminLoading ? "Syncing..." : "Refresh Data"}
              </GlassButton>
              <GlassButton
                onClick={onClose}
                size="sm"
                glassColor="rgba(0, 0, 0, 0.06)"
                className="text-xs font-extrabold cursor-pointer border border-black/10 text-black"
              >
                <ArrowLeft size={12} />
                Back to App
              </GlassButton>
            </div>
          </header>

          {/* Main Dashboard Shell matching BusinessDashboard */}
          <div className="flex-1 flex flex-col md:flex-row max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 gap-6 sm:gap-8 pb-24 md:pb-12">
            {/* Floating Liquid Glass Sidebar (desktop vertical / mobile bottom bar) */}
            <nav
              aria-label="Admin navigation"
              className="fixed bottom-4 left-4 right-4 md:sticky md:top-28 md:bottom-auto md:left-auto md:right-auto md:self-start md:w-20 shrink-0 z-50 flex flex-row md:flex-col items-center justify-center md:justify-start gap-5 md:mt-2"
            >
              <div className="pointer-events-auto w-full md:w-20 rounded-2xl md:rounded-[2.5rem] px-4 md:px-0 py-2 md:py-8 flex flex-row md:flex-col items-center justify-center md:justify-start gap-6 liquid-glass-premium h-14 md:h-auto md:min-h-[300px]">
                {/* Admin Monogram Disk */}
                <div className="hidden md:flex w-12 h-12 rounded-full liquid-glass-btn-dark items-center justify-center group relative shrink-0">
                  <ShieldCheck size={20} className="text-white" />
                  <span className="absolute left-16 top-1/2 -translate-y-1/2 scale-0 group-hover:scale-100 transition-all duration-200 liquid-glass-btn-dark text-[10px] font-bold px-3 py-1.5 rounded-xl whitespace-nowrap z-50">
                    Admin Console
                  </span>
                </div>

                <div className="hidden md:block w-8 h-[1px] bg-black/10 my-1 shrink-0" />

                <div className="flex flex-row md:flex-col gap-2 sm:gap-4 md:gap-5 justify-around md:justify-start items-center shrink-0 w-full md:w-auto">
                  {tabItems.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        aria-label={tab.label}
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer ${
                          isActive
                            ? "liquid-glass-btn-dark scale-105"
                            : "bg-transparent border border-transparent text-[#1A1830]/45 hover:text-[#1A1830] hover:bg-white/55 hover:border-white/75"
                        }`}
                      >
                        <Icon size={18} />
                        <span className="absolute bottom-16 left-1/2 -translate-x-1/2 md:bottom-auto md:left-16 md:top-1/2 md:-translate-y-1/2 scale-0 group-hover:scale-100 transition-all duration-200 liquid-glass-btn-dark text-[10px] font-bold px-3 py-1.5 rounded-xl whitespace-nowrap z-50">
                          {tab.label}
                        </span>
                        {tab.badge !== undefined && (
                          <span
                            className={`absolute -top-1.5 -right-1.5 text-white text-[9px] font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-white/80 shadow-sm tabular-nums ${
                              tab.id === "applications"
                                ? "bg-amber-600/90 backdrop-blur-md"
                                : tab.id === "active"
                                  ? "bg-emerald-600/90 backdrop-blur-md"
                                  : "liquid-glass-btn-dark"
                            }`}
                          >
                            {tab.badge > 99 ? "99+" : tab.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </nav>

            {/* Core Dashboard Content */}
            <main className="flex-1 min-w-0 space-y-6">
              {adminActionNotice && (
                <div
                  className={`px-4 py-3 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 ${
                    adminActionNotice.type === "error"
                      ? "bg-red-50 border-red-200 text-red-700"
                      : "bg-emerald-50 border-emerald-200 text-emerald-800"
                  }`}
                >
                  <span>{adminActionNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => setAdminActionNotice(null)}
                    className="p-1 rounded-full hover:bg-black/5 border-none bg-transparent cursor-pointer text-current"
                    aria-label="Dismiss notice"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <AnimatePresence mode="wait">
                {/* 1. BUSINESS APPLICATIONS & APPROVALS TAB */}
                {activeTab === "applications" && (
                  <motion.div
                    key="admin-tab-applications"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-6"
                  >
                    {/* Bento KPI Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <button
                        type="button"
                        onClick={() => setProviderFilter("all")}
                        className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden text-left cursor-pointer border-none hover:shadow-md transition-shadow"
                      >
                        <span className="text-[11px] font-semibold text-black/50 block">Total Businesses</span>
                        <span className="text-3xl font-black text-black block tabular-nums">
                          {adminProviders.length}
                        </span>
                        <p className="text-[11px] text-black/50 font-medium">Registered in Firestore</p>
                        <div className="absolute right-4 bottom-4 w-10 h-10 bg-black/5 rounded-full flex items-center justify-center pointer-events-none">
                          <Building2 size={16} className="text-black/45" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setProviderFilter("pending")}
                        className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden text-left cursor-pointer border-none hover:shadow-md transition-shadow"
                      >
                        <span className="text-[11px] font-semibold text-black/50 block">Pending Review</span>
                        <span className="text-3xl font-black text-amber-700 block tabular-nums">
                          {pendingCount}
                        </span>
                        <p className="text-[11px] text-amber-700 font-semibold">Awaiting approval</p>
                        <div className="absolute right-4 bottom-4 w-10 h-10 bg-amber-50 rounded-full flex items-center justify-center pointer-events-none">
                          <Clock size={16} className="text-amber-600" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setProviderFilter("paid")}
                        className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden text-left cursor-pointer border-none hover:shadow-md transition-shadow"
                      >
                        <span className="text-[11px] font-semibold text-black/50 block">Verified Paid</span>
                        <span className="text-3xl font-black text-emerald-700 block tabular-nums">
                          {paidProvidersCount}
                        </span>
                        <p className="text-[11px] text-emerald-700 font-semibold">Whop payment verified</p>
                        <div className="absolute right-4 bottom-4 w-10 h-10 bg-emerald-50 rounded-full flex items-center justify-center pointer-events-none">
                          <CreditCard size={16} className="text-emerald-600" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setProviderFilter("approved")}
                        className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden text-left cursor-pointer border-none hover:shadow-md transition-shadow"
                      >
                        <span className="text-[11px] font-semibold text-black/50 block">Live on Map</span>
                        <span className="text-3xl font-black text-black block tabular-nums">
                          {approvedCount}
                        </span>
                        <p className="text-[11px] text-black/50 font-medium">
                          {rejectedCount} rejected
                        </p>
                        <div className="absolute right-4 bottom-4 w-10 h-10 bg-emerald-50 rounded-full flex items-center justify-center pointer-events-none">
                          <Check size={16} className="text-emerald-600" />
                        </div>
                      </button>
                    </div>

                    {/* Section Header, Search & Filters */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-black tracking-tight text-black font-heading">
                          Business Applications
                        </h2>
                        <p className="text-xs text-black/50 font-medium">
                          Review, verify Whop payment status, and approve or reject service providers.
                        </p>
                      </div>
                      <div className="relative w-full lg:w-72">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black/35" />
                        <input
                          type="text"
                          value={providerSearch}
                          onChange={(e) => setProviderSearch(e.target.value)}
                          placeholder="Search business, owner, email..."
                          className="w-full pl-9 pr-4 py-2.5 rounded-2xl liquid-glass-input text-xs font-semibold text-[#1A1830] placeholder:text-[#1A1830]/40"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { key: "all", label: `All (${adminProviders.length})` },
                          { key: "pending", label: `Pending (${pendingCount})` },
                          { key: "paid", label: `Paid (${paidProvidersCount})` },
                          { key: "unpaid", label: `Unpaid (${adminProviders.length - paidProvidersCount})` },
                          { key: "approved", label: `Approved (${approvedCount})` },
                          { key: "rejected", label: `Rejected (${rejectedCount})` }
                        ] as Array<{ key: ApplicationFilter; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setProviderFilter(opt.key)}
                          className={`px-3.5 py-2 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                            providerFilter === opt.key
                              ? "liquid-glass-btn-dark"
                              : "liquid-glass-btn text-[#1A1830]/70 hover:text-[#1A1830]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {/* Applications List */}
                    <div className="space-y-4">
                      {isAdminLoading ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center">
                          <p className="text-xs font-semibold text-black/50">
                            Loading business applications from Firestore...
                          </p>
                        </div>
                      ) : filteredProviders.length === 0 ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center">
                          <p className="text-xs font-semibold text-black/50">
                            No business applications match your current filter.
                          </p>
                        </div>
                      ) : (
                        filteredProviders.map(({ prov, payment, effectiveStatus }) => {
                          const isExpanded = expandedAdminProviderId === prov.id;
                          const isBusy = adminActionBusyId === prov.id;
                          const isConfirmingDelete = confirmDeleteProviderId === prov.id;

                          return (
                            <div
                              key={prov.id}
                              className="p-4 sm:p-6 liquid-glass-premium rounded-3xl space-y-4 transition-all"
                            >
                              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                <div className="flex items-start gap-4 min-w-0 flex-1">
                                  <div className="w-12 h-12 rounded-2xl liquid-glass-btn-dark flex items-center justify-center shrink-0 overflow-hidden">
                                    {prov.logoUrl || prov.profileImageUrl ? (
                                      <img
                                        src={prov.logoUrl || prov.profileImageUrl}
                                        alt={prov.name}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <span className="font-black text-base font-heading">
                                        {prov.name.slice(0, 1).toUpperCase()}
                                      </span>
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-black text-sm sm:text-base text-black font-heading truncate">
                                        {prov.name}
                                      </span>
                                      <span
                                        className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                                          effectiveStatus === "pending" || effectiveStatus === "pending_review"
                                            ? "bg-amber-100 text-amber-800"
                                            : effectiveStatus === "rejected"
                                              ? "bg-red-100 text-red-700"
                                              : "bg-emerald-100 text-emerald-800"
                                        }`}
                                      >
                                        {effectiveStatus === "pending_review" ? "Pending Review" : effectiveStatus}
                                      </span>
                                      <span
                                        className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                                          payment.state === "paid"
                                            ? "bg-emerald-100 text-emerald-800"
                                            : payment.state === "failed" || payment.state === "refunded"
                                              ? "bg-red-100 text-red-700"
                                              : payment.state === "cancelled"
                                                ? "bg-amber-100 text-amber-800"
                                                : "bg-black/8 text-black/60"
                                        }`}
                                      >
                                        {payment.state === "paid"
                                          ? "Whop Paid"
                                          : payment.state === "failed"
                                            ? "Payment Failed"
                                            : payment.state === "refunded"
                                              ? "Refunded"
                                              : payment.state === "cancelled"
                                                ? "Cancelled"
                                                : "Unpaid"}
                                      </span>
                                      {prov.cancellationRequested && prov.cancellationRequestStatus === "pending" && (
                                        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-red-100 text-red-700">
                                          Cancel Request
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-black/60 font-medium">
                                      <span className="inline-flex items-center gap-1.5">
                                        <User size={12} className="text-black/40" />
                                        {prov.ownerName || "Owner"}
                                      </span>
                                      <span className="inline-flex items-center gap-1.5">
                                        <Mail size={12} className="text-black/40" />
                                        {prov.email || "No email"}
                                      </span>
                                      <span className="inline-flex items-center gap-1.5">
                                        <Phone size={12} className="text-black/40" />
                                        {prov.phone || "No phone"}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-black/45 font-medium capitalize">
                                      {prov.category} • Applied {formatDate(prov.applicationDate || prov.createdAt || prov.updatedAt, prov.id)} • Sub: {payment.subscriptionStatus} • Ref:{" "}
                                      <span className="font-mono text-[10px] text-black/65">{payment.reference}</span>
                                    </p>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  {Boolean(prov.email?.trim()) &&
                                    (payment.state === "paid" || effectiveStatus === "approved") && (
                                      <a
                                        href={buildBusinessWelcomeGmailUrl(prov)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Open pre-filled Gmail welcome email to ${prov.email}`}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-btn text-[11px] font-bold no-underline cursor-pointer"
                                      >
                                        <Mail size={12} />
                                        Email Business
                                      </a>
                                    )}
                                  <button
                                    type="button"
                                    onClick={() => setExpandedAdminProviderId(isExpanded ? null : prov.id)}
                                    className="px-3.5 py-2 rounded-full liquid-glass-btn text-[11px] font-bold cursor-pointer"
                                  >
                                    {isExpanded ? "Hide Details" : "Details"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Manually approve and activate business listing"
                                    onClick={() => void handleAdminApproval(prov.id, "approved")}
                                    className="px-4 py-2 rounded-full liquid-glass-btn-dark text-[11px] font-bold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                  >
                                    {isBusy ? "Saving..." : "Approve"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleAdminApproval(prov.id, "rejected")}
                                    className="px-3.5 py-2 rounded-full liquid-glass-btn-danger text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    Reject
                                  </button>
                                  {isConfirmingDelete ? (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleDeleteProvider(prov.id)}
                                        className="px-3 py-2 rounded-full liquid-glass-btn-danger-solid text-[11px] font-bold cursor-pointer"
                                      >
                                        Confirm Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteProviderId(null)}
                                        className="px-2.5 py-2 rounded-full liquid-glass-btn text-[11px] font-bold text-[#1A1830]/70 hover:text-[#1A1830] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteProviderId(prov.id)}
                                      className="p-2 rounded-full liquid-glass-btn text-[#1A1830]/50 hover:text-red-600 cursor-pointer"
                                      title="Delete business"
                                      aria-label={`Delete ${prov.name}`}
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="pt-4 border-t border-black/8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-black/70">
                                  <div>
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">Document ID</span>
                                    <span className="font-mono text-[11px] text-black break-all">{prov.id}</span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">Service Address</span>
                                    <span className="font-medium text-black">{prov.address || "—"}</span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">Coordinates & Radius</span>
                                    <span className="font-medium text-black tabular-nums">
                                      {typeof prov.lat === "number" && typeof prov.lng === "number"
                                        ? `${prov.lat.toFixed(4)}, ${prov.lng.toFixed(4)}`
                                        : "Not pinned"}
                                      {prov.serviceRadiusKm ? ` • ${prov.serviceRadiusKm} km` : ""}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">Payment Source</span>
                                    <span className="font-medium text-black">
                                      {payment.source === "whop_webhook"
                                        ? "Verified Whop webhook"
                                        : payment.source === "provider_record"
                                          ? "Server-locked Whop record"
                                          : "No verified payment"}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">Banking Details</span>
                                    <span className="font-medium text-black">
                                      {prov.hasBankingDetails ? "Configured" : "Not provided"}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">Rate & Status</span>
                                    <span className="font-medium text-black">
                                      {formatZar(prov.priceHour || 0)}/hr • {prov.isOffline ? "Offline" : prov.isBusy ? "Busy" : "Online"}
                                    </span>
                                  </div>
                                  {prov.accessRequestedAt && (
                                    <div className="sm:col-span-2 lg:col-span-3 text-amber-800 bg-amber-50/70 border border-amber-200/70 rounded-2xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                                      <span>
                                        <Clock size={13} className="inline mr-1.5 -mt-0.5" />
                                        Access requested by{" "}
                                        <span className="font-bold">
                                          {prov.accessRequestedEmail || prov.email || "provider"}
                                        </span>{" "}
                                        on {formatDateTime(prov.accessRequestedAt)}
                                      </span>
                                      {payment.state !== "paid" && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void handleAdminApproval(prov.id, "approved", {
                                              confirmPaymentPaid: true
                                            })
                                          }
                                          className="px-3 py-1.5 rounded-full liquid-glass-btn-success text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                        >
                                          Approve &amp; Mark Paid
                                        </button>
                                      )}
                                    </div>
                                  )}
                                  {prov.approvedBy && (
                                    <div className="sm:col-span-2 lg:col-span-3 text-emerald-800 bg-emerald-50/70 border border-emerald-200/70 rounded-2xl px-3.5 py-2">
                                      <CheckCircle2 size={13} className="inline mr-1.5 -mt-0.5" />
                                      Approved by <span className="font-bold">{prov.approvedBy}</span> on{" "}
                                      {formatDateTime(prov.approvedAt)}
                                    </div>
                                  )}
                                  {prov.cancellationRequested && prov.cancellationReason && (
                                    <div className="sm:col-span-2 lg:col-span-3 text-red-800 bg-red-50/75 border border-red-200/80 rounded-2xl px-3.5 py-2.5 space-y-2">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="font-bold">
                                          Cancellation requested{" "}
                                          {prov.cancellationRequestedAt
                                            ? `on ${formatDateTime(prov.cancellationRequestedAt)}`
                                            : ""}
                                          {prov.cancellationRequestStatus ? ` (${prov.cancellationRequestStatus})` : ""}
                                        </div>
                                        {prov.cancellationRequestStatus === "pending" && (
                                          <div className="flex items-center gap-2">
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={() => void handleCancellationDecision(prov.id, "approved")}
                                              className="px-3 py-1 rounded-full liquid-glass-btn-danger-solid text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                            >
                                              Approve Cancellation
                                            </button>
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={() => void handleCancellationDecision(prov.id, "declined")}
                                              className="px-3 py-1 rounded-full liquid-glass-btn text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                            >
                                              Decline
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                      <p className="text-xs text-red-900/90 whitespace-pre-wrap">
                                        Reason: {prov.cancellationReason}
                                      </p>
                                    </div>
                                  )}
                                  {prov.rejectedBy && (
                                    <div className="sm:col-span-2 lg:col-span-3 text-red-700 bg-red-50/70 border border-red-200/70 rounded-2xl px-3.5 py-2">
                                      Rejected by <span className="font-bold">{prov.rejectedBy}</span> on{" "}
                                      {formatDateTime(prov.rejectedAt)}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </motion.div>
                )}

                {/* 1B. ACTIVE BUSINESSES TAB */}
                {activeTab === "active" && (
                  <motion.div
                    key="admin-tab-active"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-6"
                  >
                    {/* Bento KPI Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <button
                        type="button"
                        onClick={() => setActiveAvailabilityFilter("all")}
                        className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden text-left cursor-pointer border-none hover:shadow-md transition-shadow"
                      >
                        <span className="text-[11px] font-semibold text-black/50 block">Active Businesses</span>
                        <span className="text-3xl font-black text-black block tabular-nums">
                          {activeStats.total}
                        </span>
                        <p className="text-[11px] text-black/50 font-medium">Approved &amp; subscribed</p>
                        <div className="absolute right-4 bottom-4 w-10 h-10 bg-black/5 rounded-full flex items-center justify-center pointer-events-none">
                          <Store size={16} className="text-black/45" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveAvailabilityFilter("online")}
                        className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden text-left cursor-pointer border-none hover:shadow-md transition-shadow"
                      >
                        <span className="text-[11px] font-semibold text-black/50 block">Online Now</span>
                        <span className="text-3xl font-black text-emerald-700 block tabular-nums">
                          {activeStats.online}
                        </span>
                        <p className="text-[11px] text-emerald-700 font-semibold">Accepting bookings</p>
                        <div className="absolute right-4 bottom-4 w-10 h-10 bg-emerald-50 rounded-full flex items-center justify-center pointer-events-none">
                          <CheckCircle2 size={16} className="text-emerald-600" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveAvailabilityFilter("busy")}
                        className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden text-left cursor-pointer border-none hover:shadow-md transition-shadow"
                      >
                        <span className="text-[11px] font-semibold text-black/50 block">Currently Busy</span>
                        <span className="text-3xl font-black text-amber-700 block tabular-nums">
                          {activeStats.busy}
                        </span>
                        <p className="text-[11px] text-amber-700 font-semibold">On active jobs</p>
                        <div className="absolute right-4 bottom-4 w-10 h-10 bg-amber-50 rounded-full flex items-center justify-center pointer-events-none">
                          <Clock size={16} className="text-amber-600" />
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveAvailabilityFilter("offline")}
                        className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden text-left cursor-pointer border-none hover:shadow-md transition-shadow"
                      >
                        <span className="text-[11px] font-semibold text-black/50 block">Offline</span>
                        <span className="text-3xl font-black text-black/65 block tabular-nums">
                          {activeStats.offline}
                        </span>
                        <p className="text-[11px] text-black/50 font-medium">Temporarily unavailable</p>
                        <div className="absolute right-4 bottom-4 w-10 h-10 bg-black/5 rounded-full flex items-center justify-center pointer-events-none">
                          <Building2 size={16} className="text-black/40" />
                        </div>
                      </button>
                    </div>

                    {/* Section Header, Search & Availability Filters */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-black tracking-tight text-black font-heading">
                          Active Businesses
                        </h2>
                        <p className="text-xs text-black/50 font-medium">
                          Live approved service providers with active subscriptions visible to customers on UrbanDash.
                        </p>
                      </div>
                      <div className="relative w-full lg:w-72">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black/35" />
                        <input
                          type="text"
                          value={activeBusinessSearch}
                          onChange={(e) => setActiveBusinessSearch(e.target.value)}
                          placeholder="Search active business, owner, area..."
                          className="w-full pl-9 pr-4 py-2.5 rounded-2xl liquid-glass-input text-xs font-semibold text-[#1A1830] placeholder:text-[#1A1830]/40"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { key: "all", label: `All Active (${activeStats.total})` },
                          { key: "online", label: `Online (${activeStats.online})` },
                          { key: "busy", label: `Busy (${activeStats.busy})` },
                          { key: "offline", label: `Offline (${activeStats.offline})` }
                        ] as Array<{ key: ActiveAvailabilityFilter; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setActiveAvailabilityFilter(opt.key)}
                          className={`px-3.5 py-2 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                            activeAvailabilityFilter === opt.key
                              ? "liquid-glass-btn-dark"
                              : "liquid-glass-btn text-[#1A1830]/70 hover:text-[#1A1830]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {/* Active Businesses List */}
                    <div className="space-y-4">
                      {isAdminLoading ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center">
                          <p className="text-xs font-semibold text-black/50">
                            Loading active businesses from Firestore...
                          </p>
                        </div>
                      ) : filteredActiveBusinesses.length === 0 ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center space-y-1.5">
                          <p className="text-xs font-semibold text-black/60">
                            {activeStats.total === 0
                              ? "No businesses are currently active."
                              : "No active businesses match your current filter."}
                          </p>
                          <p className="text-[11px] text-black/45">
                            Businesses appear here once approved with an active subscription.
                          </p>
                        </div>
                      ) : (
                        filteredActiveBusinesses.map(
                          ({
                            prov,
                            payment,
                            availability,
                            totalBookings,
                            activeBookings,
                            completedBookings,
                            reviewCount,
                            avgRating
                          }) => {
                            const isExpanded = expandedActiveBusinessId === prov.id;
                            const isBusyAction = adminActionBusyId === prov.id;

                            return (
                              <div
                                key={prov.id}
                                className="p-4 sm:p-6 liquid-glass-premium rounded-3xl space-y-4 transition-all"
                              >
                                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                  <div className="flex items-start gap-4 min-w-0 flex-1">
                                    <div className="w-12 h-12 rounded-2xl liquid-glass-btn-dark flex items-center justify-center shrink-0 overflow-hidden">
                                      {prov.logoUrl || prov.profileImageUrl ? (
                                        <img
                                          src={prov.logoUrl || prov.profileImageUrl}
                                          alt={prov.name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <span className="font-black text-base font-heading">
                                          {prov.name.slice(0, 1).toUpperCase()}
                                        </span>
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-black text-sm sm:text-base text-black font-heading truncate">
                                          {prov.name}
                                        </span>
                                        <span
                                          className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                                            availability === "online"
                                              ? "bg-emerald-100 text-emerald-800"
                                              : availability === "busy"
                                                ? "bg-amber-100 text-amber-800"
                                                : "bg-black/8 text-black/60"
                                          }`}
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${
                                              availability === "online"
                                                ? "bg-emerald-500"
                                                : availability === "busy"
                                                  ? "bg-amber-500"
                                                  : "bg-black/40"
                                            }`}
                                          />
                                          {availability}
                                        </span>
                                        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                                          {payment.state === "paid" ? "Whop Paid" : "Sub Active"}
                                        </span>
                                        <span className="text-[10px] font-bold capitalize px-2.5 py-0.5 rounded-full bg-black/5 text-black/65">
                                          {prov.category}
                                        </span>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-black/60 font-medium">
                                        <span className="inline-flex items-center gap-1.5">
                                          <User size={12} className="text-black/40" />
                                          {prov.ownerName || "Owner"}
                                        </span>
                                        <span className="inline-flex items-center gap-1.5">
                                          <Mail size={12} className="text-black/40" />
                                          {prov.email || "No email"}
                                        </span>
                                        <span className="inline-flex items-center gap-1.5">
                                          <Phone size={12} className="text-black/40" />
                                          {prov.phone || "No phone"}
                                        </span>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-black/50 font-medium">
                                        <span className="inline-flex items-center gap-1">
                                          <MapPin size={11} className="text-black/35" />
                                          {prov.address || "Address not pinned"}
                                        </span>
                                        <span className="inline-flex items-center gap-1 tabular-nums">
                                          <Star size={11} className="fill-amber-500 text-amber-500" />
                                          {reviewCount > 0 ? `${avgRating.toFixed(1)} (${reviewCount})` : "No reviews"}
                                        </span>
                                        <span className="tabular-nums">
                                          {totalBookings} booking{totalBookings === 1 ? "" : "s"}
                                          {activeBookings > 0 ? ` (${activeBookings} active)` : ""}
                                          {completedBookings > 0 ? ` • ${completedBookings} completed` : ""}
                                        </span>
                                        <span className="tabular-nums font-semibold text-black/70">
                                          {formatZar(prov.priceHour || 0)}/hr
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    {Boolean(prov.email?.trim()) && (
                                      <a
                                        href={buildBusinessWelcomeGmailUrl(prov)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Open pre-filled Gmail welcome email to ${prov.email}`}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-btn text-[11px] font-bold no-underline cursor-pointer"
                                      >
                                        <Mail size={12} />
                                        Email Business
                                      </a>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedActiveBusinessId(isExpanded ? null : prov.id)
                                      }
                                      className="px-3.5 py-2 rounded-full liquid-glass-btn text-[11px] font-bold cursor-pointer"
                                    >
                                      {isExpanded ? "Hide Details" : "Details"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusyAction}
                                      onClick={() => void handleAdminApproval(prov.id, "rejected")}
                                      className="px-3.5 py-2 rounded-full liquid-glass-btn-danger text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                      title="Suspend listing and remove from live map"
                                    >
                                      {isBusyAction ? "Saving..." : "Deactivate"}
                                    </button>
                                  </div>
                                </div>

                                {isExpanded && (
                                  <div className="pt-4 border-t border-black/8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-black/70">
                                    <div>
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">
                                        Document ID
                                      </span>
                                      <span className="font-mono text-[11px] text-black break-all">
                                        {prov.id}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">
                                        Coordinates &amp; Radius
                                      </span>
                                      <span className="font-medium text-black tabular-nums">
                                        {typeof prov.lat === "number" && typeof prov.lng === "number"
                                          ? `${prov.lat.toFixed(4)}, ${prov.lng.toFixed(4)}`
                                          : "Not pinned"}
                                        {prov.serviceRadiusKm ? ` • ${prov.serviceRadiusKm} km` : ""}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">
                                        Approved
                                      </span>
                                      <span className="font-medium text-black">
                                        {prov.approvedAt ? formatDateTime(prov.approvedAt) : formatDate(prov.applicationDate || prov.createdAt, prov.id)}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">
                                        Subscription Status
                                      </span>
                                      <span className="font-medium text-black capitalize">
                                        {payment.subscriptionStatus || prov.subscriptionStatus || "active"}
                                        {prov.nextBillingDate
                                          ? ` • Renews ${formatDate(prov.nextBillingDate)}`
                                          : prov.subscriptionEndDate
                                            ? ` • Ends ${formatDate(prov.subscriptionEndDate)}`
                                            : ""}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">
                                        Payment Reference
                                      </span>
                                      <span className="font-mono text-[11px] text-black break-all">
                                        {payment.reference}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-black/40 block">
                                        Banking Details
                                      </span>
                                      <span className="font-medium text-black">
                                        {prov.hasBankingDetails ? "Configured" : "Not provided"}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          }
                        )
                      )}
                    </div>
                  </motion.div>
                )}

                {/* 2. WHOP PAYMENTS TAB */}
                {activeTab === "payments" && (
                  <motion.div
                    key="admin-tab-payments"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-6"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Total Records</span>
                        <span className="text-3xl font-black text-black block tabular-nums">{paymentStats.total}</span>
                        <p className="text-[11px] text-black/50 font-medium">From whop_payments</p>
                      </div>
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Verified Paid</span>
                        <span className="text-3xl font-black text-emerald-700 block tabular-nums">{paymentStats.paid}</span>
                        <p className="text-[11px] text-emerald-700 font-semibold">Ready for approval</p>
                      </div>
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Failed / Inactive</span>
                        <span className="text-3xl font-black text-red-600 block tabular-nums">{paymentStats.failed}</span>
                        <p className="text-[11px] text-black/50 font-medium">Requires follow-up</p>
                      </div>
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Linked Providers</span>
                        <span className="text-3xl font-black text-black block tabular-nums">{paymentStats.linked}</span>
                        <p className="text-[11px] text-black/50 font-medium">Matched to business ID</p>
                      </div>
                    </div>

                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-black tracking-tight text-black font-heading">
                          Whop Payment Ledger
                        </h2>
                        <p className="text-xs text-black/50 font-medium">
                          Server-verified webhook payment records for partner subscriptions.
                        </p>
                      </div>
                      <div className="relative w-full lg:w-72">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black/35" />
                        <input
                          type="text"
                          value={paymentSearch}
                          onChange={(e) => setPaymentSearch(e.target.value)}
                          placeholder="Search email, payment ID, event..."
                          className="w-full pl-9 pr-4 py-2.5 rounded-2xl liquid-glass-input text-xs font-semibold text-[#1A1830] placeholder:text-[#1A1830]/40"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(["all", "paid", "failed", "other"] as PaymentFilter[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setPaymentFilter(key)}
                          className={`px-3.5 py-2 rounded-full text-[11px] font-bold capitalize transition-all cursor-pointer ${
                            paymentFilter === key
                              ? "liquid-glass-btn-dark"
                              : "liquid-glass-btn text-[#1A1830]/70 hover:text-[#1A1830]"
                          }`}
                        >
                          {key}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-3">
                      {isAdminLoading ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center text-xs font-semibold text-black/50">
                          Loading payment records...
                        </div>
                      ) : filteredPayments.length === 0 ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center text-xs font-semibold text-black/50">
                          No Whop payment records found.
                        </div>
                      ) : (
                        filteredPayments.map((wp) => (
                          <div
                            key={wp.id}
                            className="p-4 sm:p-5 liquid-glass-premium rounded-3xl flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-sm text-black truncate">
                                  {wp.providerEmail || wp.providerId || wp.id}
                                </span>
                                <span
                                  className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                                    wp.refunded
                                      ? "bg-red-100 text-red-700"
                                      : wp.paymentStatus === "paid"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : wp.paymentStatus === "failed"
                                          ? "bg-red-100 text-red-700"
                                          : wp.paymentStatus === "cancelled"
                                            ? "bg-amber-100 text-amber-800"
                                            : "bg-black/8 text-black/60"
                                  }`}
                                >
                                  {wp.refunded ? "refunded" : wp.paymentStatus || "unknown"}
                                </span>
                                {wp.subscriptionStatus && (
                                  <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-black/5 text-black/65">
                                    {wp.subscriptionStatus}
                                  </span>
                                )}
                                {typeof wp.amount === "number" && (
                                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full liquid-glass-btn-dark tabular-nums">
                                    {wp.currency || "ZAR"} {wp.amount.toFixed(2)}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-black/55 font-medium">
                                Event: <span className="font-mono">{wp.eventType || "—"}</span> • Payment:{" "}
                                <span className="font-mono">{wp.whopPaymentId || "—"}</span> • Membership:{" "}
                                <span className="font-mono">{wp.whopMembershipId || "—"}</span>
                                {wp.providerId && (
                                  <>
                                    {" "}• Business ID: <span className="font-mono">{wp.providerId}</span>
                                  </>
                                )}
                              </p>
                            </div>
                            <div className="text-left lg:text-right text-[11px] text-black/50 font-medium shrink-0">
                              <div className="font-semibold text-black">{formatDateTime(wp.paymentDate || wp.verifiedAt || wp.updatedAt)}</div>
                              {wp.nextBillingDate && <div>Next billing: {formatDate(wp.nextBillingDate)}</div>}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}

                {/* 3. BOOKINGS MONITOR TAB */}
                {activeTab === "bookings" && (
                  <motion.div
                    key="admin-tab-bookings"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-6"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Total Bookings</span>
                        <span className="text-3xl font-black text-black block tabular-nums">{bookingStats.total}</span>
                      </div>
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Active / Pending</span>
                        <span className="text-3xl font-black text-amber-700 block tabular-nums">{bookingStats.active}</span>
                      </div>
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Completed</span>
                        <span className="text-3xl font-black text-emerald-700 block tabular-nums">{bookingStats.completed}</span>
                      </div>
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Declined / Cancelled</span>
                        <span className="text-3xl font-black text-red-600 block tabular-nums">{bookingStats.cancelled}</span>
                      </div>
                    </div>

                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-black tracking-tight text-black font-heading">
                          Platform Bookings
                        </h2>
                        <p className="text-xs text-black/50 font-medium">
                          Live overview of customer service bookings across all providers.
                        </p>
                      </div>
                      <div className="relative w-full lg:w-72">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black/35" />
                        <input
                          type="text"
                          value={bookingSearch}
                          onChange={(e) => setBookingSearch(e.target.value)}
                          placeholder="Search service, client, provider..."
                          className="w-full pl-9 pr-4 py-2.5 rounded-2xl liquid-glass-input text-xs font-semibold text-[#1A1830] placeholder:text-[#1A1830]/40"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { key: "all", label: "All" },
                          { key: "pending", label: "Pending" },
                          { key: "accepted", label: "Accepted" },
                          { key: "in_progress", label: "In Progress" },
                          { key: "completed", label: "Completed" },
                          { key: "cancelled", label: "Declined / Cancelled" }
                        ] as Array<{ key: BookingFilter; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setBookingFilter(opt.key)}
                          className={`px-3.5 py-2 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                            bookingFilter === opt.key
                              ? "liquid-glass-btn-dark"
                              : "liquid-glass-btn text-[#1A1830]/70 hover:text-[#1A1830]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-3">
                      {isAdminLoading ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center text-xs font-semibold text-black/50">
                          Loading bookings...
                        </div>
                      ) : filteredBookings.length === 0 ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center text-xs font-semibold text-black/50">
                          No bookings match your current filter.
                        </div>
                      ) : (
                        filteredBookings.map((b) => (
                          <div
                            key={b.id}
                            className="p-4 sm:p-5 liquid-glass-premium rounded-3xl flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-sm text-black">{b.serviceName}</span>
                                <span
                                  className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                                    b.status === "completed"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : b.status === "declined" || b.status === "cancelled"
                                        ? "bg-red-100 text-red-700"
                                        : b.status === "pending"
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-blue-100 text-blue-800"
                                  }`}
                                >
                                  {b.status.replace("_", " ")}
                                </span>
                              </div>
                              <p className="text-xs text-black/60 font-medium">
                                Provider: <span className="font-semibold text-black">{b.providerName}</span> • Client:{" "}
                                <span className="font-semibold text-black">{b.clientName || b.clientEmail || "Guest"}</span>
                              </p>
                              <p className="text-[11px] text-black/45 font-medium inline-flex items-center gap-1.5">
                                <MapPin size={11} /> {b.address || "No address"}
                              </p>
                            </div>
                            <div className="text-left lg:text-right text-[11px] text-black/50 font-medium shrink-0">
                              <div className="font-semibold text-black">{b.scheduledTime || formatDate(b.createdAt)}</div>
                              <div className="font-mono text-[10px]">{b.id}</div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}

                {/* 4. REVIEWS TAB */}
                {activeTab === "reviews" && (
                  <motion.div
                    key="admin-tab-reviews"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-6"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Total Reviews</span>
                        <span className="text-3xl font-black text-black block tabular-nums">{reviewStats.total}</span>
                      </div>
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Average Rating</span>
                        <span className="text-3xl font-black text-black block tabular-nums">
                          {reviewStats.total > 0 ? reviewStats.avg.toFixed(1) : "—"}
                        </span>
                      </div>
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">5-Star Reviews</span>
                        <span className="text-3xl font-black text-emerald-700 block tabular-nums">{reviewStats.fiveStar}</span>
                      </div>
                      <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5">
                        <span className="text-[11px] font-semibold text-black/50 block">Low Ratings (≤2★)</span>
                        <span className="text-3xl font-black text-red-600 block tabular-nums">{reviewStats.low}</span>
                      </div>
                    </div>

                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-black tracking-tight text-black font-heading">
                          Customer Reviews
                        </h2>
                        <p className="text-xs text-black/50 font-medium">
                          Verified customer feedback submitted across UrbanDash service providers.
                        </p>
                      </div>
                      <div className="relative w-full lg:w-72">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black/35" />
                        <input
                          type="text"
                          value={reviewSearch}
                          onChange={(e) => setReviewSearch(e.target.value)}
                          placeholder="Search provider, client, comment..."
                          className="w-full pl-9 pr-4 py-2.5 rounded-2xl liquid-glass-input text-xs font-semibold text-[#1A1830] placeholder:text-[#1A1830]/40"
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      {isAdminLoading ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center text-xs font-semibold text-black/50">
                          Loading reviews...
                        </div>
                      ) : filteredReviews.length === 0 ? (
                        <div className="liquid-glass-premium p-12 rounded-3xl text-center text-xs font-semibold text-black/50">
                          No customer reviews found.
                        </div>
                      ) : (
                        filteredReviews.map((rev) => (
                          <div key={rev.id} className="p-4 sm:p-5 liquid-glass-premium rounded-3xl space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm text-black">{rev.providerName}</span>
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800">
                                  <Star size={11} className="fill-amber-500 text-amber-500" />
                                  {rev.rating}
                                </span>
                              </div>
                              <span className="text-[11px] text-black/45 font-medium">
                                {formatDate(rev.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs text-black/75 leading-relaxed">
                              {rev.comment || "No written comment."}
                            </p>
                            <p className="text-[11px] text-black/45 font-medium">
                              By <span className="font-semibold text-black/70">{rev.clientName || "Customer"}</span>
                              {rev.serviceName ? ` • ${rev.serviceName}` : ""}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </main>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
