/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from "react";
import { CreditCard, ExternalLink, RefreshCw, LogOut, ShieldCheck } from "lucide-react";
import LandingPage from "./components/LandingPage";
import ServiceMapPage from "./components/ServiceMapPage";
import BusinessDashboard from "./components/BusinessDashboard";
import PaymentSuccessPage from "./components/PaymentSuccessPage";
import { BusinessProvider } from "./types";
import {
  isBusinessSubscriptionActive,
  verifyWhopSubscriptionApi
} from "./firebaseService";

const SESSION_STORAGE_KEY = "urbandash_app_session_v1";
const BUSINESS_CHECKOUT_URL = "https://whop.com/checkout/plan_ciPWdvzXBOLnY";

type AppPage = "landing" | "booking" | "business-dashboard" | "payment-success";

interface AppSessionState {
  currentPage: AppPage;
  initialSearchQuery: string;
  activeBusiness: BusinessProvider | null;
}

function isPaymentSuccessRoute(): boolean {
  if (typeof window === "undefined") return false;
  const normalizedPath = window.location.pathname.replace(/\/+$/, "");
  const params = new URLSearchParams(window.location.search);
  return (
    normalizedPath === "/payment-success" ||
    params.get("payment_success") === "true" ||
    params.get("payment") === "success"
  );
}

function loadAppSession(): AppSessionState {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<AppSessionState>) : {};
    const activeBusiness = parsed.activeBusiness || null;

    if (isPaymentSuccessRoute()) {
      return {
        currentPage: "payment-success",
        initialSearchQuery: typeof parsed.initialSearchQuery === "string" ? parsed.initialSearchQuery : "",
        activeBusiness,
      };
    }

    const validPage: AppPage =
      parsed.currentPage === "booking" ||
      (parsed.currentPage === "business-dashboard" && activeBusiness)
        ? parsed.currentPage
        : "landing";

    return {
      currentPage: validPage,
      initialSearchQuery: typeof parsed.initialSearchQuery === "string" ? parsed.initialSearchQuery : "",
      activeBusiness,
    };
  } catch {
    return {
      currentPage: isPaymentSuccessRoute() ? "payment-success" : "landing",
      initialSearchQuery: "",
      activeBusiness: null,
    };
  }
}

