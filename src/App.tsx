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
  submitProviderAccessRequestInFirestore,
  setBusinessSessionToken,
  signOutFirebase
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
  const [accessGateMessageType, setAccessGateMessageType] = useState<"info" | "success" | "error">("info");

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

  // Manual approval workflow: businesses are not blocked by automatic Whop webhook checks.
  // Clear transient banner when switching business accounts.
  useEffect(() => {
    setAccessGateMessage("");
    setAccessGateMessageType("info");
  }, [activeBusiness?.id]);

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
    void signOutFirebase();
    setBusinessSessionToken(null);
    setActiveBusiness(null);
    setAccessGateMessage("");
    setCurrentPage("landing");
  };

  const handleManualVerifySubscription = async () => {
    if (!activeBusiness) return;
    setIsVerifyingAccess(true);
    setAccessGateMessage("");
    setAccessGateMessageType("info");
    try {
      const res = await submitProviderAccessRequestInFirestore(activeBusiness);
      if (res.ok) {
        const updated: BusinessProvider = {
          ...activeBusiness,
          approvalStatus: "pending_review",
          accessRequestedAt: res.requestedAt,
          accessRequestedByUid: activeBusiness.firebaseUid,
          accessRequestedEmail: activeBusiness.email?.trim().toLowerCase(),
          updatedAt: res.requestedAt,
        };
        setActiveBusiness(updated);
        try {
          const saved = localStorage.getItem("service_map_registered_businesses");
          const list: BusinessProvider[] = saved ? JSON.parse(saved) : [];
          const idx = list.findIndex((b) => b.id === updated.id);
          if (idx >= 0) {
            list[idx] = { ...list[idx], ...updated };
          } else {
            list.push(updated);
          }
          localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
          window.dispatchEvent(new Event("businesses-updated"));
        } catch {
          // Ignore storage error
        }
        setAccessGateMessageType("success");
        setAccessGateMessage(
          "Your access request has been submitted successfully. We will review your payment and activate your UrbanDash account once approved."
        );
      } else {
        setAccessGateMessageType("error");
        setAccessGateMessage(
          res.error || "Unable to submit your access request right now. Please try again."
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
            <div className="min-h-screen relative isolate bg-[#F3F1FA] text-[#1A1830] flex flex-col items-center justify-center p-6 overflow-hidden">
              <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
                <div className="absolute -top-32 -left-24 w-[34rem] h-[34rem] rounded-full bg-[#6450FF]/20 blur-[110px]" />
                <div className="absolute top-[18%] -right-28 w-[32rem] h-[32rem] rounded-full bg-[#8C78FF]/22 blur-[120px]" />
                <div className="absolute bottom-[-8rem] left-[28%] w-[36rem] h-[36rem] rounded-full bg-[#A596FF]/24 blur-[120px]" />
              </div>
              <div className="w-full max-w-md liquid-glass-premium rounded-[2.25rem] p-8 text-center space-y-6">
                <div className="w-14 h-14 rounded-2xl liquid-glass-btn-dark flex items-center justify-center mx-auto">
                  <ShieldCheck size={26} />
                </div>

                <div className="space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-black/45 block">
                    Subscription Activation Required
                  </span>
                  <h1 className="text-2xl font-heading font-black tracking-tight text-[#1A1830]">
                    Activate {activeBusiness.name}
                  </h1>
                  <p className="text-xs text-[#1A1830]/65 font-medium leading-relaxed">
                    Complete your monthly subscription on Whop, then submit your access request for manual review and account activation.
                  </p>
                </div>

                <div className="p-4 rounded-2xl liquid-glass-surface text-left text-xs space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[#1A1830]/55 font-medium">Business Email</span>
                    <span className="font-bold text-[#1A1830] truncate max-w-[200px]">{activeBusiness.email}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[#1A1830]/55 font-medium">Review Status</span>
                    <span
                      className={`font-semibold capitalize ${
                        activeBusiness.approvalStatus === "rejected"
                          ? "text-red-700"
                          : "text-amber-700"
                      }`}
                    >
                      {activeBusiness.approvalStatus === "pending_review"
                        ? "Pending Review"
                        : activeBusiness.approvalStatus === "rejected"
                          ? "Rejected"
                          : activeBusiness.subscriptionStatus || "Pending Payment"}
                    </span>
                  </div>
                </div>

                {accessGateMessage && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-semibold text-left backdrop-blur-md ${
                      accessGateMessageType === "success"
                        ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-800"
                        : accessGateMessageType === "error"
                          ? "bg-red-500/10 border-red-500/25 text-red-700"
                          : "bg-amber-500/10 border-amber-500/25 text-amber-800"
                    }`}
                  >
                    {accessGateMessage}
                  </div>
                )}

                <div className="space-y-2.5">
                  <a
                    href={BUSINESS_CHECKOUT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full rounded-2xl liquid-glass-btn-dark h-12 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 no-underline"
                  >
                    <CreditCard size={14} />
                    <span>Complete Payment on Whop</span>
                    <ExternalLink size={12} className="opacity-75" />
                  </a>

                  <button
                    type="button"
                    onClick={handleManualVerifySubscription}
                    disabled={isVerifyingAccess}
                    className="w-full rounded-2xl liquid-glass-btn h-11 text-xs font-bold uppercase tracking-widest cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <RefreshCw size={13} className={isVerifyingAccess ? "animate-spin" : ""} />
                    <span>{isVerifyingAccess ? "Submitting Request..." : "I Have Paid — Verify Access"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleBusinessLogout}
                    className="w-full py-2 rounded-full text-xs font-semibold text-[#1A1830]/55 hover:text-[#1A1830] hover:bg-white/40 transition-colors cursor-pointer border-none bg-transparent inline-flex items-center justify-center gap-1.5"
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
