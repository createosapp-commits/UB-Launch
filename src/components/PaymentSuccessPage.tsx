import { useState, useEffect, useCallback } from "react";
import { motion } from "motion/react";
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Loader2,
  Shield,
  ArrowRight,
  RefreshCw,
  CreditCard,
  ExternalLink,
  LogOut,
  Lock
} from "lucide-react";
import type { User as FirebaseUser } from "firebase/auth";
import { Button } from "@/components/ui/button";
import { GlassButton } from "@/components/ui/apple-tahoe-liquid-glass-button";
import { GoogleIcon } from "./GoogleIcon";
import { BusinessProvider } from "../types";
import {
  ensureFirebaseAuth,
  subscribeToAuthState,
  signInWithGoogleAccount,
  consumeGoogleRedirectResult,
  signOutFirebase,
  findProviderByEmailInFirestore,
  setBusinessSessionToken,
  isBusinessSubscriptionActive
} from "../firebaseService";

const BUSINESS_CHECKOUT_URL = "https://whop.com/checkout/plan_ciPWdvzXBOLnY";

type VerificationState =
  | "auth-loading"
  | "auth-required"
  | "processing"
  | "verified"
  | "pending"
  | "cancelled"
  | "failed";

interface VerifyResponsePayload {
  status: "verified" | "pending" | "cancelled" | "failed" | "unauthorized" | "error";
  verified: boolean;
  subscriptionStatus?: string;
  paymentStatus?: string;
  planName?: string;
  monthlyPrice?: number;
  subscriptionCurrency?: string;
  nextBillingDate?: string | null;
  subscriptionEndDate?: string | null;
  cancelAtPeriodEnd?: boolean;
  whopPaymentId?: string | null;
  whopMembershipId?: string | null;
  paidAt?: string | null;
  token?: string;
  message?: string;
  provider?: BusinessProvider | null;
}

interface PaymentSuccessPageProps {
  activeBusiness: BusinessProvider | null;
  onReturnToDashboard: (provider?: BusinessProvider | null) => void;
  onBackToHome: () => void;
}