export default function App() {
  const initialSession = loadAppSession();
  const [currentPage, setCurrentPage] = useState<AppPage>(initialSession.currentPage);
  const [initialSearchQuery, setInitialSearchQuery] = useState(initialSession.initialSearchQuery);
  const [activeBusiness, setActiveBusiness] = useState<BusinessProvider | null>(initialSession.activeBusiness);
  const [isVerifyingAccess, setIsVerifyingAccess] = useState(false);
  const [accessGateMessage, setAccessGateMessage] = useState("");

  useEffect(() => {
    const handlePopState = () => {
      if (isPaymentSuccessRoute()) {
        setCurrentPage("payment-success");
      } else {
        setCurrentPage((prev) => (prev === "payment-success" ? "landing" : prev));
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Keep activeBusiness synchronized with localStorage edits (logo/profile/subscription updates)
  useEffect(() => {
    const syncActiveBusiness = () => {
      setActiveBusiness((prev) => {
        if (!prev) return prev;
        try {
          const saved = localStorage.getItem("service_map_registered_businesses");
          if (!saved) return prev;
          const list: BusinessProvider[] = JSON.parse(saved);
          const updated = list.find(
            (b) =>
              b.id === prev.id ||
              (b.email && prev.email && b.email.trim().toLowerCase() === prev.email.trim().toLowerCase())
          );
          if (!updated) return prev;
          const { password: _password, ...safeUpdated } = updated;
          return { ...prev, ...safeUpdated };
        } catch {
          return prev;
        }
      });
    };
    window.addEventListener("businesses-updated", syncActiveBusiness);
    return () => window.removeEventListener("businesses-updated", syncActiveBusiness);
  }, []);

  // Automatically verify Whop subscription status if an unactivated business is on dashboard
  useEffect(() => {
    if (currentPage !== "business-dashboard" || !activeBusiness) return;
    if (isBusinessSubscriptionActive(activeBusiness)) return;

    let cancelled = false;
    setIsVerifyingAccess(true);
    verifyWhopSubscriptionApi()
      .then((res) => {
        if (cancelled || !res) return;
        const nextBusiness: BusinessProvider = {
          ...activeBusiness,
          ...(res.provider || {}),
          ...(res.subscriptionStatus
            ? { subscriptionStatus: res.subscriptionStatus as BusinessProvider["subscriptionStatus"] }
            : {}),
          ...(res.paymentStatus
            ? { paymentStatus: res.paymentStatus as BusinessProvider["paymentStatus"] }
            : {}),
          ...(res.planName ? { planName: res.planName } : {}),
          ...(typeof res.monthlyPrice === "number" ? { monthlyPrice: res.monthlyPrice } : {}),
          ...(res.subscriptionCurrency ? { subscriptionCurrency: res.subscriptionCurrency } : {}),
          ...(res.nextBillingDate ? { nextBillingDate: res.nextBillingDate } : {}),
          ...(res.subscriptionEndDate ? { subscriptionEndDate: res.subscriptionEndDate } : {}),
          ...(typeof res.cancelAtPeriodEnd === "boolean"
            ? { cancelAtPeriodEnd: res.cancelAtPeriodEnd }
            : {}),
          ...(res.whopMembershipId ? { whopMembershipId: res.whopMembershipId } : {}),
          ...(res.whopPaymentId ? { whopPaymentId: res.whopPaymentId } : {}),
          ...(res.paidAt ? { paidAt: res.paidAt } : {}),
        };
        setActiveBusiness(nextBusiness);
      })
      .finally(() => {
        if (!cancelled) setIsVerifyingAccess(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentPage, activeBusiness?.id]);

  useEffect(() => {
    try {
      const sanitizedBusiness = activeBusiness
        ? (({ password: _password, ...rest }) => rest)(activeBusiness)
        : null;
      sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({
          currentPage: currentPage === "payment-success" ? "landing" : currentPage,
          initialSearchQuery,
          activeBusiness: sanitizedBusiness,
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [currentPage, initialSearchQuery, activeBusiness]);

  const handleNavigateToBooking = (query?: string) => {
    setInitialSearchQuery(query || "");
    setCurrentPage("booking");
  };

  const handleBackToHome = () => {
    if (isPaymentSuccessRoute()) {
      window.history.pushState(null, "", "/");
    }
    setCurrentPage("landing");
  };

  const handleBusinessLoginSuccess = (business: BusinessProvider) => {
    const { password: _password, ...safeBusiness } = business;
    setAccessGateMessage("");
    setActiveBusiness(safeBusiness);
    if (isPaymentSuccessRoute()) {
      window.history.pushState(null, "", "/");
    }
    setCurrentPage("business-dashboard");
  };

  const handleReturnFromPaymentSuccess = (provider?: BusinessProvider | null) => {
    window.history.pushState(null, "", "/");
    const target = provider || activeBusiness;
    if (target) {
      const { password: _password, ...safeBusiness } = target;
      setActiveBusiness(safeBusiness);
      setCurrentPage("business-dashboard");
    } else {
      setCurrentPage("landing");
    }
  };

  const handleBusinessLogout = () => {
    setActiveBusiness(null);
    setAccessGateMessage("");
    setCurrentPage("landing");
  };

  const handleManualVerifySubscription = async () => {
    if (!activeBusiness) return;
    setIsVerifyingAccess(true);
    setAccessGateMessage("");
    try {
      const res = await verifyWhopSubscriptionApi();
      if (res?.verified) {
        const updated: BusinessProvider = {
          ...activeBusiness,
          ...(res.provider || {}),
          subscriptionStatus: "active",
          paymentStatus: "paid",
          ...(res.planName ? { planName: res.planName } : {}),
          ...(typeof res.monthlyPrice === "number" ? { monthlyPrice: res.monthlyPrice } : {}),
          ...(res.subscriptionCurrency ? { subscriptionCurrency: res.subscriptionCurrency } : {}),
          ...(res.nextBillingDate ? { nextBillingDate: res.nextBillingDate } : {}),
          ...(res.subscriptionEndDate ? { subscriptionEndDate: res.subscriptionEndDate } : {}),
          ...(typeof res.cancelAtPeriodEnd === "boolean"
            ? { cancelAtPeriodEnd: res.cancelAtPeriodEnd }
            : {}),
          ...(res.whopMembershipId ? { whopMembershipId: res.whopMembershipId } : {}),
          ...(res.whopPaymentId ? { whopPaymentId: res.whopPaymentId } : {}),
          ...(res.paidAt ? { paidAt: res.paidAt } : {}),
        };
        setActiveBusiness(updated);
        try {
          const saved = localStorage.getItem("service_map_registered_businesses");
          const list: BusinessProvider[] = saved ? JSON.parse(saved) : [];
          const idx = list.findIndex((b) => b.id === updated.id);
          if (idx >= 0) {
            list[idx] = { ...list[idx], ...updated };
            localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
            window.dispatchEvent(new Event("businesses-updated"));
          }
        } catch {
          // Ignore storage error
        }
      } else {
        setAccessGateMessage(
          res?.message || "Payment has not been confirmed by Whop yet. Complete checkout to activate your dashboard."
        );
      }
    } finally {
      setIsVerifyingAccess(false);
    }
  };

  const subscriptionActive = isBusinessSubscriptionActive(activeBusiness);

  return (
    <div className="min-h-screen font-sans selection:bg-accent selection:text-primary">
      {currentPage === "payment-success" ? (
        <PaymentSuccessPage
          activeBusiness={activeBusiness}
          onReturnToDashboard={handleReturnFromPaymentSuccess}
          onBackToHome={handleBackToHome}
        />
      ) : currentPage === "landing" ? (
        <LandingPage 
          onNavigateToBooking={handleNavigateToBooking} 
          onBusinessLoginSuccess={handleBusinessLoginSuccess}
        />
      ) : currentPage === "booking" ? (
        <ServiceMapPage 
          initialSearchQuery={initialSearchQuery} 
          onBackToHome={handleBackToHome} 
        />
      ) : (
        activeBusiness && (
          subscriptionActive ? (
            <BusinessDashboard 
              business={activeBusiness} 
              onLogout={handleBusinessLogout} 
            />
          ) : (
            <div className="min-h-screen bg-white text-[#1A1830] flex flex-col items-center justify-center p-6">
              <div className="w-full max-w-md bg-white/95 rounded-[2.25rem] border border-black/10 shadow-[0_30px_90px_-20px_rgba(0,0,0,0.14)] p-8 text-center space-y-6">
                <div className="w-14 h-14 rounded-2xl bg-black text-white flex items-center justify-center mx-auto">
                  <ShieldCheck size={26} />
                </div>

                <div className="space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-black/45 block">
                    Subscription Activation Required
                  </span>
                  <h1 className="text-2xl font-heading font-black tracking-tight text-black">
                    Activate {activeBusiness.name}
                  </h1>
                  <p className="text-xs text-black/65 font-medium leading-relaxed">
                    Your business dashboard unlocks automatically as soon as your Whop monthly subscription payment is confirmed.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-neutral-50 border border-black/8 text-left text-xs space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-black/50 font-medium">Business Email</span>
                    <span className="font-bold text-black truncate max-w-[200px]">{activeBusiness.email}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-black/50 font-medium">Subscription Status</span>
                    <span className="font-semibold text-amber-700 capitalize">
                      {activeBusiness.subscriptionStatus || "Pending Payment"}
                    </span>
                  </div>
                </div>

                {accessGateMessage && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800 text-left">
                    {accessGateMessage}
                  </div>
                )}

                <div className="space-y-2.5">
                  <a
                    href={BUSINESS_CHECKOUT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full rounded-2xl bg-black h-12 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2 no-underline shadow-md"
                  >
                    <CreditCard size={14} />
                    <span>Complete Payment on Whop</span>
                    <ExternalLink size={12} className="opacity-75" />
                  </a>

                  <button
                    type="button"
                    onClick={handleManualVerifySubscription}
                    disabled={isVerifyingAccess}
                    className="w-full rounded-2xl bg-black/5 hover:bg-black/10 border border-black/10 h-11 text-xs font-bold uppercase tracking-widest text-black transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <RefreshCw size={13} className={isVerifyingAccess ? "animate-spin" : ""} />
                    <span>{isVerifyingAccess ? "Verifying with Whop..." : "I Have Paid — Verify Access"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleBusinessLogout}
                    className="w-full py-2 text-xs font-semibold text-black/50 hover:text-black transition-colors cursor-pointer border-none bg-transparent inline-flex items-center justify-center gap-1.5"
                  >
                    <LogOut size={12} />
                    <span>Sign Out & Return Home</span>
                  </button>
                </div>
              </div>
            </div>
          )
        )
      )}
    </div>
  );
}
