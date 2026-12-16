import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import type { User as FirebaseUser } from "firebase/auth";
import { BusinessProvider } from "../types";
import {
  getProvidersFromFirestore,
  getWhopPaymentsFromFirestore,
  isVerifiedAdminUser,
  signInWithGoogleAccount,
  updateProviderApprovalInFirestore,
  type WhopPaymentRecord
} from "../firebaseService";
import { GoogleIcon } from "./GoogleIcon";

interface AdminReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  adminUser: FirebaseUser | null;
  allowUnverifiedPrompt?: boolean;
  onAdminVerified?: (user: FirebaseUser) => void;
}

export function AdminReviewModal({
  isOpen,
  onClose,
  adminUser,
  allowUnverifiedPrompt = false,
  onAdminVerified
}: AdminReviewModalProps) {
  const [adminProviders, setAdminProviders] = useState<BusinessProvider[]>([]);
  const [adminWhopPayments, setAdminWhopPayments] = useState<WhopPaymentRecord[]>([]);
  const [isAdminLoading, setIsAdminLoading] = useState(false);
  const [adminActionNotice, setAdminActionNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [adminFilter, setAdminFilter] = useState<"all" | "pending" | "paid" | "unpaid" | "approved" | "rejected">("all");
  const [expandedAdminProviderId, setExpandedAdminProviderId] = useState<string | null>(null);
  const [adminActionBusyId, setAdminActionBusyId] = useState<string | null>(null);
  const [isVerifyingGoogle, setIsVerifyingGoogle] = useState(false);
  const [verifyError, setVerifyError] = useState("");

  const isAdminUser = isVerifiedAdminUser(adminUser);

  const handleVerifyAdminWithGoogle = async () => {
    setVerifyError("");
    setIsVerifyingGoogle(true);
    const { user, error } = await signInWithGoogleAccount();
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
  ): { state: "paid" | "unpaid" | "failed"; reference: string; subscriptionStatus: string; verifiedAt?: string; source: "whop_webhook" | "provider_record" | "none" } => {
    const emailNorm = String(prov.email || "").trim().toLowerCase();
    const matchedPayments = adminWhopPayments
      .filter((wp) => {
        if (wp.providerId && wp.providerId === prov.id) return true;
        if (prov.firebaseUid && wp.firebaseUid && wp.firebaseUid === prov.firebaseUid) return true;
        if (emailNorm && wp.providerEmail && wp.providerEmail === emailNorm) return true;
        return false;
      })
      .sort((a, b) => String(b.updatedAt || b.verifiedAt || "").localeCompare(String(a.updatedAt || a.verifiedAt || "")));

    const latestPayment = matchedPayments[0];
    const hasVerifiedPaidWebhook = matchedPayments.some((wp) => wp.paymentStatus === "paid");

    if (hasVerifiedPaidWebhook) {
      const paidRecord = matchedPayments.find((wp) => wp.paymentStatus === "paid") || latestPayment;
      return {
        state: "paid",
        reference: paidRecord?.whopPaymentId || paidRecord?.whopMembershipId || prov.whopPaymentId || prov.whopMembershipId || paidRecord?.id || "Verified",
        subscriptionStatus: paidRecord?.subscriptionStatus || prov.subscriptionStatus || "active",
        verifiedAt: paidRecord?.verifiedAt || prov.paidAt,
        source: "whop_webhook"
      };
    }

    if (latestPayment?.paymentStatus === "failed" || prov.paymentStatus === "failed" || prov.subscriptionStatus === "failed") {
      return {
        state: "failed",
        reference: latestPayment?.whopPaymentId || latestPayment?.whopMembershipId || prov.whopPaymentId || prov.whopMembershipId || "None",
        subscriptionStatus: latestPayment?.subscriptionStatus || prov.subscriptionStatus || "failed",
        verifiedAt: latestPayment?.verifiedAt,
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
      reference: latestPayment?.whopPaymentId || latestPayment?.whopMembershipId || prov.whopPaymentId || prov.whopMembershipId || "None",
      subscriptionStatus: latestPayment?.subscriptionStatus || prov.subscriptionStatus || "inactive",
      source: latestPayment ? "whop_webhook" : "none"
    };
  };

  const formatApplicationDate = (prov: BusinessProvider): string => {
    const raw = prov.applicationDate || prov.createdAt || prov.updatedAt;
    if (raw) {
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
      }
    }
    const idMatch = /^p-custom-(\d{13})$/.exec(prov.id || "");
    if (idMatch) {
      const d = new Date(Number(idMatch[1]));
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
      }
    }
    return "Not recorded";
  };

  const loadAdminProviders = async () => {
    if (!isVerifiedAdminUser(adminUser)) {
      setAdminActionNotice({
        type: "error",
        text: "Access denied. Only verified administrator urbandashapp@gmail.com may view applications."
      });
      return;
    }
    setIsAdminLoading(true);
    setAdminActionNotice(null);
    try {
      const [remoteList, paymentRecords] = await Promise.all([
        getProvidersFromFirestore(),
        getWhopPaymentsFromFirestore()
      ]);
      const sorted = [...remoteList].sort((a, b) =>
        String(b.applicationDate || b.createdAt || b.updatedAt || b.id).localeCompare(
          String(a.applicationDate || a.createdAt || a.updatedAt || a.id)
        )
      );
      setAdminProviders(sorted);
      setAdminWhopPayments(paymentRecords);
    } catch {
      setAdminActionNotice({
        type: "error",
        text: "Unable to load business applications from Firestore. Please check your connection and permissions."
      });
    } finally {
      setIsAdminLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && isAdminUser) {
      void loadAdminProviders();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isAdminUser]);

  const handleAdminApproval = async (providerId: string, status: "approved" | "rejected") => {
    if (!isVerifiedAdminUser(adminUser)) {
      setAdminActionNotice({
        type: "error",
        text: "Unauthorized: only verified administrator urbandashapp@gmail.com can perform this action."
      });
      return;
    }
    const targetProv = adminProviders.find((p) => p.id === providerId);
    if (!targetProv) return;

    if (status === "approved") {
      const payment = getVerifiedPaymentForProvider(targetProv);
      if (payment.state !== "paid") {
        setAdminActionNotice({
          type: "error",
          text: `Cannot approve ${targetProv.name}: a verified Whop payment is required first.`
        });
        return;
      }
    }

    setAdminActionNotice(null);
    setAdminActionBusyId(providerId);
    const result = await updateProviderApprovalInFirestore(providerId, status);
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
        ? { approvedAt: result.timestamp, approvedBy: result.adminEmail }
        : { rejectedAt: result.timestamp, rejectedBy: result.adminEmail })
    };

    setAdminProviders((prev) =>
      prev.map((p) => (p.id === providerId ? { ...p, ...patch } : p))
    );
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
      text: `${targetProv.name} has been ${status} by ${result.adminEmail}.`
    });
  };

  return (
    <AnimatePresence>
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
            className="relative w-full max-w-md bg-white rounded-[2rem] p-6 sm:p-7 border border-black/10 shadow-[0_40px_100px_-20px_rgba(0,0,0,0.25)] z-10 text-left space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold text-black/45 block mb-0.5">
                  Admin Verification Required
                </span>
                <h2 className="text-lg font-bold tracking-tight text-black font-heading">
                  Verify with Google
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
              For security, the Admin Review Dashboard requires a verified Google sign-in for{" "}
              <span className="font-bold text-black">urbandashapp@gmail.com</span> before loading business applications or approving providers.
            </p>
            {verifyError && (
              <div className="px-3.5 py-2.5 rounded-xl border bg-red-50 border-red-200 text-red-700 text-xs font-semibold">
                {verifyError}
              </div>
            )}
            <button
              type="button"
              disabled={isVerifyingGoogle}
              onClick={() => void handleVerifyAdminWithGoogle()}
              className="w-full py-3 px-4 rounded-full bg-black text-white text-xs font-bold hover:bg-neutral-800 transition-colors cursor-pointer border-none flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              {isVerifyingGoogle ? "Verifying..." : "Continue with Google"}
            </button>
          </motion.div>
        </div>
      )}
      {isOpen && isAdminUser && (() => {
        const enriched = adminProviders.map((prov) => ({
          prov,
          payment: getVerifiedPaymentForProvider(prov),
          effectiveStatus: (prov.approvalStatus === "pending" || prov.approvalStatus === "rejected" || prov.approvalStatus === "approved"
            ? prov.approvalStatus
            : prov.isApproved === false
              ? "pending"
              : "approved") as "pending" | "approved" | "rejected"
        }));

        const pendingCount = enriched.filter((item) => item.effectiveStatus === "pending").length;
        const approvedCount = enriched.filter((item) => item.effectiveStatus === "approved").length;
        const rejectedCount = enriched.filter((item) => item.effectiveStatus === "rejected").length;

        const filtered = enriched.filter((item) => {
          if (adminFilter === "pending") return item.effectiveStatus === "pending";
          if (adminFilter === "approved") return item.effectiveStatus === "approved";
          if (adminFilter === "rejected") return item.effectiveStatus === "rejected";
          if (adminFilter === "paid") return item.payment.state === "paid";
          if (adminFilter === "unpaid") return item.payment.state !== "paid";
          return true;
        });

        const filterOptions: Array<{ key: typeof adminFilter; label: string }> = [
          { key: "all", label: "All Applications" },
          { key: "pending", label: "Pending Approval" },
          { key: "paid", label: "Paid" },
          { key: "unpaid", label: "Unpaid" },
          { key: "approved", label: "Approved" },
          { key: "rejected", label: "Rejected" }
        ];

        return (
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
              className="relative w-full max-w-4xl bg-white rounded-[2rem] p-6 sm:p-7 border border-black/10 shadow-[0_40px_100px_-20px_rgba(0,0,0,0.25)] z-10 text-left max-h-[86vh] flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between pb-4 border-b border-black/8 mb-4 shrink-0">
                <div>
                  <span className="text-[11px] font-semibold text-black/45 block mb-0.5">
                    Admin Verification Queue • {adminUser?.email}
                  </span>
                  <h2 className="text-xl font-bold tracking-tight text-black font-heading">
                    Admin Review Dashboard
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadAdminProviders()}
                    disabled={isAdminLoading}
                    className="px-3 py-1.5 rounded-xl border border-black/10 bg-neutral-50 hover:bg-neutral-100 text-[11px] font-bold text-black cursor-pointer disabled:opacity-50"
                  >
                    {isAdminLoading ? "Refreshing..." : "Refresh"}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-2 rounded-full hover:bg-black/5 text-black/40 hover:text-black cursor-pointer border-none bg-transparent"
                    aria-label="Close Admin Review"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Summary Counts */}
              <div className="grid grid-cols-3 gap-3 mb-4 shrink-0">
                <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200/70">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
                    Pending
                  </span>
                  <span className="text-lg font-black text-amber-950">{pendingCount}</span>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200/70">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block">
                    Approved
                  </span>
                  <span className="text-lg font-black text-emerald-950">{approvedCount}</span>
                </div>
                <div className="p-3 rounded-2xl bg-red-50/70 border border-red-200/70">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-red-700 block">
                    Rejected
                  </span>
                  <span className="text-lg font-black text-red-950">{rejectedCount}</span>
                </div>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap gap-1.5 mb-4 shrink-0">
                {filterOptions.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setAdminFilter(opt.key)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer border ${
                      adminFilter === opt.key
                        ? "bg-black text-white border-black"
                        : "bg-neutral-50 text-black/65 border-black/10 hover:bg-neutral-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {adminActionNotice && (
                <div
                  className={`mb-3 px-3.5 py-2.5 rounded-xl border text-xs font-semibold shrink-0 ${
                    adminActionNotice.type === "error"
                      ? "bg-red-50 border-red-200 text-red-700"
                      : "bg-emerald-50 border-emerald-200 text-emerald-800"
                  }`}
                >
                  {adminActionNotice.text}
                </div>
              )}

              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {isAdminLoading ? (
                  <p className="text-xs text-black/50 py-10 text-center font-medium">
                    Loading registered business applications...
                  </p>
                ) : filtered.length === 0 ? (
                  <p className="text-xs text-black/50 py-10 text-center font-medium">
                    No business applications match this filter.
                  </p>
                ) : (
                  filtered.map(({ prov, payment, effectiveStatus }) => {
                    const isExpanded = expandedAdminProviderId === prov.id;
                    const isBusy = adminActionBusyId === prov.id;
                    const canApprove = payment.state === "paid";

                    return (
                      <div
                        key={prov.id}
                        className="p-4 rounded-2xl border border-black/8 bg-neutral-50/70 space-y-3"
                      >
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm text-black truncate">{prov.name}</span>
                              <span
                                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                  effectiveStatus === "pending"
                                    ? "bg-amber-100 text-amber-800"
                                    : effectiveStatus === "rejected"
                                      ? "bg-red-100 text-red-700"
                                      : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {effectiveStatus}
                              </span>
                              <span
                                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                  payment.state === "paid"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : payment.state === "failed"
                                      ? "bg-red-100 text-red-700"
                                      : "bg-neutral-200 text-neutral-700"
                                }`}
                              >
                                {payment.state === "paid" ? "Paid" : payment.state === "failed" ? "Failed" : "Unpaid"}
                              </span>
                            </div>
                            <p className="text-[11px] text-black/65 font-medium">
                              Owner: <span className="font-semibold text-black">{prov.ownerName || "Owner"}</span> • Email: {prov.email || "No email"} • Phone: {prov.phone || "No number"}
                            </p>
                            <p className="text-[11px] text-black/55 font-medium capitalize">
                              Category: {prov.category} • Applied: {formatApplicationDate(prov)} • Sub: {payment.subscriptionStatus} • Ref: <span className="font-mono text-[10px]">{payment.reference}</span>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setExpandedAdminProviderId(isExpanded ? null : prov.id)}
                              className="px-3 py-1.5 rounded-xl border border-black/15 text-black text-[11px] font-bold uppercase tracking-wider hover:bg-neutral-100 cursor-pointer bg-white"
                            >
                              {isExpanded ? "Hide Details" : "View Details"}
                            </button>
                            <button
                              type="button"
                              disabled={!canApprove || isBusy}
                              title={!canApprove ? "Verified Whop payment required before approval" : "Approve business"}
                              onClick={() => void handleAdminApproval(prov.id, "approved")}
                              className="px-3 py-1.5 rounded-xl bg-black text-white text-[11px] font-bold uppercase tracking-wider hover:bg-neutral-800 cursor-pointer border-none disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {isBusy ? "Saving..." : "Approve"}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAdminApproval(prov.id, "rejected")}
                              className="px-3 py-1.5 rounded-xl border border-red-200 text-red-600 text-[11px] font-bold uppercase tracking-wider hover:bg-red-50 cursor-pointer bg-white disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="pt-3 border-t border-black/8 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-black/70">
                            <div><span className="font-bold text-black">Document ID:</span> <span className="font-mono">{prov.id}</span></div>
                            <div><span className="font-bold text-black">Business Email:</span> {prov.email || "—"}</div>
                            <div><span className="font-bold text-black">Contact Number:</span> {prov.phone || "—"}</div>
                            <div><span className="font-bold text-black">Address:</span> {prov.address || "—"}</div>
                            <div><span className="font-bold text-black">Payment Source:</span> {payment.source === "whop_webhook" ? "Verified Whop webhook" : payment.source === "provider_record" ? "Server-locked Whop record" : "No verified payment"}</div>
                            <div><span className="font-bold text-black">Whop Reference:</span> <span className="font-mono">{payment.reference}</span></div>
                            {prov.approvedBy && (
                              <div><span className="font-bold text-black">Approved By:</span> {prov.approvedBy} ({prov.approvedAt ? new Date(prov.approvedAt).toLocaleString() : "—"})</div>
                            )}
                            {prov.rejectedBy && (
                              <div><span className="font-bold text-black">Rejected By:</span> {prov.rejectedBy} ({prov.rejectedAt ? new Date(prov.rejectedAt).toLocaleString() : "—"})</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        );
      })()}
    </AnimatePresence>
  );
}