export default function PaymentSuccessPage({
  activeBusiness,
  onReturnToDashboard,
  onBackToHome,
}: PaymentSuccessPageProps) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [verificationState, setVerificationState] = useState<VerificationState>("auth-loading");
  const [statusMessage, setStatusMessage] = useState<string>(
    "Checking your Firebase authentication session..."
  );
  const [verifiedData, setVerifiedData] = useState<VerifyResponsePayload | null>(null);
  const [resolvedProvider, setResolvedProvider] = useState<BusinessProvider | null>(activeBusiness);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string>("");
  const [pollAttempt, setPollAttempt] = useState<number>(0);

  const resolveLocalOrFirestoreProvider = useCallback(
    async (userEmail: string, backendProvider?: BusinessProvider | null): Promise<BusinessProvider | null> => {
      if (backendProvider) {
        try {
          const saved = localStorage.getItem("service_map_registered_businesses");
          const list: BusinessProvider[] = saved ? JSON.parse(saved) : [];
          const idx = list.findIndex(
            (b) => b.id === backendProvider.id || String(b.email || "").trim().toLowerCase() === userEmail
          );
          if (idx >= 0) {
            list[idx] = { ...list[idx], ...backendProvider };
          } else {
            list.push(backendProvider);
          }
          localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
          window.dispatchEvent(new Event("businesses-updated"));
        } catch {
          // Ignore storage issues
        }
        return backendProvider;
      }

      if (activeBusiness && String(activeBusiness.email || "").trim().toLowerCase() === userEmail) {
        return activeBusiness;
      }

      try {
        const saved = localStorage.getItem("service_map_registered_businesses");
        if (saved) {
          const list: BusinessProvider[] = JSON.parse(saved);
          const localMatch = list.find(
            (b) => String(b.email || "").trim().toLowerCase() === userEmail
          );
          if (localMatch) return localMatch;
        }
      } catch {
        // Ignore storage issues
      }

      const firestoreMatch = await findProviderByEmailInFirestore(userEmail).catch(() => null);
      return firestoreMatch;
    },
    [activeBusiness]
  );

  const verifyPaymentWithBackend = useCallback(
    async (user: FirebaseUser, isBackgroundPoll = false) => {
      if (!isBackgroundPoll) {
        setVerificationState("processing");
        setStatusMessage(
          "Please wait while our backend securely verifies your Whop payment and membership status."
        );
      }

      try {
        const idToken = await user.getIdToken();
        const currentParams = new URLSearchParams(window.location.search);
        const query = new URLSearchParams();

        const forwardedKeys = [
          "payment_id",
          "receipt_id",
          "membership_id",
          "checkout_id",
          "status",
          "canceled",
          "cancelled",
        ];
        for (const key of forwardedKeys) {
          const val = currentParams.get(key);
          if (val) query.set(key, val);
        }

        const qs = query.toString();
        const url = `/api/payments/whop/verify-status${qs ? `?${qs}` : ""}`;

        const resp = await fetch(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${idToken}`,
            "Content-Type": "application/json",
          },
        });

        const data = (await resp.json()) as VerifyResponsePayload;

        if (resp.status === 401 || data.status === "unauthorized") {
          setVerificationState("auth-required");
          setAuthError(data.message || "Please sign in with Firebase Authentication to continue.");
          return;
        }

        if (data.token) {
          setBusinessSessionToken(data.token);
        }

        const normalizedEmail = String(user.email || "").trim().toLowerCase();
        const subscriptionPatch: Partial<BusinessProvider> = {
          ...(data.subscriptionStatus
            ? { subscriptionStatus: data.subscriptionStatus as BusinessProvider["subscriptionStatus"] }
            : {}),
          ...(data.paymentStatus
            ? { paymentStatus: data.paymentStatus as BusinessProvider["paymentStatus"] }
            : {}),
          ...(data.planName ? { planName: data.planName } : {}),
          ...(typeof data.monthlyPrice === "number" ? { monthlyPrice: data.monthlyPrice } : {}),
          ...(data.subscriptionCurrency ? { subscriptionCurrency: data.subscriptionCurrency } : {}),
          ...(data.nextBillingDate ? { nextBillingDate: data.nextBillingDate } : {}),
          ...(data.subscriptionEndDate ? { subscriptionEndDate: data.subscriptionEndDate } : {}),
          ...(typeof data.cancelAtPeriodEnd === "boolean"
            ? { cancelAtPeriodEnd: data.cancelAtPeriodEnd }
            : {}),
          ...(data.whopPaymentId ? { whopPaymentId: data.whopPaymentId } : {}),
          ...(data.whopMembershipId ? { whopMembershipId: data.whopMembershipId } : {}),
          ...(data.paidAt ? { paidAt: data.paidAt } : {}),
        };

        const rawMatched = await resolveLocalOrFirestoreProvider(normalizedEmail, data.provider);
        const matchedProv: BusinessProvider | null = rawMatched
          ? { ...rawMatched, ...subscriptionPatch }
          : null;

        if (matchedProv) {
          try {
            const saved = localStorage.getItem("service_map_registered_businesses");
            const list: BusinessProvider[] = saved ? JSON.parse(saved) : [];
            const idx = list.findIndex(
              (b) => b.id === matchedProv.id || String(b.email || "").trim().toLowerCase() === normalizedEmail
            );
            if (idx >= 0) {
              list[idx] = { ...list[idx], ...matchedProv };
              localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
              window.dispatchEvent(new Event("businesses-updated"));
            }
          } catch {
            // Ignore storage issues
          }
          setResolvedProvider(matchedProv);
        }

        setVerifiedData(data);

        if (resp.ok && data.verified && data.status === "verified") {
          setVerificationState("verified");
          setStatusMessage("Your UrbanDash provider membership is active. Redirecting to your dashboard...");
          return;
        }

        if (data.status === "cancelled") {
          setVerificationState("cancelled");
          setStatusMessage(
            data.message || "Checkout was cancelled before payment completed. No subscription was activated."
          );
          return;
        }

        if (data.status === "failed" || !resp.ok) {
          setVerificationState("failed");
          setStatusMessage(
            data.message || "We could not verify a completed payment for this account."
          );
          return;
        }

        setVerificationState("pending");
        setStatusMessage(
          data.message ||
            "Your checkout is awaiting final confirmation from Whop. Membership will activate once the webhook confirms payment."
        );
      } catch {
        setVerificationState("failed");
        setStatusMessage(
          "Unable to reach the verification service. Please check your connection and try again."
        );
      }
    },
    [resolveLocalOrFirestoreProvider]
  );

  useEffect(() => {
    let mounted = true;
    consumeGoogleRedirectResult().then((outcome) => {
      if (!mounted || !outcome) return;
      if (outcome.user && !outcome.user.isAnonymous) {
        setFirebaseUser(outcome.user);
        setAuthError("");
        void verifyPaymentWithBackend(outcome.user);
      } else if (outcome.error) {
        setAuthError(outcome.error);
      }
    });

    ensureFirebaseAuth().then((user) => {
      if (!mounted) return;
      if (user && !user.isAnonymous) {
        setFirebaseUser(user);
        void verifyPaymentWithBackend(user);
      } else {
        setFirebaseUser(null);
        setVerificationState("auth-required");
      }
    });

    const unsub = subscribeToAuthState((user) => {
      if (!mounted) return;
      if (user && !user.isAnonymous) {
        setFirebaseUser(user);
        setAuthError("");
      } else {
        setFirebaseUser(null);
        setVerificationState("auth-required");
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [verifyPaymentWithBackend]);

  // Automatic short polling while payment is pending webhook arrival (up to 4 retries)
  useEffect(() => {
    if (verificationState !== "pending" || !firebaseUser || pollAttempt >= 4) {
      return;
    }
    const timer = window.setTimeout(() => {
      setPollAttempt((prev) => prev + 1);
      void verifyPaymentWithBackend(firebaseUser, true);
    }, 3500);

    return () => window.clearTimeout(timer);
  }, [verificationState, firebaseUser, pollAttempt, verifyPaymentWithBackend]);

  const handleGoogleSignIn = async () => {
    setAuthError("");
    setIsSigningIn(true);
    const { user, error, redirected } = await signInWithGoogleAccount({ flow: "payment_success" });
    if (redirected) {
      return;
    }
    setIsSigningIn(false);

    if (!user) {
      if (error) setAuthError(error);
      return;
    }

    setFirebaseUser(user);
    setPollAttempt(0);
    await verifyPaymentWithBackend(user);
  };

  const handleSwitchAccount = async () => {
    await signOutFirebase();
    setFirebaseUser(null);
    setVerifiedData(null);
    setPollAttempt(0);
    setVerificationState("auth-required");
  };

  // Automatically return user to their UrbanDash business dashboard after confirmed payment
  useEffect(() => {
    if (verificationState !== "verified") return;
    const timer = window.setTimeout(() => {
      onReturnToDashboard(resolvedProvider);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [verificationState, resolvedProvider, onReturnToDashboard]);

  const canEnterDashboard =
    verificationState === "verified" || isBusinessSubscriptionActive(resolvedProvider);

  const handleDashboardNavigation = () => {
    if (canEnterDashboard && resolvedProvider) {
      onReturnToDashboard(resolvedProvider);
    } else {
      onBackToHome();
    }
  };

  const referenceDisplay =
    verifiedData?.whopPaymentId ||
    verifiedData?.whopMembershipId ||
    verifiedData?.provider?.whopPaymentId ||
    verifiedData?.provider?.whopMembershipId ||
    null;

  return (
    <div className="min-h-screen bg-white text-[#1A1830] font-sans flex flex-col justify-between relative overflow-hidden">
      {/* Subtle ambient background accents preserving UrbanDash aesthetic */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[780px] h-[380px] rounded-full bg-gradient-to-tr from-[#6450FF]/10 via-[#8C78FF]/10 to-emerald-400/10 blur-3xl" />
      </div>

      {/* Floating Top Navbar */}
      <div className="fixed top-4 sm:top-6 left-0 right-0 z-50 px-4 sm:px-6">
        <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 rounded-full px-4 sm:px-8 py-2.5 sm:py-4 liquid-glass-premium">
          <button
            type="button"
            onClick={onBackToHome}
            className="flex items-center space-x-3 cursor-pointer shrink-0 border-none bg-transparent p-0"
          >
            <img
              src="https://lh3.googleusercontent.com/d/1n1ZeKIMw-hAv5Fp_PhqPFt4begFn3kTH"
              alt="Urban Dash Logo"
              referrerPolicy="no-referrer"
              className="w-6 h-6 sm:w-8 sm:h-8 object-contain rounded-lg"
            />
            <span className="text-base sm:text-2xl font-bold tracking-tight text-[#1A1830] font-heading whitespace-nowrap">
              Urban Dash
            </span>
          </button>

          <div className="flex items-center gap-2.5">
            {firebaseUser && (
              <div className="hidden sm:flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/[0.04] border border-black/8 text-xs font-semibold text-black/75">
                <span className="max-w-[180px] truncate">{firebaseUser.email}</span>
              </div>
            )}
            <GlassButton
              onClick={handleDashboardNavigation}
              size="sm"
              className="rounded-full px-5 text-[10px] font-black uppercase tracking-widest text-[#1A1830] border-none cursor-pointer whitespace-nowrap"
            >
              {canEnterDashboard && resolvedProvider ? "Provider Dashboard" : "Back to Home"}
            </GlassButton>
          </div>
        </nav>
      </div>

      {/* Main Centered Verification Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 pt-28 pb-16">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="w-full max-w-lg bg-white/90 backdrop-blur-xl rounded-[2.5rem] p-8 sm:p-10 border border-black/8 shadow-[0_45px_120px_-20px_rgba(0,0,0,0.14),0_0_0_1px_rgba(255,255,255,0.6)]"
        >
          {/* STATE 1: AUTH LOADING */}
          {verificationState === "auth-loading" && (
            <div className="text-center py-6 space-y-5">
              <div className="w-16 h-16 rounded-full bg-black/[0.04] border border-black/8 flex items-center justify-center mx-auto">
                <Loader2 size={28} className="text-black animate-spin" />
              </div>
              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-black/45 block">
                  Provider Verification
                </span>
                <h1 className="text-2xl font-heading font-black tracking-tight text-[#0A0A0A]">
                  Checking Session
                </h1>
                <p className="text-sm text-[#2D2D2D]/70 font-medium max-w-sm mx-auto leading-relaxed">
                  {statusMessage}
                </p>
              </div>
            </div>
          )}

          {/* STATE 2: FIREBASE AUTHENTICATION REQUIRED */}
          {verificationState === "auth-required" && (
            <div className="space-y-6">
              <div className="text-center space-y-3">
                <div className="w-16 h-16 rounded-full bg-black/[0.04] border border-black/10 flex items-center justify-center mx-auto">
                  <Lock size={26} className="text-black" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-black/45 block">
                  Firebase Authentication Required
                </span>
                <h1 className="text-2xl font-heading font-black tracking-tight text-[#0A0A0A]">
                  Sign in to Verify Payment
                </h1>
                <p className="text-xs sm:text-sm text-[#2D2D2D]/70 font-medium leading-relaxed max-w-sm mx-auto">
                  To protect your account, UrbanDash only confirms and activates provider memberships after verifying your authenticated session.
                </p>
              </div>

              {authError && (
                <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-start gap-2.5">
                  <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-600" />
                  <span>{authError}</span>
                </div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isSigningIn}
                  className="w-full py-3.5 px-5 rounded-2xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.12)] transition-all cursor-pointer border-none disabled:opacity-60"
                >
                  <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                    <GoogleIcon className="w-3.5 h-3.5" />
                  </span>
                  <span>{isSigningIn ? "Signing in..." : "Sign in with Google"}</span>
                </button>

                <GlassButton
                  type="button"
                  onClick={onBackToHome}
                  glassColor="rgba(0, 0, 0, 0.03)"
                  className="w-full rounded-2xl border border-black/15 hover:border-black h-11 text-xs font-bold uppercase tracking-widest text-black cursor-pointer"
                >
                  Return to Urban Dash Home
                </GlassButton>
              </div>
            </div>
          )}

          {/* STATE 3: PROCESSING / VERIFYING */}
          {verificationState === "processing" && (
            <div className="text-center py-6 space-y-6">
              <div className="w-16 h-16 rounded-full bg-black/[0.04] border border-black/10 flex items-center justify-center mx-auto">
                <Loader2 size={28} className="text-black animate-spin" />
              </div>
              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-black/45 block">
                  Processing Payment
                </span>
                <h1 className="text-2xl font-heading font-black tracking-tight text-[#0A0A0A]">
                  Verifying your payment...
                </h1>
                <p className="text-sm text-[#2D2D2D]/70 font-medium max-w-sm mx-auto leading-relaxed">
                  {statusMessage}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-black/[0.02] border border-black/5 flex items-center justify-center gap-2 text-xs text-black/55 font-medium">
                <Shield size={14} className="text-emerald-600 shrink-0" />
                <span>Verifying securely for {firebaseUser?.email}</span>
              </div>
            </div>
          )}

          {/* STATE 4: VERIFIED SUCCESS */}
          {verificationState === "verified" && (
            <div className="text-center space-y-6">
              <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto border border-emerald-200">
                <CheckCircle2 className="text-emerald-600 stroke-[2.5px]" size={30} />
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-700 block">
                  Verified Provider Membership
                </span>
                <h1 className="text-2xl sm:text-3xl font-heading font-black tracking-tight text-[#0A0A0A] leading-tight">
                  Payment successful!
                </h1>
                <p className="text-sm text-[#2D2D2D]/80 font-semibold max-w-sm mx-auto leading-relaxed">
                  Your UrbanDash provider membership is being activated.
                </p>
              </div>

              <div className="p-5 bg-neutral-50 border border-black/8 rounded-2xl text-left text-xs space-y-3">
                <div className="flex justify-between items-center border-b border-black/5 pb-2.5 gap-3">
                  <span className="text-black/50 font-medium">Provider Account</span>
                  <span className="font-bold text-[#0A0A0A] truncate text-right">
                    {resolvedProvider?.name || firebaseUser?.email}
                  </span>
                </div>
                <div className="flex justify-between items-center border-b border-black/5 pb-2.5 gap-3">
                  <span className="text-black/50 font-medium">Subscription Status</span>
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                    Active
                  </span>
                </div>
                <div className="flex justify-between items-center border-b border-black/5 pb-2.5 gap-3">
                  <span className="text-black/50 font-medium">Payment Status</span>
                  <span className="font-bold text-[#0A0A0A] capitalize">
                    {verifiedData?.paymentStatus || "Paid"}
                  </span>
                </div>
                {referenceDisplay && (
                  <div className="flex justify-between items-center gap-3">
                    <span className="text-black/50 font-medium">Reference ID</span>
                    <span className="font-mono text-[11px] font-semibold text-[#0A0A0A] truncate max-w-[190px]">
                      {referenceDisplay}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-1">
                <Button
                  type="button"
                  onClick={handleDashboardNavigation}
                  className="w-full rounded-2xl bg-black h-12 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 transition-colors border-none shadow-[0_10px_30px_rgba(0,0,0,0.12)] cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>Return to Provider Dashboard</span>
                  <ArrowRight size={14} />
                </Button>
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="w-full py-2 text-[11px] font-semibold text-black/45 hover:text-black transition-colors cursor-pointer border-none bg-transparent inline-flex items-center justify-center gap-1.5"
                >
                  <LogOut size={12} />
                  <span>Signed in as {firebaseUser?.email} • Switch account</span>
                </button>
              </div>
            </div>
          )}

          {/* STATE 5: PENDING */}
          {verificationState === "pending" && (
            <div className="text-center space-y-6">
              <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mx-auto border border-amber-200">
                <Clock className="text-amber-600 stroke-[2.2px]" size={28} />
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-700 block">
                  Awaiting Whop Confirmation
                </span>
                <h1 className="text-2xl font-heading font-black tracking-tight text-[#0A0A0A] leading-tight">
                  Payment Confirmation Pending
                </h1>
                <p className="text-sm text-[#2D2D2D]/75 font-medium max-w-sm mx-auto leading-relaxed">
                  {statusMessage}
                </p>
              </div>

              <div className="p-4 bg-black/[0.02] border border-black/8 rounded-2xl text-left text-xs space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-black/50 font-medium">Account</span>
                  <span className="font-bold text-black truncate max-w-[200px]">{firebaseUser?.email}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-black/50 font-medium">Membership State</span>
                  <span className="font-semibold text-amber-700">Pending Verification</span>
                </div>
                {pollAttempt < 4 && (
                  <div className="flex items-center gap-2 pt-1 text-[11px] text-black/50 font-medium">
                    <Loader2 size={12} className="animate-spin shrink-0" />
                    <span>Listening for Whop webhook confirmation...</span>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <Button
                  type="button"
                  onClick={() => {
                    if (firebaseUser) {
                      setPollAttempt(0);
                      void verifyPaymentWithBackend(firebaseUser);
                    }
                  }}
                  className="w-full rounded-2xl bg-black h-12 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 transition-colors border-none shadow-[0_10px_30px_rgba(0,0,0,0.1)] cursor-pointer flex items-center justify-center gap-2"
                >
                  <RefreshCw size={14} />
                  <span>Check Verification Status</span>
                </Button>

                <a
                  href={BUSINESS_CHECKOUT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full rounded-2xl bg-black/[0.04] hover:bg-black/[0.08] border border-black/10 h-11 text-xs font-bold uppercase tracking-widest text-black transition-colors flex items-center justify-center gap-2 no-underline"
                >
                  <CreditCard size={14} />
                  <span>Complete Checkout on Whop</span>
                  <ExternalLink size={12} className="opacity-65" />
                </a>

                <button
                  type="button"
                  onClick={handleDashboardNavigation}
                  className="w-full py-2.5 text-xs font-semibold text-black/60 hover:text-black transition-colors cursor-pointer border-none bg-transparent"
                >
                  {canEnterDashboard && resolvedProvider ? "Return to Provider Dashboard" : "Return to Urban Dash Home"}
                </button>
              </div>
            </div>
          )}

          {/* STATE 6: CANCELLED */}
          {verificationState === "cancelled" && (
            <div className="text-center space-y-6">
              <div className="w-16 h-16 bg-neutral-100 rounded-full flex items-center justify-center mx-auto border border-black/10">
                <XCircle className="text-black/70 stroke-[2.2px]" size={28} />
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-black/45 block">
                  Checkout Cancelled
                </span>
                <h1 className="text-2xl font-heading font-black tracking-tight text-[#0A0A0A] leading-tight">
                  Payment Was Cancelled
                </h1>
                <p className="text-sm text-[#2D2D2D]/75 font-medium max-w-sm mx-auto leading-relaxed">
                  {statusMessage}
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <a
                  href={BUSINESS_CHECKOUT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full rounded-2xl bg-black h-12 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 transition-colors shadow-[0_10px_30px_rgba(0,0,0,0.1)] flex items-center justify-center gap-2 no-underline"
                >
                  <CreditCard size={14} />
                  <span>Resume Whop Checkout</span>
                  <ExternalLink size={12} className="opacity-75" />
                </a>
                <GlassButton
                  type="button"
                  onClick={handleDashboardNavigation}
                  glassColor="rgba(0, 0, 0, 0.03)"
                  className="w-full rounded-2xl border border-black/15 hover:border-black h-11 text-xs font-bold uppercase tracking-widest text-black cursor-pointer"
                >
                  {canEnterDashboard && resolvedProvider ? "Return to Provider Dashboard" : "Return to Urban Dash Home"}
                </GlassButton>
              </div>
            </div>
          )}

          {/* STATE 7: FAILED */}
          {verificationState === "failed" && (
            <div className="text-center space-y-6">
              <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto border border-red-200">
                <AlertCircle className="text-red-600 stroke-[2.2px]" size={28} />
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-red-700 block">
                  Verification Incomplete
                </span>
                <h1 className="text-2xl font-heading font-black tracking-tight text-[#0A0A0A] leading-tight">
                  Payment Not Confirmed
                </h1>
                <p className="text-sm text-[#2D2D2D]/75 font-medium max-w-sm mx-auto leading-relaxed">
                  {statusMessage}
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <a
                  href={BUSINESS_CHECKOUT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full rounded-2xl bg-black h-12 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 transition-colors shadow-[0_10px_30px_rgba(0,0,0,0.1)] flex items-center justify-center gap-2 no-underline"
                >
                  <CreditCard size={14} />
                  <span>Try Checkout Again</span>
                  <ExternalLink size={12} className="opacity-75" />
                </a>

                {firebaseUser && (
                  <GlassButton
                    type="button"
                    onClick={() => {
                      setPollAttempt(0);
                      void verifyPaymentWithBackend(firebaseUser);
                    }}
                    glassColor="rgba(0, 0, 0, 0.03)"
                    className="w-full rounded-2xl border border-black/15 hover:border-black h-11 text-xs font-bold uppercase tracking-widest text-black cursor-pointer flex items-center justify-center gap-2"
                  >
                    <RefreshCw size={13} />
                    <span>Re-check Verification</span>
                  </GlassButton>
                )}

                <button
                  type="button"
                  onClick={handleDashboardNavigation}
                  className="w-full py-2 text-xs font-semibold text-black/60 hover:text-black transition-colors cursor-pointer border-none bg-transparent"
                >
                  {canEnterDashboard && resolvedProvider ? "Return to Provider Dashboard" : "Return to Urban Dash Home"}
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 py-6 text-center text-xs text-black/45 font-medium">
        Urban Dash Partner Billing Verification • Support:{" "}
        <a href="mailto:urbandashapp@gmail.com" className="text-black/65 hover:text-black underline">
          urbandashapp@gmail.com
        </a>
      </footer>
    </div>
  );
}
