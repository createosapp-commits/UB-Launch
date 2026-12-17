import React, { useState, useEffect, FormEvent } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Building2,
  MapPin,
  DollarSign,
  Star,
  Clock,
  Power,
  Check,
  X,
  MessageSquare,
  LogOut,
  Settings,
  User,
  ChevronRight,
  Send,
  Bell,
  Phone,
  Layers,
  Receipt,
  FileText,
  CreditCard,
  Plus,
  Trash2,
  CheckCircle2,
  Printer,
  Download,
  AlertCircle,
  Navigation,
  Landmark,
  ShieldCheck,
  Edit3,
  Ban,
  FileCheck,
  CalendarClock,
  Camera,
  Upload,
  LifeBuoy,
  RefreshCw,
  KeyRound,
  Mail
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { GlassButton } from "@/components/ui/apple-tahoe-liquid-glass-button";
import {
  BusinessProvider,
  Booking,
  ChatMessage,
  BookingInvoice,
  InvoiceItem,
  ProviderReview,
  BookingRestrictionPolicy,
  BusinessBankingDetails
} from "../types";
import { sanitizeClientString, validateClientPhone, reportSecurityEvent } from "../lib/security";
import { downloadInvoicePdf } from "../lib/invoicePdf";
import {
  computeRouteMatrix,
  RouteDistanceResult,
  autocompletePlaces,
  getPlaceDetails,
  createPlacesSessionToken,
  geocodeAddress,
  reverseGeocodeCoords,
  isValidCoordinate,
  PlaceSuggestion,
  detectCurrentBrowserLocation
} from "../lib/location";
import {
  compareBookingsNewestFirst,
  canStartBookingAt,
  isFutureScheduledBooking,
  formatScheduledDateTimeLabel
} from "../lib/bookingSchedule";
import { compressImageFileToDataUrl } from "../lib/imageUpload";
import {
  updateBookingStatusInFirestore,
  updateBookingStatusServerValidatedApi,
  saveChatMessageToFirestore,
  subscribeToFirestoreBookings,
  subscribeToFirestoreChatMessages,
  notifyClientJobDone,
  subscribeToFirestoreReviews,
  saveProviderToFirestore,
  saveProviderDeletedChatCutoffs,
  deleteProviderFromFirestore,
  getProviderBankingApi,
  saveProviderBankingApi,
  saveProviderPolicyApi,
  fetchInvoicesApi,
  fetchInvoiceByIdApi,
  subscribeToProviderInvoices,
  mergeInvoiceRecords,
  createInvoiceApi,
  updateOrVoidInvoiceApi,
  verifyInvoicePaymentApi,
  submitPaymentArrangementApi,
  establishBusinessSessionFromFirebase,
  getBusinessSessionToken,
  verifyWhopSubscriptionApi,
  cancelWhopSubscriptionApi,
  submitCancellationRequestInFirestore,
  resetPasswordWithFirebase
} from "../firebaseService";
import { formatZar } from "../lib/currency";
import { auth } from "../firebaseClient";
import {
  loadLocalReviews,
  mergeReviews,
  computeProviderTrustStats
} from "../lib/reviews";
import { ProviderReviewsPanel } from "./ProviderReviews";

interface BusinessDashboardProps {
  business: BusinessProvider;
  onLogout: () => void;
}

export default function BusinessDashboard({ business, onLogout }: BusinessDashboardProps) {
  const [activeTab, setActiveTab] = useState<"dashboard" | "invoices" | "messaging" | "reviews" | "settings">("dashboard");
  const [currentBusiness, setCurrentBusiness] = useState<BusinessProvider>(business);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [providerInvoices, setProviderInvoices] = useState<BookingInvoice[]>([]);
  const [invoicesFilter, setInvoicesFilter] = useState<"all" | "awaiting_verification" | "unpaid" | "arrangements" | "paid" | "void">("all");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reviews, setReviews] = useState<ProviderReview[]>(() => loadLocalReviews());
  const [activeChatBookingId, setActiveChatBookingId] = useState<string | null>(null);
  const [inputText, setInputText] = useState("");

  // Saved success state triggers
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const [bizChatError, setBizChatError] = useState<string | null>(null);

  // Business Banking & Booking Restriction Policy state
  const [bankingForm, setBankingForm] = useState<BusinessBankingDetails>({
    accountHolderName: business.ownerName || business.name || "",
    bankName: "",
    accountNumber: "",
    accountType: "Cheque / Current",
    branchCode: "",
    paymentInstructions: ""
  });
  const [hasSavedBanking, setHasSavedBanking] = useState<boolean>(Boolean(business.hasBankingDetails));
  const [restrictionPolicy, setRestrictionPolicy] = useState<BookingRestrictionPolicy>(
    business.bookingRestrictionPolicy || "payment_required"
  );
  const [isSavingBanking, setIsSavingBanking] = useState(false);
  const [bankingStatusMessage, setBankingStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);
  const [policyStatusMessage, setPolicyStatusMessage] = useState<string | null>(null);

  // Invoice creation, editing, verification, voiding, and arrangement state
  const [invoiceModalBooking, setInvoiceModalBooking] = useState<Booking | null>(null);
  const [invoiceModalRecord, setInvoiceModalRecord] = useState<BookingInvoice | null>(null);
  const [invoiceMode, setInvoiceMode] = useState<"create" | "edit" | "view">("create");
  const [invoicePricingMode, setInvoicePricingMode] = useState<"flat" | "hourly">("flat");
  const [invoiceCustomPrice, setInvoiceCustomPrice] = useState<number>(business.priceHour > 0 ? business.priceHour : 0);
  const [invoiceServiceLabel, setInvoiceServiceLabel] = useState<string>("");
  const [invoiceServiceDesc, setInvoiceServiceDesc] = useState<string>("");
  const [invoiceDueDate, setInvoiceDueDate] = useState<string>(() =>
    new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [invoiceHours, setInvoiceHours] = useState<number>(1);
  const [invoiceHourlyRate, setInvoiceHourlyRate] = useState<number>(business.priceHour > 0 ? business.priceHour : 0);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);
  const [invoiceNotes, setInvoiceNotes] = useState<string>("");
  const [invoiceTaxRate, setInvoiceTaxRate] = useState<number>(0); // Percentage 0..35 (e.g. 15 for 15% VAT)
  const [newItemDesc, setNewItemDesc] = useState<string>("");
  const [newItemQty, setNewItemQty] = useState<number>(1);
  const [newItemPrice, setNewItemPrice] = useState<number>(0);
  const [isSendingInvoice, setIsSendingInvoice] = useState<boolean>(false);
  const [invoiceModalError, setInvoiceModalError] = useState<{ code?: string; message: string } | null>(null);
  const [invoiceSentSuccessAlert, setInvoiceSentSuccessAlert] = useState<string | null>(null);

  // Verification, Voiding & Arrangement actions
  const [verifyNote, setVerifyNote] = useState("");
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [showVoidForm, setShowVoidForm] = useState(false);
  const [voidReasonInput, setVoidReasonInput] = useState("");
  const [isVoidingInvoice, setIsVoidingInvoice] = useState(false);
  const [showAuditTrail, setShowAuditTrail] = useState(false);

  const [arrangementDateInput, setArrangementDateInput] = useState(() =>
    new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [arrangementAmountInput, setArrangementAmountInput] = useState<string>("");
  const [arrangementAllowBookings, setArrangementAllowBookings] = useState<boolean>(true);
  const [arrangementTermsInput, setArrangementTermsInput] = useState<string>("");
  const [isProcessingArrangement, setIsProcessingArrangement] = useState(false);
  const [showChatArrangementBox, setShowChatArrangementBox] = useState(false);

  // Business address pinpointing state in Settings
  const [settingsAddressSuggestions, setSettingsAddressSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showSettingsAddressSuggestions, setShowSettingsAddressSuggestions] = useState(false);
  const [isLocatingSettingsGps, setIsLocatingSettingsGps] = useState(false);
  const [settingsLocationError, setSettingsLocationError] = useState<string | null>(null);
  const settingsGeocodeTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsSessionTokenRef = React.useRef<string>(createPlacesSessionToken());

  // Google Routes API driving distance & ETA cache for provider's bookings
  const [bookingRouteDistances, setBookingRouteDistances] = useState<Record<string, RouteDistanceResult>>({});
  const [isCalculatingBookingDistances, setIsCalculatingBookingDistances] = useState(false);

  // Live clock tick so scheduled Start Job controls unlock automatically at booking time
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [bookingStartError, setBookingStartError] = useState<string | null>(null);

  // Profile / logo upload & subscription management UI states
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingProfilePic, setIsUploadingProfilePic] = useState(false);
  const [brandingStatusMsg, setBrandingStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isSyncingSubscription, setIsSyncingSubscription] = useState(false);
  const [isCancellingSubscription, setIsCancellingSubscription] = useState(false);
  const [showCancelSubscriptionConfirm, setShowCancelSubscriptionConfirm] = useState(false);
  const [cancellationReason, setCancellationReason] = useState("");
  const [subscriptionStatusMsg, setSubscriptionStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isSendingPasswordReset, setIsSendingPasswordReset] = useState(false);
  const [accountSecurityMsg, setAccountSecurityMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [confirmDeleteChatBookingId, setConfirmDeleteChatBookingId] = useState<string | null>(null);
  const deletedChatsStorageKey = `urbandash_biz_deleted_chats_${String(currentBusiness.id || "default").replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const [deletedChatCutoffs, setDeletedChatCutoffs] = useState<Record<string, number>>(() => {
    const initial = currentBusiness.deletedChatCutoffs && typeof currentBusiness.deletedChatCutoffs === "object"
      ? currentBusiness.deletedChatCutoffs
      : {};
    try {
      const saved = localStorage.getItem(deletedChatsStorageKey);
      const parsed = saved ? JSON.parse(saved) : {};
      return {
        ...initial,
        ...(parsed && typeof parsed === "object" ? parsed : {})
      };
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    if (!currentBusiness.deletedChatCutoffs || typeof currentBusiness.deletedChatCutoffs !== "object") return;
    setDeletedChatCutoffs((prev) => {
      const merged = { ...prev };
      let changed = false;
      for (const [k, v] of Object.entries(currentBusiness.deletedChatCutoffs || {})) {
        if (typeof v === "number" && v > (merged[k] || 0)) {
          merged[k] = v;
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        localStorage.setItem(deletedChatsStorageKey, JSON.stringify(merged));
      } catch {
        // Ignore storage error
      }
      return merged;
    });
  }, [currentBusiness.deletedChatCutoffs, deletedChatsStorageKey]);

  const getBizChatMsgMs = (m: ChatMessage): number => {
    if (m.createdAt) {
      const parsed = Date.parse(m.createdAt);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    const numMatch = /(?:m|msg)-(\d{10,15})/.exec(String(m.id || ""));
    if (numMatch) {
      const n = Number(numMatch[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 0;
  };

  const handleDeleteBusinessChat = (bookingId: string) => {
    const channelMsgs = messages.filter((m) => m.bookingId === bookingId);
    const maxMsgMs = channelMsgs.reduce((acc, m) => Math.max(acc, getBizChatMsgMs(m)), 0);
    const cutoffMs = Math.max(Date.now(), maxMsgMs);
    const nextCutoffs = { ...deletedChatCutoffs, [bookingId]: cutoffMs };
    setDeletedChatCutoffs(nextCutoffs);
    setConfirmDeleteChatBookingId(null);
    try {
      localStorage.setItem(deletedChatsStorageKey, JSON.stringify(nextCutoffs));
    } catch {
      // Ignore storage error
    }
    void saveProviderDeletedChatCutoffs(currentBusiness.id, nextCutoffs);
    setActiveChatBookingId(null);
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  // Keep subscription state synchronized with Whop on dashboard mount
  useEffect(() => {
    let active = true;
    verifyWhopSubscriptionApi()
      .then((res) => {
        if (!active || !res) return;
        setCurrentBusiness((prev) => {
          const next: BusinessProvider = {
            ...prev,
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
          return next;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentBusiness.id]);

  // Load bookings and messages with Firebase real-time listeners
  useEffect(() => {
    const matchesBusiness = (b: Booking) =>
      b.providerId === currentBusiness.id ||
      b.providerName.toLowerCase() === currentBusiness.name.toLowerCase() ||
      (Boolean(currentBusiness.phone) && b.providerPhone === currentBusiness.phone);

    const loadState = () => {
      try {
        const savedBookings = localStorage.getItem("service_map_active_bookings");
        if (savedBookings) {
          const parsed: Booking[] = JSON.parse(savedBookings);
          const matched = parsed
            .filter((b) => matchesBusiness(b) && b.status !== "declined")
            .sort(compareBookingsNewestFirst);
          setBookings(matched);
        }

        const savedMessages = localStorage.getItem("service_map_chat_messages");
        if (savedMessages) {
          setMessages(JSON.parse(savedMessages));
        }
      } catch (err) {
        console.error("Error loading states: ", err);
      }
    };

    loadState();
    window.addEventListener("bookings-updated", loadState);
    window.addEventListener("storage", loadState);

    // Subscribe to Firestore real-time bookings scoped to this provider
    const unsubBookings = subscribeToFirestoreBookings(
      { role: "business", providerId: currentBusiness.id },
      (firestoreBookings) => {
        const matched = firestoreBookings
          .filter((b) => matchesBusiness(b) && b.status !== "declined")
          .sort(compareBookingsNewestFirst);
        setBookings(matched);
      }
    );

    // Subscribe to Firestore real-time chat messages scoped to this provider
    const unsubChat = subscribeToFirestoreChatMessages(
      { role: "business", providerId: currentBusiness.id },
      (firestoreMsgs) => {
      if (firestoreMsgs && firestoreMsgs.length > 0) {
        setMessages((prevLocal) => {
          const seenIds = new Set(firestoreMsgs.map((m) => m.id));
          const seenSignatures = new Set(
            firestoreMsgs.map((m) => `${m.bookingId}|${m.sender}|${m.createdAt || ""}|${m.text}`)
          );
          const merged = [
            ...firestoreMsgs,
            ...prevLocal.filter(
              (m) =>
                !seenIds.has(m.id) &&
                !seenSignatures.has(`${m.bookingId}|${m.sender}|${m.createdAt || ""}|${m.text}`)
            )
          ].sort((a, b) => {
            const msA = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
            const msB = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
            return msA - msB;
          });
          try {
            localStorage.setItem("service_map_chat_messages", JSON.stringify(merged));
          } catch {
            // Ignore local cache quota issues
          }
          return merged;
        });
      }
    });

    // Subscribe to Firestore + local reviews
    const syncLocalReviews = () => {
      setReviews((prev) => mergeReviews(prev, loadLocalReviews()));
    };
    window.addEventListener("reviews-updated", syncLocalReviews);
    window.addEventListener("storage", syncLocalReviews);
    const unsubReviews = subscribeToFirestoreReviews((remoteReviews) => {
      setReviews(mergeReviews(remoteReviews, loadLocalReviews()));
    });

    return () => {
      unsubBookings();
      unsubChat();
      unsubReviews();
      window.removeEventListener("bookings-updated", loadState);
      window.removeEventListener("storage", loadState);
      window.removeEventListener("reviews-updated", syncLocalReviews);
      window.removeEventListener("storage", syncLocalReviews);
    };
  }, [currentBusiness.id, currentBusiness.name, currentBusiness.phone]);

  // Load business banking details, restriction policy & authoritative invoices from Firebase Client SDK
  const refreshBusinessFinancials = React.useCallback(async () => {
    if (!currentBusiness.id) return;
    if (!getBusinessSessionToken() && currentBusiness.email && auth.currentUser) {
      await establishBusinessSessionFromFirebase(currentBusiness.email, currentBusiness.id).catch(() => false);
    }
    const [bankRes, invRes] = await Promise.all([
      getProviderBankingApi(currentBusiness.id),
      fetchInvoicesApi({ providerId: currentBusiness.id }, "business")
    ]);
    if (bankRes.banking) {
      setBankingForm(bankRes.banking);
      setHasSavedBanking(true);
    }
    if (bankRes.bookingRestrictionPolicy) {
      setRestrictionPolicy(bankRes.bookingRestrictionPolicy);
    }
    if (Array.isArray(invRes.invoices)) {
      setProviderInvoices(invRes.invoices);
    }
  }, [currentBusiness.id, currentBusiness.email]);

  useEffect(() => {
    void refreshBusinessFinancials();
  }, [refreshBusinessFinancials]);

  useEffect(() => {
    if (!currentBusiness.id) return;
    const unsubInvoices = subscribeToProviderInvoices(
      currentBusiness.id,
      currentBusiness.email,
      (liveInvoices) => {
        setProviderInvoices(liveInvoices);
      }
    );
    return () => unsubInvoices();
  }, [currentBusiness.id, currentBusiness.email]);

  useEffect(() => {
    if (activeTab === "invoices" || activeTab === "settings") {
      void refreshBusinessFinancials();
    }
  }, [activeTab, refreshBusinessFinancials]);

  const trustStats = computeProviderTrustStats(currentBusiness, reviews);

  // Handle status toggle (Online/Offline)
  const toggleOnlineStatus = () => {
    const updated = { 
      ...currentBusiness, 
      isOffline: !currentBusiness.isOffline 
    };
    setCurrentBusiness(updated);
    saveBusinessChanges(updated);
  };

  const saveBusinessChanges = (updatedBiz: BusinessProvider) => {
    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) {
        const list: BusinessProvider[] = JSON.parse(saved);
        const idx = list.findIndex(b => b.id === updatedBiz.id);
        if (idx !== -1) {
          list[idx] = { ...list[idx], ...updatedBiz };
        } else {
          list.push(updatedBiz);
        }
        localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
      } else {
        localStorage.setItem("service_map_registered_businesses", JSON.stringify([updatedBiz]));
      }
      window.dispatchEvent(new Event("businesses-updated"));
      saveProviderToFirestore(updatedBiz).catch(() => {});
    } catch (err) {
      console.error(err);
    }
  };

  // Compute actual road driving distances & ETAs for bookings via Google Routes API when provider or booking locations change
  useEffect(() => {
    if (!isValidCoordinate(currentBusiness.lat, currentBusiness.lng) || bookings.length === 0) {
      setBookingRouteDistances({});
      setIsCalculatingBookingDistances(false);
      return;
    }

    let cancelled = false;
    setIsCalculatingBookingDistances(true);

    computeRouteMatrix(
      { lat: currentBusiness.lat, lng: currentBusiness.lng },
      bookings.map((b) => ({
        id: b.id,
        lat: typeof b.clientLat === "number" ? b.clientLat : NaN,
        lng: typeof b.clientLng === "number" ? b.clientLng : NaN
      }))
    )
      .then((res) => {
        if (cancelled) return;
        const map: Record<string, RouteDistanceResult> = {};
        for (const item of res.results) {
          map[item.id] = item;
        }
        setBookingRouteDistances(map);
      })
      .finally(() => {
        if (!cancelled) setIsCalculatingBookingDistances(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentBusiness.lat, currentBusiness.lng, bookings]);

  const computeBookingDistanceEta = (b: Booking) => {
    const hasCoords =
      isValidCoordinate(currentBusiness.lat, currentBusiness.lng) &&
      isValidCoordinate(b.clientLat, b.clientLng);
    if (!hasCoords) {
      return { available: false as const, loading: false };
    }
    const route = bookingRouteDistances[b.id];
    if (route?.available && typeof route.distanceKm === "number" && route.etaLabel) {
      return {
        available: true as const,
        distanceKm: route.distanceKm,
        etaLabel: route.etaLabel
      };
    }
    return {
      available: false as const,
      loading: isCalculatingBookingDistances && !route
    };
  };

  // Update Booking Status with schedule start validation, driving ETA, and completion metadata
  const handleUpdateBookingStatus = async (bookingId: string, newStatus: Booking['status'], extraData?: Partial<Booking>) => {
    try {
      setBookingStartError(null);
      const targetBooking = bookings.find(b => b.id === bookingId);

      // Enforce future job start restriction before updating state
      if (newStatus === "in_progress" && targetBooking) {
        const startCheck = canStartBookingAt(targetBooking, Date.now());
        if (!startCheck.allowed) {
          setBookingStartError(startCheck.message || "This job cannot be started before its scheduled date and time.");
          return;
        }
      }

      let computedEtaData: Partial<Booking> = {};

      if (newStatus === "en_route" && targetBooking) {
        let cLat = targetBooking.clientLat;
        let cLng = targetBooking.clientLng;
        if (!isValidCoordinate(cLat, cLng) && targetBooking.address) {
          const geo = await geocodeAddress(targetBooking.address, {
            lat: currentBusiness.lat,
            lng: currentBusiness.lng
          });
          if (geo.best) {
            cLat = geo.best.lat;
            cLng = geo.best.lng;
          }
        }
        if (isValidCoordinate(currentBusiness.lat, currentBusiness.lng) && isValidCoordinate(cLat, cLng)) {
          const matrixRes = await computeRouteMatrix(
            { lat: currentBusiness.lat, lng: currentBusiness.lng },
            [{ id: bookingId, lat: cLat as number, lng: cLng as number }]
          );
          const route = matrixRes.results[0];
          computedEtaData = {
            ...(route?.available && route.durationMinutes !== undefined ? { etaMinutes: route.durationMinutes } : {}),
            clientLat: cLat,
            clientLng: cLng,
            providerLat: currentBusiness.lat,
            providerLng: currentBusiness.lng
          };
        } else if (targetBooking.etaMinutes !== undefined) {
          computedEtaData = { etaMinutes: targetBooking.etaMinutes };
        }
      }

      const combinedExtra: Partial<Booking> = {
        ...computedEtaData,
        ...(newStatus === 'completed' ? { completedAt: new Date().toISOString(), clientNotifiedOfCompletion: true } : {}),
        ...(extraData || {})
      };

      // Validate on backend (and persist via Firestore rules) for start-time enforcement
      if (targetBooking && (newStatus === "in_progress" || newStatus === "accepted" || newStatus === "en_route" || newStatus === "completed")) {
        const serverCheck = await updateBookingStatusServerValidatedApi(targetBooking, newStatus, combinedExtra);
        if (!serverCheck.success) {
          setBookingStartError(serverCheck.error || "Unable to update booking status due to schedule rules.");
          return;
        }
      } else {
        await updateBookingStatusInFirestore(bookingId, newStatus, combinedExtra).catch(() => {});
      }

      const savedBookings = localStorage.getItem("service_map_active_bookings");
      if (savedBookings) {
        const parsed: Booking[] = JSON.parse(savedBookings);
        const updated = parsed.map(b =>
          b.id === bookingId ? { ...b, status: newStatus, ...combinedExtra } : b
        );
        localStorage.setItem("service_map_active_bookings", JSON.stringify(updated));
        window.dispatchEvent(new Event("bookings-updated"));
      }

      setBookings(prev =>
        prev
          .map(b => b.id === bookingId ? { ...b, status: newStatus, ...combinedExtra } : b)
          .sort(compareBookingsNewestFirst)
      );
    } catch (err) {
      console.error(err);
    }
  };

  // Synchronize updated invoice into bookings, providerInvoices, and local cache
  const syncInvoiceLocally = (inv: BookingInvoice) => {
    setProviderInvoices((prev) => {
      const idx = prev.findIndex((i) => i.id === inv.id);
      if (idx === -1) return [inv, ...prev];
      const next = [...prev];
      next[idx] = inv;
      return next;
    });
    setInvoiceModalRecord(inv);
    setInvoiceModalBooking((prev) => (prev && prev.id === inv.bookingId ? { ...prev, invoice: inv } : prev));
    setBookings((prev) =>
      prev.map((b) => (b.id === inv.bookingId ? { ...b, invoice: inv } : b))
    );
    try {
      const saved = localStorage.getItem("service_map_active_bookings");
      if (saved) {
        const list: Booking[] = JSON.parse(saved);
        const updated = list.map((b) => (b.id === inv.bookingId ? { ...b, invoice: inv } : b));
        localStorage.setItem("service_map_active_bookings", JSON.stringify(updated));
        window.dispatchEvent(new Event("bookings-updated"));
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Job Completion: Notify the client and prompt invoice generation
  const handleNotifyJobDone = async (b: Booking) => {
    await handleUpdateBookingStatus(b.id, "completed", {
      completedAt: new Date().toISOString(),
      clientNotifiedOfCompletion: true
    });
    await notifyClientJobDone(b.id, currentBusiness.name, {
      providerId: currentBusiness.id,
      clientId: b.clientId
    });
    if (!b.invoice || b.invoice.status === "void") {
      openCreateInvoiceModal(b);
    } else {
      await openViewInvoiceModal(b);
    }
  };

  const resetModalAuxiliaryState = () => {
    setInvoiceModalError(null);
    setVerifyNote("");
    setShowVoidForm(false);
    setVoidReasonInput("");
    setShowAuditTrail(false);
  };

  // Open Create Invoice Modal
  const openCreateInvoiceModal = (booking: Booking) => {
    resetModalAuxiliaryState();
    const baseRate = booking.priceHour > 0
      ? booking.priceHour
      : (currentBusiness.priceHour > 0 ? currentBusiness.priceHour : 0);
    setInvoiceModalBooking(booking);
    setInvoiceModalRecord(null);
    setInvoiceMode("create");
    setInvoicePricingMode("flat");
    setInvoiceCustomPrice(baseRate);
    setInvoiceServiceLabel(booking.serviceName || "Service Charge");
    setInvoiceServiceDesc(booking.serviceName || "");
    setInvoiceDueDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
    setInvoiceHours(1);
    setInvoiceHourlyRate(baseRate);
    setInvoiceItems([]);
    setInvoiceNotes(`Please pay directly to our registered bank account using your invoice payment reference, then click "I've made the payment" to upload proof.`);
    setInvoiceTaxRate(0);
  };

  // Open Edit Invoice Modal (for unpaid / unsettled invoices)
  const openEditInvoiceModal = (inv: BookingInvoice, booking?: Booking) => {
    resetModalAuxiliaryState();
    const matchedBooking: Booking = booking || bookings.find((b) => b.id === inv.bookingId) || {
      id: inv.bookingId,
      serviceName: inv.serviceName || "Service",
      providerName: inv.providerName || currentBusiness.name,
      providerPhone: inv.providerPhone || currentBusiness.phone,
      priceHour: currentBusiness.priceHour || 0,
      status: "completed",
      scheduledTime: "Booked Service",
      address: inv.clientAddress || "",
      notes: "",
      clientId: inv.clientId,
      clientName: inv.clientName,
      clientEmail: inv.clientEmail,
      clientAddress: inv.clientAddress,
      providerId: inv.providerId || currentBusiness.id,
      invoice: inv
    };
    setInvoiceModalBooking(matchedBooking);
    setInvoiceModalRecord(inv);
    setInvoiceMode("edit");
    setInvoicePricingMode(inv.pricingMode || "flat");
    setInvoiceCustomPrice(inv.laborTotal || 0);
    setInvoiceServiceLabel(inv.serviceChargeLabel || matchedBooking.serviceName || "Service Charge");
    setInvoiceServiceDesc(inv.serviceDescription || inv.serviceChargeLabel || matchedBooking.serviceName || "");
    setInvoiceDueDate(inv.dueDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
    setInvoiceHours(inv.hoursWorked || 1);
    setInvoiceHourlyRate(inv.hourlyRate || 0);
    setInvoiceItems(inv.items || []);
    setInvoiceNotes(inv.notes || "");
    const pct =
      typeof inv.taxRate === "number"
        ? inv.taxRate <= 1 && inv.taxRate > 0
          ? Math.round(inv.taxRate * 1000) / 10
          : inv.taxRate
        : inv.subtotal > 0
        ? Math.round((inv.tax / inv.subtotal) * 1000) / 10
        : 0;
    setInvoiceTaxRate(pct);
  };

  // Open View / Verify Invoice Modal (always fetches full invoice record with full banking & proof image/PDF)
  const openViewInvoiceModal = async (bookingOrInv: Booking | BookingInvoice) => {
    resetModalAuxiliaryState();
    const isInvoiceObj = "invoiceNumber" in bookingOrInv;
    const invSummary = isInvoiceObj ? bookingOrInv : bookingOrInv.invoice || null;
    const matchedBooking: Booking | null = isInvoiceObj
      ? bookings.find((b) => b.id === bookingOrInv.bookingId) || {
          id: bookingOrInv.bookingId,
          serviceName: bookingOrInv.serviceName || "Service",
          providerName: bookingOrInv.providerName || currentBusiness.name,
          providerPhone: bookingOrInv.providerPhone || currentBusiness.phone,
          priceHour: currentBusiness.priceHour || 0,
          status: "completed",
          scheduledTime: "Booked Service",
          address: bookingOrInv.clientAddress || "",
          notes: "",
          clientId: bookingOrInv.clientId,
          clientName: bookingOrInv.clientName,
          clientEmail: bookingOrInv.clientEmail,
          clientAddress: bookingOrInv.clientAddress,
          providerId: bookingOrInv.providerId || currentBusiness.id,
          invoice: bookingOrInv
        }
      : bookingOrInv;

    setInvoiceModalBooking(matchedBooking);
    setInvoiceModalRecord(invSummary);
    setInvoiceMode("view");

    if (invSummary) {
      setArrangementDateInput(
        invSummary.paymentArrangement?.requestedDate ||
          invSummary.paymentArrangement?.agreedDate ||
          invSummary.dueDate ||
          new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      );
      setArrangementAmountInput(
        String(
          invSummary.paymentArrangement?.requestedAmount ??
            invSummary.paymentArrangement?.agreedAmount ??
            invSummary.total
        )
      );
      setArrangementAllowBookings(invSummary.paymentArrangement?.allowContinuedBookings !== false);
      setArrangementTermsInput(invSummary.paymentArrangement?.terms || "");

      const fullRes = await fetchInvoiceByIdApi(invSummary.id, "business");
      if (fullRes.invoice) {
        const merged = mergeInvoiceRecords(invSummary, fullRes.invoice) || fullRes.invoice;
        setInvoiceModalRecord(merged);
        setProviderInvoices((prev) => {
          const exists = prev.some((i) => i.id === merged.id);
          return exists ? prev.map((i) => (i.id === merged.id ? merged : i)) : [merged, ...prev];
        });
      }
    }
  };

  // Add Item to Invoice
  const handleAddItemToInvoice = () => {
    const desc = newItemDesc.trim();
    const qty = Number(newItemQty) || 1;
    const price = Number(newItemPrice) || 0;
    if (!desc || price <= 0) return;

    const item: InvoiceItem = {
      id: `item-${Date.now()}`,
      description: desc,
      quantity: qty,
      unitPrice: price,
      amount: Math.round(qty * price * 100) / 100
    };
    setInvoiceItems(prev => [...prev, item]);
    setNewItemDesc("");
    setNewItemQty(1);
    setNewItemPrice(0);
  };

  // Remove Item from Invoice
  const handleRemoveItemFromInvoice = (id: string) => {
    setInvoiceItems(prev => prev.filter(i => i.id !== id));
  };

  // Computed invoice amounts based on selected pricing mode (Custom Service Price vs Hourly Rate)
  const effectiveServiceCharge = Math.round(
    (invoicePricingMode === "flat"
      ? Math.max(0, Number(invoiceCustomPrice) || 0)
      : Math.max(0, Number(invoiceHours) || 0) * Math.max(0, Number(invoiceHourlyRate) || 0)) * 100
  ) / 100;
  const effectiveItemsTotal = invoiceItems.reduce((acc, it) => acc + (it.amount || 0), 0);
  const effectiveSubtotal = Math.round((effectiveServiceCharge + effectiveItemsTotal) * 100) / 100;
  const effectiveTax = Math.round(effectiveSubtotal * (Math.max(0, invoiceTaxRate) / 100) * 100) / 100;
  const effectiveTotal = Math.round((effectiveSubtotal + effectiveTax) * 100) / 100;

  // Save / Send Invoice (Create or Edit via Authoritative Backend API)
  const handleSaveOrSendInvoice = async () => {
    if (!invoiceModalBooking || effectiveTotal <= 0) return;
    setIsSendingInvoice(true);
    setInvoiceModalError(null);

    if (invoiceMode === "edit" && invoiceModalRecord) {
      const res = await updateOrVoidInvoiceApi(invoiceModalRecord.id, {
        action: "edit",
        pricingMode: invoicePricingMode,
        serviceChargeLabel: sanitizeClientString(invoiceServiceLabel.trim()) || invoiceModalBooking.serviceName || "Service Charge",
        serviceDescription: sanitizeClientString(invoiceServiceDesc.trim()),
        hoursWorked: invoicePricingMode === "flat" ? 1 : Math.max(0, Number(invoiceHours) || 0),
        hourlyRate: invoicePricingMode === "flat" ? effectiveServiceCharge : Math.max(0, Number(invoiceHourlyRate) || 0),
        items: invoiceItems,
        taxRate: Math.max(0, invoiceTaxRate),
        dueDate: invoiceDueDate,
        notes: sanitizeClientString(invoiceNotes)
      });
      setIsSendingInvoice(false);
      if (!res.success || !res.invoice) {
        setInvoiceModalError({ message: res.error || "Failed to update invoice." });
        return;
      }
      syncInvoiceLocally(res.invoice);
      setInvoiceMode("view");
      setInvoiceSentSuccessAlert(`Invoice #${res.invoice.invoiceNumber} updated (${formatZar(res.invoice.total)}).`);
      setTimeout(() => setInvoiceSentSuccessAlert(null), 4000);
      return;
    }

    const res = await createInvoiceApi({
      bookingId: invoiceModalBooking.id,
      providerId: currentBusiness.id,
      pricingMode: invoicePricingMode,
      serviceChargeLabel: sanitizeClientString(invoiceServiceLabel.trim()) || invoiceModalBooking.serviceName || "Service Charge",
      serviceDescription: sanitizeClientString(invoiceServiceDesc.trim()),
      hoursWorked: invoicePricingMode === "flat" ? 1 : Math.max(0, Number(invoiceHours) || 0),
      hourlyRate: invoicePricingMode === "flat" ? effectiveServiceCharge : Math.max(0, Number(invoiceHourlyRate) || 0),
      items: invoiceItems,
      taxRate: Math.max(0, invoiceTaxRate),
      dueDate: invoiceDueDate,
      notes: sanitizeClientString(invoiceNotes)
    });

    setIsSendingInvoice(false);
    if (!res.success || !res.invoice) {
      setInvoiceModalError({
        code: res.code,
        message: res.error || "Could not create invoice."
      });
      return;
    }

    syncInvoiceLocally(res.invoice);
    setInvoiceModalBooking(null);
    setInvoiceModalRecord(null);
    setInvoiceSentSuccessAlert(
      `Invoice #${res.invoice.invoiceNumber} (${formatZar(res.invoice.total)}) issued with your banking details & sent to customer!`
    );
    setTimeout(() => setInvoiceSentSuccessAlert(null), 5000);
  };

  // Business Payment Verification Decision
  const handleVerifyPaymentDecision = async (decision: "received" | "not_received" | "request_proof") => {
    const activeInv = invoiceModalRecord || invoiceModalBooking?.invoice;
    if (!activeInv) return;
    setIsVerifyingPayment(true);
    setInvoiceModalError(null);

    const res = await verifyInvoicePaymentApi(activeInv.id, {
      decision,
      note: sanitizeClientString(verifyNote.trim())
    });

    setIsVerifyingPayment(false);
    if (!res.success || !res.invoice) {
      setInvoiceModalError({ message: res.error || "Failed to record payment verification." });
      return;
    }
    syncInvoiceLocally(res.invoice);
    setVerifyNote("");
    const msgMap = {
      received: `Payment confirmed for Invoice #${res.invoice.invoiceNumber}. Booking restriction (if any) has been lifted.`,
      not_received: `Marked Invoice #${res.invoice.invoiceNumber} as Payment Not Received and notified the customer.`,
      request_proof: `Requested additional proof of payment from customer for Invoice #${res.invoice.invoiceNumber}.`
    };
    setInvoiceSentSuccessAlert(msgMap[decision]);
    setTimeout(() => setInvoiceSentSuccessAlert(null), 5000);
  };

  // Void / Cancel Invoice
  const handleVoidInvoice = async () => {
    const activeInv = invoiceModalRecord || invoiceModalBooking?.invoice;
    if (!activeInv) return;
    if (voidReasonInput.trim().length < 3) {
      setInvoiceModalError({ message: "Please provide a clear reason (at least 3 characters) to cancel/void this invoice." });
      return;
    }
    setIsVoidingInvoice(true);
    setInvoiceModalError(null);
    const res = await updateOrVoidInvoiceApi(activeInv.id, {
      action: "void",
      voidReason: sanitizeClientString(voidReasonInput.trim())
    });
    setIsVoidingInvoice(false);
    if (!res.success || !res.invoice) {
      setInvoiceModalError({ message: res.error || "Failed to void invoice." });
      return;
    }
    syncInvoiceLocally(res.invoice);
    setShowVoidForm(false);
    setVoidReasonInput("");
    setInvoiceSentSuccessAlert(`Invoice #${res.invoice.invoiceNumber} has been voided.`);
    setTimeout(() => setInvoiceSentSuccessAlert(null), 4000);
  };

  // Payment Arrangement Decision (Approve / Decline)
  const handleArrangementDecision = async (
    inv: BookingInvoice,
    action: "approve" | "decline"
  ) => {
    if (action === "approve" && !arrangementDateInput.trim()) {
      setInvoiceModalError({ message: "Please specify an agreed payment date." });
      return;
    }
    setIsProcessingArrangement(true);
    setInvoiceModalError(null);
    const parsedAmt = parseFloat(arrangementAmountInput);
    const res = await submitPaymentArrangementApi(
      inv.id,
      action === "approve"
        ? {
            action: "approve",
            agreedDate: arrangementDateInput.trim(),
            ...(Number.isFinite(parsedAmt) && parsedAmt >= 0 ? { agreedAmount: parsedAmt } : {}),
            allowContinuedBookings: arrangementAllowBookings,
            terms: sanitizeClientString(arrangementTermsInput.trim())
          }
        : {
            action: "decline",
            terms: sanitizeClientString(arrangementTermsInput.trim())
          }
    );
    setIsProcessingArrangement(false);
    if (!res.success || !res.invoice) {
      setInvoiceModalError({ message: res.error || "Could not process arrangement." });
      return;
    }
    syncInvoiceLocally(res.invoice);
    setShowChatArrangementBox(false);
    setInvoiceSentSuccessAlert(
      action === "approve"
        ? `Payment arrangement approved for Invoice #${res.invoice.invoiceNumber}.`
        : `Payment arrangement declined for Invoice #${res.invoice.invoiceNumber}.`
    );
    setTimeout(() => setInvoiceSentSuccessAlert(null), 4500);
  };

  // Save Banking Details in Settings
  const handleSaveBankingDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setBankingStatusMessage(null);
    if (bankingForm.accountHolderName.trim().length < 2) {
      setBankingStatusMessage({ type: "error", text: "Account holder name is required." });
      return;
    }
    if (bankingForm.bankName.trim().length < 2) {
      setBankingStatusMessage({ type: "error", text: "Bank name is required." });
      return;
    }
    const cleanAcc = bankingForm.accountNumber.replace(/\s+/g, "").trim();
    if (!/^[a-zA-Z0-9\-]{5,40}$/.test(cleanAcc)) {
      setBankingStatusMessage({ type: "error", text: "Account number must be 5 to 40 alphanumeric digits." });
      return;
    }
    if (!/^[a-zA-Z0-9\-]{3,20}$/.test(bankingForm.branchCode.trim())) {
      setBankingStatusMessage({ type: "error", text: "Branch code must be 3 to 20 characters." });
      return;
    }

    setIsSavingBanking(true);
    const res = await saveProviderBankingApi(currentBusiness.id, {
      ...bankingForm,
      accountNumber: cleanAcc,
      bookingRestrictionPolicy: restrictionPolicy
    });
    setIsSavingBanking(false);
    if (!res.success || !res.banking) {
      setBankingStatusMessage({ type: "error", text: res.error || "Could not save banking details." });
      return;
    }
    setBankingForm(res.banking);
    setHasSavedBanking(true);
    const updatedBiz: BusinessProvider = {
      ...currentBusiness,
      hasBankingDetails: true,
      bookingRestrictionPolicy: res.bookingRestrictionPolicy || restrictionPolicy
    };
    setCurrentBusiness(updatedBiz);
    saveBusinessChanges(updatedBiz);
    setBankingStatusMessage({ type: "success", text: "Business banking details saved securely and ready for invoices." });
    setTimeout(() => setBankingStatusMessage(null), 4000);
  };

  // Save Booking Restriction Policy in Settings
  const handlePolicyChange = async (newPolicy: BookingRestrictionPolicy) => {
    setRestrictionPolicy(newPolicy);
    setPolicyStatusMessage(null);
    setIsSavingPolicy(true);
    const res = await saveProviderPolicyApi(currentBusiness.id, newPolicy);
    setIsSavingPolicy(false);
    if (!res.success) {
      setPolicyStatusMessage(res.error || "Failed to update policy.");
      return;
    }
    const updatedBiz: BusinessProvider = {
      ...currentBusiness,
      bookingRestrictionPolicy: newPolicy
    };
    setCurrentBusiness(updatedBiz);
    saveBusinessChanges(updatedBiz);
    setPolicyStatusMessage("Booking restriction policy updated.");
    setTimeout(() => setPolicyStatusMessage(null), 3500);
  };

  // Decline Booking (Updates status to declined so Firestore rules remain tamper-safe)
  const handleDeclineBooking = (bookingId: string) => {
    try {
      const savedBookings = localStorage.getItem("service_map_active_bookings");
      if (savedBookings) {
        const parsed: Booking[] = JSON.parse(savedBookings);
        const updated = parsed.map(b => b.id === bookingId ? { ...b, status: "declined" as const } : b);
        localStorage.setItem("service_map_active_bookings", JSON.stringify(updated));
        window.dispatchEvent(new Event("bookings-updated"));
      }
      setBookings(prev => prev.filter(b => b.id !== bookingId));
      updateBookingStatusInFirestore(bookingId, "declined").catch(() => {});
    } catch (err) {
      console.error(err);
    }
  };

  // Send message with registered business display name
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    setBizChatError(null);
    const rawText = inputText.trim();
    if (!rawText || !activeChatBookingId) return;

    if (rawText.length > 1000) {
      setBizChatError("Your message exceeds the maximum allowed length (1000 characters).");
      return;
    }

    const cleanText = sanitizeClientString(rawText);
    const targetBooking = bookings.find((b) => b.id === activeChatBookingId);
    const createdAt = new Date().toISOString();

    const newMsg: ChatMessage = {
      id: `m-${Date.now()}`,
      bookingId: activeChatBookingId,
      sender: "provider",
      senderName: currentBusiness.name,
      senderId: currentBusiness.id,
      providerId: currentBusiness.id,
      providerName: currentBusiness.name,
      ...(targetBooking?.clientId ? { clientId: targetBooking.clientId } : {}),
      createdAt,
      text: cleanText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    try {
      const savedMessages = localStorage.getItem("service_map_chat_messages");
      const currentMsgs = savedMessages ? JSON.parse(savedMessages) : [];
      const updated = [...currentMsgs, newMsg];
      localStorage.setItem("service_map_chat_messages", JSON.stringify(updated));
      setMessages(updated);

      // Save to Firebase Firestore with registered sender metadata
      saveChatMessageToFirestore({
        id: newMsg.id,
        bookingId: activeChatBookingId,
        text: cleanText,
        senderName: currentBusiness.name,
        senderType: "provider",
        timestamp: newMsg.timestamp,
        senderId: currentBusiness.id,
        providerId: currentBusiness.id,
        providerName: currentBusiness.name,
        ...(targetBooking?.clientId ? { clientId: targetBooking.clientId } : {}),
        createdAt
      });
    } catch (err) {
      console.error(err);
    }

    setInputText("");
  };

  // Merge provider invoices from API and booking mirrors so stats & Invoice Center always stay up to date
  const combinedInvoices = React.useMemo(() => {
    const map = new Map<string, BookingInvoice>();
    for (const inv of providerInvoices) {
      if (inv?.id) {
        const merged = mergeInvoiceRecords(map.get(inv.id), inv);
        if (merged) map.set(inv.id, merged);
      }
    }
    for (const b of bookings) {
      if (b.invoice?.id) {
        const merged = mergeInvoiceRecords(map.get(b.invoice.id), b.invoice);
        if (merged) map.set(b.invoice.id, merged);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );
  }, [providerInvoices, bookings]);

  const invoiceByBookingId = React.useMemo(() => {
    const map = new Map<string, BookingInvoice>();
    for (const inv of combinedInvoices) {
      if (!inv.bookingId) continue;
      const existing = map.get(inv.bookingId);
      const merged = mergeInvoiceRecords(existing, inv);
      if (merged) map.set(inv.bookingId, merged);
    }
    return map;
  }, [combinedInvoices]);

  const invoicesNeedingAttention = combinedInvoices.filter(
    (inv) =>
      inv.status === "payment_submitted" ||
      (inv.paymentArrangement?.status === "requested" && inv.status !== "paid" && inv.status !== "void")
  );

  // Statistics calculation
  const activeBookings = bookings.filter(b => b.status !== "completed" && b.status !== "declined");
  const completedBookings = bookings.filter(b => b.status === "completed");

  // Total settled / paid revenue (from direct business-to-customer invoices)
  const totalPaidRevenue = combinedInvoices.reduce((sum, inv) => {
    if (inv.status === "paid") return sum + (inv.total || 0);
    return sum;
  }, 0);

  // Total pending / outstanding invoice revenue (excludes paid & void)
  const totalPendingInvoiceRevenue = combinedInvoices.reduce((sum, inv) => {
    if (inv.status !== "paid" && inv.status !== "void") {
      return sum + (inv.total || 0);
    }
    return sum;
  }, 0);

  // Total projected revenue
  const totalProjectedRevenue = bookings.reduce((sum, b) => {
    const inv = invoiceByBookingId.get(b.id) || b.invoice;
    if (inv && inv.status !== "void") {
      return sum + inv.total;
    }
    const hours = 2.5;
    return sum + ((b.priceHour || 0) * hours);
  }, 0);

  // Messaging channels: resolve actual registered customer name per booking and hide deleted empty threads
  const chatChannels = bookings
    .filter((b) => {
      const cutoffMs = deletedChatCutoffs[b.id] || 0;
      if (cutoffMs === 0) return true;
      return messages.some((m) => m.bookingId === b.id && getBizChatMsgMs(m) > cutoffMs);
    })
    .map((b) => {
      const cutoffMs = deletedChatCutoffs[b.id] || 0;
      const channelMsgs = messages.filter((m) => m.bookingId === b.id && (cutoffMs === 0 || getBizChatMsgMs(m) > cutoffMs));
      const latestClientMsgName = [...channelMsgs]
        .reverse()
        .find(
          (m) =>
            m.sender === "client" &&
            m.senderName &&
            m.senderName.trim() &&
            m.senderName.trim().toLowerCase() !== "client" &&
            m.senderName.trim().toLowerCase() !== "customer"
        )?.senderName;
      const rawBookingName = (b.clientName || "").trim();
      const hasCustomBookingName =
        rawBookingName.length > 0 &&
        rawBookingName.toLowerCase() !== "client" &&
        rawBookingName.toLowerCase() !== "customer";
      const resolvedClientName =
        latestClientMsgName ||
        (hasCustomBookingName ? rawBookingName : b.clientEmail || "Registered Customer");

      return {
        bookingId: b.id,
        clientName: resolvedClientName,
        serviceName: b.serviceName,
        scheduledTime: b.scheduledTime,
        address: b.address,
        status: b.status,
        lastMessage: channelMsgs.slice(-1)[0]?.text || "No messages yet"
      };
    });

  const handleUploadBrandingImage = async (kind: "logo" | "profile", file?: File | null) => {
    if (!file) return;
    setBrandingStatusMsg(null);
    if (kind === "logo") setIsUploadingLogo(true);
    else setIsUploadingProfilePic(true);

    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxDimension: 512,
        maxDataUrlLength: 220_000
      });
      const updated: BusinessProvider = {
        ...currentBusiness,
        ...(kind === "logo" ? { logoUrl: dataUrl } : { profileImageUrl: dataUrl })
      };
      setCurrentBusiness(updated);
      saveBusinessChanges(updated);
      setBrandingStatusMsg({
        type: "success",
        text: kind === "logo" ? "Company logo updated and saved." : "Profile picture updated and saved."
      });
      setTimeout(() => setBrandingStatusMsg(null), 4000);
    } catch (err: any) {
      setBrandingStatusMsg({
        type: "error",
        text: err?.message || "Failed to process image upload."
      });
    } finally {
      if (kind === "logo") setIsUploadingLogo(false);
      else setIsUploadingProfilePic(false);
    }
  };

  const handleSyncWhopSubscription = async () => {
    setIsSyncingSubscription(true);
    setSubscriptionStatusMsg(null);
    try {
      const res = await verifyWhopSubscriptionApi();
      if (!res) {
        setSubscriptionStatusMsg({
          type: "error",
          text: "Sign in with Firebase Authentication to synchronize subscription billing with Whop."
        });
        return;
      }
      const nextBiz: BusinessProvider = {
        ...currentBusiness,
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
        ...(res.paidAt ? { paidAt: res.paidAt } : {})
      };
      setCurrentBusiness(nextBiz);
      saveBusinessChanges(nextBiz);
      setSubscriptionStatusMsg({
        type: "success",
        text: res.message || "Subscription status synchronized with Whop."
      });
    } finally {
      setIsSyncingSubscription(false);
    }
  };

  const handleCancelWhopSubscription = async () => {
    setIsCancellingSubscription(true);
    setSubscriptionStatusMsg(null);
    try {
      const res = await cancelWhopSubscriptionApi(currentBusiness);
      if (!res.success) {
        setSubscriptionStatusMsg({
          type: "error",
          text: res.message || "Could not cancel subscription through Whop."
        });
        return;
      }
      const nextBiz: BusinessProvider = {
        ...currentBusiness,
        subscriptionStatus: res.subscriptionStatus || "cancelled",
        paymentStatus: res.paymentStatus || "cancelled",
        cancelAtPeriodEnd: Boolean(res.cancelAtPeriodEnd ?? true),
        ...(res.nextBillingDate ? { nextBillingDate: res.nextBillingDate } : {}),
        ...(res.subscriptionEndDate ? { subscriptionEndDate: res.subscriptionEndDate } : {})
      };
      setCurrentBusiness(nextBiz);
      saveBusinessChanges(nextBiz);
      setShowCancelSubscriptionConfirm(false);
      setSubscriptionStatusMsg({
        type: "success",
        text:
          res.message ||
          `Subscription cancelled. Access remains active until ${
            res.subscriptionEndDate ? new Date(res.subscriptionEndDate).toLocaleDateString() : "the end of your billing cycle"
          }.`
      });
    } finally {
      setIsCancellingSubscription(false);
    }
  };

  const handleSendAccountPasswordReset = async () => {
    if (!currentBusiness.email) return;
    setIsSendingPasswordReset(true);
    setAccountSecurityMsg(null);
    const res = await resetPasswordWithFirebase(currentBusiness.email);
    setIsSendingPasswordReset(false);
    if (res.sent) {
      setAccountSecurityMsg({
        type: "success",
        text: `Password reset email sent to ${currentBusiness.email}.`
      });
    } else {
      setAccountSecurityMsg({
        type: "error",
        text: res.error || "Unable to trigger password reset email."
      });
    }
  };

  const handleUseCurrentGpsInSettings = () => {
    setSettingsLocationError(null);
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      setSettingsLocationError("Location detection requires a secure HTTPS connection.");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setSettingsLocationError("GPS location is not supported on this device/browser.");
      return;
    }
    setIsLocatingSettingsGps(true);
    detectCurrentBrowserLocation()
      .then(async ({ lat, lng }) => {
        setCurrentBusiness(prev => ({
          ...prev,
          lat,
          lng,
          address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`
        }));
        const rev = await reverseGeocodeCoords(lat, lng).catch(() => null);
        if (rev && rev.status === "OK") {
          setCurrentBusiness(prev => ({
            ...prev,
            lat,
            lng,
            address: rev.formattedAddress || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            ...(rev.placeId ? { placeId: rev.placeId } : {}),
            ...(rev.suburb ? { suburb: rev.suburb } : {}),
            ...(rev.city ? { city: rev.city } : {}),
            ...(rev.postalCode ? { postalCode: rev.postalCode } : {})
          }));
        }
      })
      .catch((err: unknown) => {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Unable to read your device GPS location. Please allow location access and ensure GPS is turned on.";
        setSettingsLocationError(msg);
      })
      .finally(() => {
        setIsLocatingSettingsGps(false);
      });
  };

  // Settings save handler
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsLocationError(null);
    
    // Strict schema boundary validation of saved settings
    const owner = (currentBusiness.ownerName || "").trim();
    if (!owner) {
      setSettingsLocationError("Owner contact name cannot be blank.");
      return;
    }
    if (owner.length > 80) {
      setSettingsLocationError("Owner contact name exceeds allowed length (80 characters maximum).");
      return;
    }

    const phone = (currentBusiness.phone || "").trim();
    if (!phone) {
      setSettingsLocationError("Phone number cannot be blank.");
      return;
    }
    if (!validateClientPhone(phone)) {
      setSettingsLocationError("Phone number format is invalid (must be between 7 and 20 digits, symbols allowed: + - ( ) spaces).");
      return;
    }

    let resolvedLat = currentBusiness.lat;
    let resolvedLng = currentBusiness.lng;
    let resolvedAddress = (currentBusiness.address || "").trim();
    let resolvedPlaceId = currentBusiness.placeId;
    let resolvedSuburb = currentBusiness.suburb;
    let resolvedCity = currentBusiness.city;
    let resolvedPostalCode = currentBusiness.postalCode;

    if (resolvedAddress && !isValidCoordinate(resolvedLat, resolvedLng)) {
      const geo = await geocodeAddress(resolvedAddress);
      if (geo.best && isValidCoordinate(geo.best.lat, geo.best.lng)) {
        resolvedLat = geo.best.lat;
        resolvedLng = geo.best.lng;
        resolvedAddress = geo.best.formattedAddress;
        resolvedPlaceId = geo.best.placeId || resolvedPlaceId;
        resolvedSuburb = geo.best.suburb || resolvedSuburb;
        resolvedCity = geo.best.city || resolvedCity;
        resolvedPostalCode = geo.best.postalCode || resolvedPostalCode;
      } else {
        setSettingsLocationError(geo.error || "Unable to verify coordinates for this business address. Please select a suggested address.");
        return;
      }
    }

    // Escape and bind sanitized parameters
    const sanitizedBusiness: BusinessProvider = {
      ...currentBusiness,
      ownerName: sanitizeClientString(owner),
      phone: sanitizeClientString(phone),
      address: sanitizeClientString(resolvedAddress),
      lat: resolvedLat,
      lng: resolvedLng,
      ...(resolvedPlaceId ? { placeId: resolvedPlaceId } : {}),
      ...(resolvedSuburb ? { suburb: sanitizeClientString(resolvedSuburb) } : {}),
      ...(resolvedCity ? { city: sanitizeClientString(resolvedCity) } : {}),
      ...(resolvedPostalCode ? { postalCode: sanitizeClientString(resolvedPostalCode) } : {}),
      priceHour: Math.max(0, Number(currentBusiness.priceHour) || 0),
      responseTime: "Auto ETA"
    };

    setCurrentBusiness(sanitizedBusiness);
    saveBusinessChanges(sanitizedBusiness);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  const handleDeleteAccount = async () => {
    try {
      setDeleteAccountError(null);
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) {
        const list: BusinessProvider[] = JSON.parse(saved);
        const filtered = list.filter(b => b.id !== currentBusiness.id);
        localStorage.setItem("service_map_registered_businesses", JSON.stringify(filtered));
      }
      window.dispatchEvent(new Event("businesses-updated"));
      await deleteProviderFromFirestore(currentBusiness.id).catch(() => {});
      reportSecurityEvent("BusinessDashboard::DeleteAccount", `Business deleted: ${currentBusiness.name} (ID: ${currentBusiness.id})`);
      onLogout();
    } catch (err) {
      console.error("Error deleting business account:", err);
      setDeleteAccountError("Failed to delete account. Please try again.");
    }
  };

  return (
    <div className="min-h-screen relative isolate bg-[#F3F1FA] text-black font-sans flex flex-col">
      {/* Subtle ambient color fields so frosted glass cards & sidebar visibly refract depth */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-32 -left-24 w-[34rem] h-[34rem] rounded-full bg-[#6450FF]/20 blur-[110px]" />
        <div className="absolute top-[18%] -right-28 w-[32rem] h-[32rem] rounded-full bg-[#8C78FF]/22 blur-[120px]" />
        <div className="absolute bottom-[-8rem] left-[28%] w-[36rem] h-[36rem] rounded-full bg-[#A596FF]/24 blur-[120px]" />
      </div>
      
      {/* Dynamic Header */}
      <header className="bg-white/65 backdrop-blur-2xl border-b border-white/70 px-4 sm:px-8 py-3.5 sm:py-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 sticky top-0 z-40 shadow-[0_8px_30px_rgba(26,24,48,0.05)]">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 bg-white border border-black/10 rounded-full flex items-center justify-center shadow-md overflow-hidden shrink-0">
            <img 
              src={currentBusiness.logoUrl || currentBusiness.profileImageUrl || "https://lh3.googleusercontent.com/d/1n1ZeKIMw-hAv5Fp_PhqPFt4begFn3kTH"} 
              alt={currentBusiness.name} 
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black tracking-tight text-black font-heading leading-tight">
                {currentBusiness.name}
              </h1>
            </div>
            <p className="text-xs text-black/45 font-medium mt-0.5 capitalize">
              {currentBusiness.category} <span aria-hidden="true">/</span> Partner Dashboard{" "}
              {(currentBusiness.approvalStatus === "pending" || currentBusiness.approvalStatus === "pending_review") && (
                <span className="text-amber-700 font-semibold">
                  • {currentBusiness.approvalStatus === "pending_review" ? "Pending Review" : "Pending Approval"}
                </span>
              )}
              {currentBusiness.approvalStatus === "rejected" && (
                <span className="text-red-600 font-semibold">• Listing Rejected</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-start md:justify-end">
          {/* Busy/Available Toggle Badge Control */}
          <GlassButton 
            id={`busy-toggle-btn`}
            onClick={() => {
              const updated = {
                ...currentBusiness,
                isBusy: !currentBusiness.isBusy
              };
              setCurrentBusiness(updated);
              saveBusinessChanges(updated);
            }}
            size="sm"
            glassColor={currentBusiness.isBusy ? "rgba(245, 158, 11, 0.15)" : "rgba(45, 122, 66, 0.1)"}
            className={`text-xs font-extrabold cursor-pointer border transition-all ${
              currentBusiness.isBusy 
                ? "text-amber-700 border-amber-500/20" 
                : "text-emerald-700 border-emerald-500/20"
            }`}
          >
            <Clock size={11} />
            {currentBusiness.isBusy ? "Status: Busy" : "Status: Available"}
          </GlassButton>

          {/* Online/Offline Badge Control */}
          <GlassButton 
            id={`status-toggle-btn`}
            onClick={toggleOnlineStatus}
            size="sm"
            glassColor={currentBusiness.isOffline ? "rgba(120, 120, 120, 0.1)" : "rgba(16, 185, 129, 0.1)"}
            className={`text-xs font-extrabold cursor-pointer border transition-all ${
              currentBusiness.isOffline 
                ? "text-gray-500 border-black/5" 
                : "text-emerald-700 border-emerald-500/20"
            }`}
          >
            <Power size={11} />
            {currentBusiness.isOffline ? "Offline" : "Online"}
          </GlassButton>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 gap-6 sm:gap-8 pb-20 md:pb-0">
        
        {/* Navigation Sidebar */}
        <nav 
          id="dashboard-sidebar-nav" 
          className="fixed bottom-4 left-4 right-4 md:sticky md:top-28 md:bottom-auto md:left-auto md:right-auto md:self-start md:w-20 shrink-0 z-50 flex flex-row md:flex-col items-center justify-center md:justify-start gap-5 md:mt-4"
        >
          <div className="pointer-events-auto w-full md:w-20 rounded-2xl md:rounded-[2.5rem] px-4 md:px-0 py-2 md:py-8 flex flex-row md:flex-col items-center justify-center md:justify-start gap-6 liquid-glass-premium h-14 md:h-auto md:min-h-[320px]">
            {/* Business Portal Profile / Monogram Disk */}
            <div 
              className="hidden md:flex w-12 h-12 rounded-full bg-black items-center justify-center cursor-default transition-all shadow-[0_10px_20px_rgba(0,0,0,0.15)] group relative shrink-0 overflow-hidden"
            >
              {(currentBusiness.profileImageUrl || currentBusiness.logoUrl) ? (
                <img
                  src={currentBusiness.profileImageUrl || currentBusiness.logoUrl}
                  alt={currentBusiness.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-white text-lg font-black tracking-tighter font-heading">
                  {currentBusiness.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              {/* Tooltip */}
              <span className="absolute bottom-16 left-1/2 -translate-x-1/2 md:bottom-auto md:left-16 md:top-1/2 md:-translate-y-1/2 scale-0 group-hover:scale-100 transition-all duration-200 bg-black text-white text-[10px] font-bold px-3 py-1.5 rounded-xl shadow-lg border border-white/10 whitespace-nowrap z-50">
                {currentBusiness.name}
              </span>
            </div>

            {/* Divider */}
            <div className="hidden md:block w-8 h-[1px] bg-black/10 my-1 shrink-0" />

            {/* Tab Navigation items */}
            <div className="flex flex-row md:flex-col gap-6 justify-around md:justify-start items-center shrink-0 w-full md:w-auto">
              
              {/* Tab 1: Operations Panel */}
              <button
                id="tab-dashboard-btn"
                onClick={() => setActiveTab("dashboard")}
                className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer ${
                  activeTab === "dashboard" ? "bg-black text-white shadow-md scale-105" : "text-black/40 hover:text-black hover:bg-black/5"
                }`}
              >
                <Layers size={18} />
                <span className="absolute bottom-16 left-1/2 -translate-x-1/2 md:bottom-auto md:left-16 md:top-1/2 md:-translate-y-1/2 scale-0 group-hover:scale-100 transition-all duration-200 bg-black text-white text-[10px] font-bold px-3 py-1.5 rounded-xl shadow-lg border border-white/10 whitespace-nowrap z-50">
                  Jobs
                </span>
                {activeBookings.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 bg-red-600 text-white text-[9px] font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-white shadow-sm tabular-nums">
                    {activeBookings.length}
                  </span>
                )}
              </button>

              {/* Tab 1B: Invoices & Verifications */}
              <button
                id="tab-invoices-btn"
                onClick={() => setActiveTab("invoices")}
                className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer ${
                  activeTab === "invoices" ? "bg-black text-white shadow-md scale-105" : "text-black/40 hover:text-black hover:bg-black/5"
                }`}
              >
                <Receipt size={18} />
                <span className="absolute bottom-16 left-1/2 -translate-x-1/2 md:bottom-auto md:left-16 md:top-1/2 md:-translate-y-1/2 scale-0 group-hover:scale-100 transition-all duration-200 bg-black text-white text-[10px] font-bold px-3 py-1.5 rounded-xl shadow-lg border border-white/10 whitespace-nowrap z-50">
                  Invoices
                </span>
                {invoicesNeedingAttention.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 bg-amber-600 text-white text-[9px] font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-white shadow-sm tabular-nums">
                    {invoicesNeedingAttention.length}
                  </span>
                )}
              </button>

              {/* Tab 2: Messages Inbox */}
              <button
                id="tab-messaging-btn"
                onClick={() => {
                  setActiveTab("messaging");
                  if (chatChannels.length > 0 && !activeChatBookingId) {
                    setActiveChatBookingId(chatChannels[0].bookingId);
                  }
                }}
                className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer ${
                  activeTab === "messaging" ? "bg-black text-white shadow-md scale-105" : "text-black/40 hover:text-black hover:bg-black/5"
                }`}
              >
                <MessageSquare size={18} />
                <span className="absolute bottom-16 left-1/2 -translate-x-1/2 md:bottom-auto md:left-16 md:top-1/2 md:-translate-y-1/2 scale-0 group-hover:scale-100 transition-all duration-200 bg-black text-white text-[10px] font-bold px-3 py-1.5 rounded-xl shadow-lg border border-white/10 whitespace-nowrap z-50">
                  Messages
                </span>
              </button>

              {/* Tab 3: Customer Reviews */}
              <button
                id="tab-reviews-btn"
                onClick={() => setActiveTab("reviews")}
                className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer ${
                  activeTab === "reviews" ? "bg-black text-white shadow-md scale-105" : "text-black/40 hover:text-black hover:bg-black/5"
                }`}
              >
                <Star size={18} />
                <span className="absolute bottom-16 left-1/2 -translate-x-1/2 md:bottom-auto md:left-16 md:top-1/2 md:-translate-y-1/2 scale-0 group-hover:scale-100 transition-all duration-200 bg-black text-white text-[10px] font-bold px-3 py-1.5 rounded-xl shadow-lg border border-white/10 whitespace-nowrap z-50">
                  Reviews ({trustStats.totalCount})
                </span>
              </button>

              {/* Tab 4: Settings */}
              <button
                id="tab-settings-btn"
                onClick={() => setActiveTab("settings")}
                className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer ${
                  activeTab === "settings" ? "bg-black text-white shadow-md scale-105" : "text-black/40 hover:text-black hover:bg-black/5"
                }`}
              >
                <Settings size={18} />
                <span className="absolute bottom-16 left-1/2 -translate-x-1/2 md:bottom-auto md:left-16 md:top-1/2 md:-translate-y-1/2 scale-0 group-hover:scale-100 transition-all duration-200 bg-black text-white text-[10px] font-bold px-3 py-1.5 rounded-xl shadow-lg border border-white/10 whitespace-nowrap z-50">
                  Settings
                </span>
              </button>

            </div>
          </div>
        </nav>

        {/* Core View Content */}
        <main className="flex-1 min-w-0">
          <AnimatePresence mode="wait">
            
            {/* 1. OPERATIONS DASHBOARD VIEW */}
            {activeTab === "dashboard" && (
              <motion.div
                key="tab-dashboard"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                {/* Statistics Bento Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  
                  {/* Stats Counter 1 - Active */}
                  <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden">
                    <span className="text-[11px] font-semibold text-black/50 block">Active Requests</span>
                    <span className="text-3xl font-black text-black block tabular-nums">{activeBookings.length}</span>
                    <p className="text-[11px] text-black/50 font-medium">Awaiting action or in progress</p>
                    <div className="absolute right-4 bottom-4 w-10 h-10 bg-black/5 rounded-full flex items-center justify-center pointer-events-none">
                      <Clock size={16} className="text-black/45" />
                    </div>
                  </div>

                  {/* Stats Counter 2 - Completed */}
                  <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden">
                    <span className="text-[11px] font-semibold text-black/50 block">Completed Jobs</span>
                    <span className="text-3xl font-black text-emerald-700 block tabular-nums">{completedBookings.length}</span>
                    <p className="text-[11px] text-black/50 font-medium">Finished services</p>
                    <div className="absolute right-4 bottom-4 w-10 h-10 bg-emerald-50 rounded-full flex items-center justify-center pointer-events-none">
                      <Check size={16} className="text-emerald-600" />
                    </div>
                  </div>

                  {/* Stats Counter 3 - Settled Revenue */}
                  <div className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden">
                    <span className="text-[11px] font-semibold text-black/50 block">Settled Revenue</span>
                    <span className="text-3xl font-black text-black block tabular-nums">{formatZar(totalPaidRevenue, 0)}</span>
                    <p className="text-[11px] text-emerald-700 font-semibold tabular-nums">
                      {totalPendingInvoiceRevenue > 0 
                        ? `${formatZar(totalPendingInvoiceRevenue, 0)} pending payment` 
                        : "All invoiced jobs settled"}
                    </p>
                    <div className="absolute right-4 bottom-4 w-10 h-10 bg-emerald-50 rounded-full flex items-center justify-center pointer-events-none">
                      <DollarSign size={16} className="text-emerald-600" />
                    </div>
                  </div>

                  {/* Stats Counter 4 - Rating */}
                  <button
                    type="button"
                    onClick={() => setActiveTab("reviews")}
                    className="liquid-glass-premium p-5 rounded-3xl space-y-1.5 relative overflow-hidden text-left cursor-pointer border-none hover:shadow-md transition-shadow"
                  >
                    <span className="text-[11px] font-semibold text-black/50 block">Client Rating</span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-black text-yellow-500 tabular-nums">{trustStats.averageRating.toFixed(1)}</span>
                      <Star size={14} className="fill-yellow-400 text-yellow-400 shrink-0" />
                    </div>
                    <p className="text-[11px] text-black/50 font-medium tabular-nums">
                      {trustStats.totalCount} {trustStats.totalCount === 1 ? "client review" : "client reviews"}
                    </p>
                    <div className="absolute right-4 bottom-4 w-10 h-10 bg-yellow-50 rounded-full flex items-center justify-center pointer-events-none">
                      <Star size={16} className="text-yellow-400 fill-yellow-400" />
                    </div>
                  </button>
                </div>

                {/* Main Operations List */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-xl font-black tracking-tight text-black font-heading leading-tight">
                        Job Queue
                      </h2>
                      <p className="text-xs text-black/45 font-medium">
                        Accept bookings, notify clients when complete, and send itemized invoices.
                      </p>
                    </div>
                    {currentBusiness.isOffline && (
                      <span className="text-xs font-semibold text-amber-700">
                        Currently Offline
                      </span>
                    )}
                  </div>

                  {/* Scheduled Start Enforcement Error Banner */}
                  {bookingStartError && (
                    <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 text-xs font-bold rounded-2xl flex items-center justify-between shadow-sm">
                      <span className="flex items-center gap-2">
                        <AlertCircle size={15} className="text-red-600 shrink-0" />
                        {bookingStartError}
                      </span>
                      <button
                        type="button"
                        onClick={() => setBookingStartError(null)}
                        className="text-red-600/70 hover:text-red-900 p-1 border-none bg-transparent cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}

                  {/* Invoice sent success notification alert */}
                  {invoiceSentSuccessAlert && (
                    <div className="p-3.5 bg-black text-white text-xs font-bold rounded-2xl flex items-center justify-between shadow-lg">
                      <span className="flex items-center gap-2">
                        <CheckCircle2 size={16} className="text-emerald-400" />
                        {invoiceSentSuccessAlert}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInvoiceSentSuccessAlert(null)}
                        className="text-white/60 hover:text-white p-1 border-none bg-transparent cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}

                  {/* Upcoming Accepted Future Jobs Section */}
                  {(() => {
                    const upcomingJobs = bookings.filter((b) => isFutureScheduledBooking(b, nowTick));
                    if (upcomingJobs.length === 0) return null;
                    return (
                      <div className="space-y-3 pb-2">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-black uppercase tracking-wider text-black flex items-center gap-2">
                            <CalendarClock size={15} className="text-blue-700" />
                            Upcoming Jobs ({upcomingJobs.length})
                          </h3>
                          <span className="text-[11px] font-medium text-black/50">
                            Start Job automatically unlocks at the scheduled date and time
                          </span>
                        </div>
                        <div className="space-y-3">
                          {upcomingJobs.map((b) => {
                            const startGate = canStartBookingAt(b, nowTick);
                            const effectiveInv = invoiceByBookingId.get(b.id) || b.invoice;
                            return (
                              <div
                                key={`upcoming-${b.id}`}
                                className="p-4 sm:p-5 liquid-glass-premium rounded-3xl border border-blue-500/20 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                              >
                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-black/55">
                                    <span className="font-bold text-black">{b.serviceName}</span>
                                    <span aria-hidden="true">/</span>
                                    <span
                                      className={`font-semibold ${
                                        b.status === "pending"
                                          ? "text-amber-700"
                                          : b.status === "declined" || b.status === "cancelled"
                                          ? "text-red-700"
                                          : "text-blue-700"
                                      }`}
                                    >
                                      {b.status === "pending"
                                        ? "Pending Acceptance"
                                        : b.status === "en_route"
                                        ? "Upcoming • En Route"
                                        : b.status === "in_progress"
                                        ? "In Progress"
                                        : b.status === "completed"
                                        ? "Completed"
                                        : "Upcoming Accepted Job"}
                                    </span>
                                    {b.clientName && (
                                      <>
                                        <span aria-hidden="true">/</span>
                                        <span className="text-black/75 font-semibold">{b.clientName}</span>
                                      </>
                                    )}
                                  </div>
                                  <h4 className="text-base font-black text-black leading-tight">
                                    {startGate.unlockLabel || formatScheduledDateTimeLabel(startGate.scheduledAtMs || 0, b.scheduledTime)}
                                  </h4>
                                  <p className="text-xs font-semibold text-black/50 flex items-center gap-1.5">
                                    <MapPin size={12} className="text-black/30" /> {b.address}
                                  </p>
                                  {!startGate.allowed && (
                                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                                      <Clock size={12} className="shrink-0" />
                                      <span>{startGate.message}</span>
                                    </div>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  {b.status === "pending" ? (
                                    <>
                                      <GlassButton
                                        id={`accept-upcoming-bk-${b.id}`}
                                        onClick={() => handleUpdateBookingStatus(b.id, "accepted")}
                                        glassColor="rgba(0, 0, 0, 0.05)"
                                        className="px-4 py-2 text-xs font-black uppercase text-black border border-black/20 hover:border-black cursor-pointer flex items-center justify-center gap-1 shadow-sm"
                                      >
                                        <Check size={14} /> Accept Job
                                      </GlassButton>
                                      <GlassButton
                                        id={`decline-upcoming-bk-${b.id}`}
                                        onClick={() => handleDeclineBooking(b.id)}
                                        glassColor="rgba(239, 68, 68, 0.1)"
                                        className="px-4 py-2 text-xs font-extrabold uppercase text-red-600 border border-red-500/20 hover:border-red-600 cursor-pointer flex items-center justify-center gap-1"
                                      >
                                        <X size={14} /> Decline
                                      </GlassButton>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={!startGate.allowed}
                                      onClick={() => handleUpdateBookingStatus(b.id, "in_progress")}
                                      className="px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wide flex items-center gap-1.5 border border-black/15 bg-black/5 text-black disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                      <Layers size={14} /> Start Job
                                    </button>
                                  )}
                                  {(!effectiveInv || effectiveInv.status === "void") && (
                                    <GlassButton
                                      onClick={() => openCreateInvoiceModal(b)}
                                      glassColor="rgba(0, 0, 0, 0.05)"
                                      className="px-4 py-2 text-xs font-black uppercase text-black border border-black/20 hover:border-black cursor-pointer flex items-center gap-1.5"
                                    >
                                      <FileText size={13} /> Create Invoice
                                    </GlassButton>
                                  )}
                                  <GlassButton
                                    onClick={() => {
                                      setActiveTab("messaging");
                                      setActiveChatBookingId(b.id);
                                    }}
                                    glassColor="rgba(0, 0, 0, 0.05)"
                                    className="p-3 text-black/60 hover:text-black border border-black/15 cursor-pointer flex items-center justify-center"
                                    title="Chat with Customer"
                                  >
                                    <MessageSquare size={14} />
                                  </GlassButton>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Operating booking cards */}
                  <div className="space-y-4">
                    {bookings.filter((b) => !isFutureScheduledBooking(b, nowTick)).map((b) => {
                      const effectiveInv = invoiceByBookingId.get(b.id) || b.invoice;
                      const startGate = canStartBookingAt(b, nowTick);
                      return (
                      <div 
                        key={b.id}
                        className="p-4 sm:p-6 liquid-glass-premium liquid-glass-hover rounded-3xl transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-6"
                      >
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-black/55">
                            <span className="font-bold text-black">
                              {b.serviceName}
                            </span>
                            <span aria-hidden="true">/</span>
                            <span className={`font-semibold capitalize ${
                              b.status === "pending" ? "text-amber-700" :
                              b.status === "accepted" ? "text-blue-700" :
                              b.status === "en_route" ? "text-blue-700" :
                              b.status === "in_progress" ? "text-emerald-700" :
                              "text-black/60"
                            }`}>
                              {b.status.replace("_", " ")}
                            </span>
                            {effectiveInv && (
                              <>
                                <span aria-hidden="true">/</span>
                                <span className={`font-semibold tabular-nums flex items-center gap-1 ${
                                  effectiveInv.status === "paid"
                                    ? "text-emerald-700"
                                    : effectiveInv.status === "payment_submitted"
                                    ? "text-blue-700"
                                    : effectiveInv.status === "overdue" || effectiveInv.status === "additional_proof_requested"
                                    ? "text-red-700"
                                    : effectiveInv.status === "arrangement_approved"
                                    ? "text-indigo-700"
                                    : effectiveInv.status === "void"
                                    ? "text-black/40 line-through"
                                    : "text-amber-700"
                                }`}>
                                  <Receipt size={12} />
                                  {effectiveInv.status === "paid"
                                    ? `Paid ${formatZar(effectiveInv.total)}`
                                    : effectiveInv.status === "payment_submitted"
                                    ? `Proof Submitted (${formatZar(effectiveInv.total)})`
                                    : effectiveInv.status === "additional_proof_requested"
                                    ? `Proof Requested (${formatZar(effectiveInv.total)})`
                                    : effectiveInv.status === "arrangement_approved"
                                    ? `Arrangement (${formatZar(effectiveInv.total)})`
                                    : effectiveInv.status === "overdue"
                                    ? `Overdue: ${formatZar(effectiveInv.total)}`
                                    : effectiveInv.status === "void"
                                    ? `Voided (${formatZar(effectiveInv.total)})`
                                    : `Invoice Due: ${formatZar(effectiveInv.total)}`}
                                </span>
                              </>
                            )}
                          </div>

                          <div>
                            <h3 className="text-base font-black text-black leading-tight flex items-center gap-1.5">
                              {b.scheduledTime}
                            </h3>
                            <p className="text-xs font-semibold text-black/50 mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1">
                                <MapPin size={12} className="text-black/30" /> {b.address}
                              </span>
                              {(() => {
                                const distEta = computeBookingDistanceEta(b);
                                return (
                                  <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                                    {distEta.available
                                      ? `• ${distEta.distanceKm.toFixed(1)} km (${distEta.etaLabel})`
                                      : distEta.loading
                                      ? "• Calculating driving distance..."
                                      : "• Driving distance unavailable"}
                                  </span>
                                );
                              })()}
                            </p>
                          </div>

                          <div className="p-3.5 bg-gray-50/50 rounded-2xl border border-black/5 text-xs text-black/70 italic max-w-xl">
                            "{b.notes}"
                          </div>
                        </div>

                        {/* Booking Operations Controller */}
                        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto lg:shrink-0">
                          {b.status === "pending" && (
                            <>
                              <GlassButton
                                id={`accept-bk-${b.id}`}
                                onClick={() => handleUpdateBookingStatus(b.id, "accepted")}
                                glassColor="rgba(0, 0, 0, 0.05)"
                                className="w-full sm:w-auto px-4 py-2 text-xs font-black uppercase text-black border border-black/20 hover:border-black cursor-pointer flex items-center justify-center gap-1 shadow-sm"
                              >
                                <Check size={14} /> Accept Job
                              </GlassButton>
                              <GlassButton
                                id={`decline-bk-${b.id}`}
                                onClick={() => handleDeclineBooking(b.id)}
                                glassColor="rgba(239, 68, 68, 0.1)"
                                className="w-full sm:w-auto px-4 py-2 text-xs font-extrabold uppercase text-red-600 border border-red-500/20 hover:border-red-600 cursor-pointer flex items-center justify-center gap-1"
                              >
                                <X size={14} /> Decline
                              </GlassButton>
                            </>
                          )}

                          {b.status === "accepted" && (
                            <>
                              <GlassButton
                                id={`route-bk-${b.id}`}
                                onClick={() => handleUpdateBookingStatus(b.id, "en_route")}
                                glassColor="rgba(0, 0, 0, 0.05)"
                                className="w-full sm:w-auto px-4 py-2 text-xs font-black uppercase text-black border border-black/20 hover:border-black cursor-pointer flex items-center justify-center gap-1.5"
                              >
                                <Clock size={14} /> Mark En Route
                              </GlassButton>
                              <button
                                id={`progress-bk-${b.id}`}
                                type="button"
                                disabled={!startGate.allowed}
                                onClick={() => handleUpdateBookingStatus(b.id, "in_progress")}
                                className="w-full sm:w-auto px-4 py-2 rounded-2xl text-xs font-black uppercase text-black border border-black/20 hover:border-black bg-black/5 cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <Layers size={14} /> Start Job
                              </button>
                            </>
                          )}

                          {b.status === "en_route" && (
                            <button
                              id={`progress-bk-${b.id}`}
                              type="button"
                              disabled={!startGate.allowed}
                              onClick={() => handleUpdateBookingStatus(b.id, "in_progress")}
                              className="w-full sm:w-auto px-4 py-2 rounded-2xl text-xs font-black uppercase text-black border border-black/20 hover:border-black bg-black/5 cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <Layers size={14} /> Start Job
                            </button>
                          )}

                          {!startGate.allowed && (b.status === "pending" || b.status === "accepted" || b.status === "en_route") && (
                            <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-xl">
                              {startGate.message}
                            </span>
                          )}

                          {b.status === "in_progress" && (
                            <GlassButton
                              id={`complete-bk-${b.id}`}
                              onClick={() => handleNotifyJobDone(b)}
                              glassColor="rgba(0, 0, 0, 0.05)"
                              className="w-full sm:w-auto px-4 py-2 text-xs font-black uppercase text-black border border-black/20 hover:border-black cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                            >
                              <Check size={14} /> Complete & Invoice
                            </GlassButton>
                          )}

                          {/* Allow generating invoice on accepted, en_route, in_progress, or completed bookings without active invoice */}
                          {(b.status === "accepted" || b.status === "en_route" || b.status === "in_progress" || b.status === "completed") &&
                            (!effectiveInv || effectiveInv.status === "void") && (
                              <GlassButton
                                id={`create-invoice-bk-${b.id}`}
                                onClick={() => openCreateInvoiceModal(b)}
                                glassColor="rgba(0, 0, 0, 0.05)"
                                className="w-full sm:w-auto px-4 py-2 text-xs font-black uppercase text-black border border-black/20 hover:border-black cursor-pointer flex items-center justify-center gap-1.5"
                              >
                                <FileText size={13} /> {b.status === "completed" ? "Send Invoice" : "Create Invoice"}
                              </GlassButton>
                            )}

                          {effectiveInv && effectiveInv.status !== "void" && (
                            <GlassButton
                              id={`view-invoice-bk-${b.id}`}
                              onClick={() => void openViewInvoiceModal(effectiveInv)}
                              glassColor={
                                effectiveInv.status === "payment_submitted"
                                  ? "rgba(37, 99, 235, 0.12)"
                                  : "rgba(0, 0, 0, 0.05)"
                              }
                              className={`px-3.5 py-2 text-[10px] font-extrabold uppercase cursor-pointer flex items-center justify-center gap-1.5 border ${
                                effectiveInv.status === "payment_submitted"
                                  ? "text-blue-700 border-blue-500/30 hover:border-blue-600"
                                  : "text-black/80 hover:text-black border-black/15"
                              }`}
                            >
                              <Receipt size={12} />
                              {effectiveInv.status === "paid"
                                ? "Receipt"
                                : effectiveInv.status === "payment_submitted"
                                ? "Verify Payment"
                                : "Manage Invoice"}
                            </GlassButton>
                          )}

                          <GlassButton
                            id={`chat-bk-${b.id}`}
                            onClick={() => {
                              setActiveTab("messaging");
                              setActiveChatBookingId(b.id);
                            }}
                            glassColor="rgba(0, 0, 0, 0.05)"
                            className="w-full sm:w-auto p-3 text-black/60 hover:text-black border border-black/15 cursor-pointer flex items-center justify-center gap-2"
                            title="Chat with Customer"
                          >
                            <MessageSquare size={14} />
                            <span className="sm:hidden text-xs font-bold uppercase">Chat with Customer</span>
                          </GlassButton>
                        </div>
                      </div>
                      );
                    })}

                    {bookings.length === 0 && (
                      <div className="bg-white rounded-3xl p-12 text-center border border-black/5 text-black/40 space-y-2">
                        <Bell size={38} className="mx-auto text-black/15 stroke-[1.5]" />
                        <h4 className="font-bold text-black">No jobs yet</h4>
                        <p className="text-xs text-black/45 max-w-sm mx-auto">
                          You are currently {currentBusiness.isOffline ? "offline" : "online"} in {currentBusiness.suburb || currentBusiness.city || "your service area"}. New customer requests matching your services will appear here.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 1B. INVOICES & PAYMENT VERIFICATION CENTER */}
            {activeTab === "invoices" && (
              <motion.div
                key="tab-invoices"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                {!hasSavedBanking && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <Landmark size={18} className="text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-black text-amber-950 uppercase tracking-wider">
                          Business Banking Details Required
                        </p>
                        <p className="text-xs text-amber-800 font-medium mt-0.5">
                          Add your direct EFT banking details in Settings so customers know where to transfer invoice payments.
                        </p>
                      </div>
                    </div>
                    <GlassButton
                      onClick={() => setActiveTab("settings")}
                      glassColor="rgba(245, 158, 11, 0.15)"
                      className="px-4 py-2 text-xs font-black uppercase text-amber-950 border border-amber-400/50 cursor-pointer shrink-0"
                    >
                      Add Banking Details
                    </GlassButton>
                  </div>
                )}

                {invoiceSentSuccessAlert && (
                  <div className="p-3.5 bg-black text-white text-xs font-bold rounded-2xl flex items-center justify-between shadow-lg">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 size={16} className="text-emerald-400" />
                      {invoiceSentSuccessAlert}
                    </span>
                    <button
                      type="button"
                      onClick={() => setInvoiceSentSuccessAlert(null)}
                      className="text-white/60 hover:text-white p-1 border-none bg-transparent cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

                {/* Summary Bento */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="liquid-glass-premium p-5 rounded-3xl space-y-1">
                    <span className="text-[11px] font-semibold text-black/50 block">Awaiting Verification</span>
                    <span className="text-3xl font-black text-blue-700 tabular-nums block">
                      {combinedInvoices.filter((i) => i.status === "payment_submitted").length}
                    </span>
                    <p className="text-[11px] text-black/45 font-medium">Proof uploaded by customer</p>
                  </div>
                  <div className="liquid-glass-premium p-5 rounded-3xl space-y-1">
                    <span className="text-[11px] font-semibold text-black/50 block">Total Outstanding</span>
                    <span className="text-3xl font-black text-amber-700 tabular-nums block">
                      {formatZar(totalPendingInvoiceRevenue)}
                    </span>
                    <p className="text-[11px] text-black/45 font-medium">Direct EFT payable to you</p>
                  </div>
                  <div className="liquid-glass-premium p-5 rounded-3xl space-y-1">
                    <span className="text-[11px] font-semibold text-black/50 block">Settled / Paid</span>
                    <span className="text-3xl font-black text-emerald-700 tabular-nums block">
                      {formatZar(totalPaidRevenue)}
                    </span>
                    <p className="text-[11px] text-black/45 font-medium">100% direct to business</p>
                  </div>
                </div>

                {/* Filter Bar */}
                <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/5 pb-4">
                    <div>
                      <h2 className="text-xl font-black tracking-tight text-black font-heading leading-tight flex items-center gap-2">
                        <Receipt size={18} /> Invoices & Payment History
                      </h2>
                      <p className="text-xs text-black/45 font-medium mt-0.5">
                        Manage invoices, verify EFT proof of payment, approve arrangements, or download PDFs.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 bg-black/[0.04] p-1 rounded-2xl border border-black/5">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "awaiting_verification", label: "Verify Proof" },
                          { id: "unpaid", label: "Unpaid / Overdue" },
                          { id: "arrangements", label: "Arrangements" },
                          { id: "paid", label: "Paid" },
                          { id: "void", label: "Void" }
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setInvoicesFilter(tab.id)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer border-none ${
                            invoicesFilter === tab.id
                              ? "bg-white text-black shadow-sm"
                              : "bg-transparent text-black/50 hover:text-black"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const filtered = combinedInvoices.filter((inv) => {
                      if (invoicesFilter === "awaiting_verification") return inv.status === "payment_submitted";
                      if (invoicesFilter === "unpaid")
                        return (
                          inv.status === "unpaid" ||
                          inv.status === "overdue" ||
                          inv.status === "additional_proof_requested"
                        );
                      if (invoicesFilter === "arrangements")
                        return (
                          inv.status === "arrangement_approved" ||
                          inv.paymentArrangement?.status === "requested"
                        );
                      if (invoicesFilter === "paid") return inv.status === "paid";
                      if (invoicesFilter === "void") return inv.status === "void";
                      return true;
                    });

                    if (filtered.length === 0) {
                      return (
                        <div className="py-12 text-center text-black/40 space-y-2">
                          <Receipt size={34} className="mx-auto text-black/15" />
                          <p className="text-xs font-bold text-black/60">No invoices match this filter</p>
                          <p className="text-[11px] text-black/40">
                            Generate an invoice from any accepted or completed booking in your Job Queue.
                          </p>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-3">
                        {filtered.map((inv) => {
                          const matchedB = bookings.find((b) => b.id === inv.bookingId);
                          return (
                            <div
                              key={inv.id}
                              className="p-4 rounded-2xl border border-black/10 bg-gray-50/40 hover:bg-white transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-black text-black">#{inv.invoiceNumber}</span>
                                  {inv.paymentReference && (
                                    <span className="text-[10px] font-mono font-bold text-black/50 bg-black/5 px-2 py-0.5 rounded-lg">
                                      Ref: {inv.paymentReference}
                                    </span>
                                  )}
                                  <span
                                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-lg ${
                                      inv.status === "paid"
                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                        : inv.status === "payment_submitted"
                                        ? "bg-blue-50 text-blue-700 border border-blue-200"
                                        : inv.status === "overdue" || inv.status === "additional_proof_requested"
                                        ? "bg-red-50 text-red-700 border border-red-200"
                                        : inv.status === "arrangement_approved"
                                        ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                        : inv.status === "void"
                                        ? "bg-gray-100 text-black/45 border border-black/10"
                                        : "bg-amber-50 text-amber-800 border border-amber-200"
                                    }`}
                                  >
                                    {inv.status === "payment_submitted"
                                      ? "Payment Submitted – Awaiting Verification"
                                      : inv.status === "additional_proof_requested"
                                      ? "Additional Proof Requested"
                                      : inv.status === "arrangement_approved"
                                      ? "Payment Arrangement Approved"
                                      : inv.status === "void"
                                      ? "Void / Cancelled"
                                      : inv.status.toUpperCase()}
                                  </span>
                                  {inv.paymentArrangement?.status === "requested" && inv.status !== "paid" && inv.status !== "void" && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900">
                                      Arrangement Requested
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-bold text-black truncate">
                                  {inv.clientName || "Customer"} • {inv.serviceName || "Service"}
                                </p>
                                <p className="text-[11px] text-black/50 tabular-nums">
                                  Issued {new Date(inv.createdAt).toLocaleDateString()} • Due {inv.dueDate || "Upon Receipt"}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <span className="text-base font-black text-black tabular-nums mr-2">
                                  {formatZar(inv.total)}
                                </span>
                                <GlassButton
                                  onClick={() => void openViewInvoiceModal(inv)}
                                  glassColor={inv.status === "payment_submitted" ? "rgba(37,99,235,0.1)" : "rgba(0,0,0,0.05)"}
                                  className="px-3.5 py-2 text-[11px] font-extrabold uppercase text-black border border-black/15 hover:border-black cursor-pointer flex items-center gap-1.5"
                                >
                                  <Receipt size={12} />
                                  {inv.status === "payment_submitted" ? "Verify Proof" : "View"}
                                </GlassButton>
                                {inv.status !== "paid" && inv.status !== "void" && (
                                  <button
                                    type="button"
                                    onClick={() => openEditInvoiceModal(inv, matchedB)}
                                    className="px-3 py-2 rounded-xl border border-black/10 hover:border-black text-[11px] font-bold text-black/75 hover:text-black bg-white cursor-pointer flex items-center gap-1"
                                  >
                                    <Edit3 size={12} /> Edit
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const full = await fetchInvoiceByIdApi(inv.id, "business");
                                    downloadInvoicePdf(full.invoice || inv, {
                                      businessName: currentBusiness.name,
                                      businessEmail: currentBusiness.email,
                                      businessPhone: currentBusiness.phone,
                                      businessAddress: currentBusiness.address
                                    });
                                  }}
                                  className="px-3 py-2 rounded-xl border border-black/10 hover:border-black text-[11px] font-bold text-black/75 hover:text-black bg-white cursor-pointer flex items-center gap-1"
                                >
                                  <Download size={12} /> PDF
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </motion.div>
            )}

            {/* 2. CHAT MESSAGING CENTER */}
            {activeTab === "messaging" && (
              <motion.div
                key="tab-messaging"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                className="bg-white rounded-3xl border border-black/5 shadow-sm h-[calc(100vh-190px)] min-h-[460px] overflow-hidden flex"
              >
                {/* Conversations Sidebar List */}
                <div className={`w-full md:w-80 border-r border-black/5 flex flex-col h-full bg-stone-50/40 ${activeChatBookingId ? "hidden md:flex" : "flex"}`}>
                  <div className="p-5 border-b border-black/5">
                    <h3 className="font-black text-sm uppercase tracking-widest text-black flex items-center gap-1.5">
                      <MessageSquare size={13} /> Active Chats
                    </h3>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
                    {chatChannels.map((ch) => (
                      <div
                        key={ch.bookingId}
                        onClick={() => setActiveChatBookingId(ch.bookingId)}
                        className={`p-3 rounded-2xl border text-left cursor-pointer transition-all ${
                          activeChatBookingId === ch.bookingId
                            ? "bg-black text-white border-black"
                            : "bg-white hover:bg-gray-50 text-black border-black/5 shadow-sm"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5 mb-0.5">
                          <p className="font-black text-xs truncate tracking-tight">{ch.clientName}</p>
                          <span className={`text-[8px] font-black uppercase tracking-wider px-1.5 rounded ${
                            activeChatBookingId === ch.bookingId ? "bg-white/10 text-white" : "bg-black/5 text-black/50"
                          }`}>
                            {ch.status}
                          </span>
                        </div>
                        <p className={`text-[10px] font-semibold truncate mb-0.5 ${activeChatBookingId === ch.bookingId ? "text-white/75" : "text-black/60"}`}>
                          {ch.serviceName}
                        </p>
                        <p className={`text-[10px] truncate ${activeChatBookingId === ch.bookingId ? "text-white/60 font-medium" : "text-black/40 font-medium"}`}>
                          {ch.lastMessage}
                        </p>
                      </div>
                    ))}

                    {chatChannels.length === 0 && (
                      <div className="text-center py-12 text-black/30 bg-transparent">
                        <p className="text-xs font-bold leading-relaxed">No customers currently on message channels.</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Chat Message Window */}
                <div className={`flex-1 flex flex-col h-full bg-white ${activeChatBookingId ? "flex" : "hidden md:flex"}`}>
                  {activeChatBookingId ? (
                    <>
                      {/* Active Chat Header */}
                      <div className="p-4 sm:p-5 border-b border-black/5 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Back Button for mobile view toggle */}
                          <button
                            type="button"
                            onClick={() => setActiveChatBookingId(null)}
                            className="p-1.5 -ml-1 rounded-xl text-black/60 hover:text-black hover:bg-black/5 active:bg-black/10 transition-all md:hidden border-none bg-transparent cursor-pointer shrink-0 flex items-center justify-center"
                            title="Back to Active Chats list"
                          >
                            <ChevronRight size={20} className="rotate-180" />
                          </button>
                        
                          <div className="min-w-0">
                            <p className="font-black text-xs sm:text-sm text-black truncate">
                              {chatChannels.find(c => c.bookingId === activeChatBookingId)?.clientName}
                            </p>
                            <p className="text-[11px] text-black/45 font-medium mt-0.5 truncate">
                              {chatChannels.find(c => c.bookingId === activeChatBookingId)?.serviceName} • {chatChannels.find(c => c.bookingId === activeChatBookingId)?.scheduledTime}
                            </p>
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-2 shrink-0 ml-2">
                          <div className="text-right text-[10px] text-black/40 font-medium font-mono">
                            #{activeChatBookingId.slice(-6)}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteChatBookingId((prev) =>
                                prev === activeChatBookingId ? null : activeChatBookingId
                              )
                            }
                            title="Delete chat"
                            aria-label="Delete chat"
                            className="p-2 rounded-full hover:bg-red-50 text-black/35 hover:text-red-600 transition-colors cursor-pointer border-none bg-transparent"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      {confirmDeleteChatBookingId === activeChatBookingId && (
                        <div className="px-4 py-3 bg-red-50 border-b border-red-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                          <p className="text-[11px] font-bold text-red-900">
                            Delete this conversation from your inbox? Booking records will remain intact.
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleDeleteBusinessChat(activeChatBookingId)}
                              className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[10px] font-black uppercase tracking-wider cursor-pointer border-none"
                            >
                              Delete Chat
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteChatBookingId(null)}
                              className="px-3 py-1.5 rounded-xl bg-white hover:bg-neutral-100 text-black text-[10px] font-bold uppercase tracking-wider cursor-pointer border border-black/10"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Message History Scroller */}
                      <div className="flex-1 overflow-y-auto p-5 space-y-4">
                        {(() => {
                          const activeChannel = chatChannels.find((c) => c.bookingId === activeChatBookingId);
                          const cutoffMs = deletedChatCutoffs[activeChatBookingId] || 0;
                          return messages
                            .filter((m) => m.bookingId === activeChatBookingId && (cutoffMs === 0 || getBizChatMsgMs(m) > cutoffMs))
                            .map((msg) => {
                            const isMe = msg.sender === "provider";
                            const displaySender = isMe
                              ? (msg.senderName || currentBusiness.name)
                              : (msg.senderName && msg.senderName.toLowerCase() !== "client"
                                  ? msg.senderName
                                  : activeChannel?.clientName || "Customer");
                            return (
                              <div 
                                key={msg.id} 
                                className={`flex ${isMe ? "justify-end" : "justify-start"} animate-fadeIn`}
                              >
                                <div className={`max-w-[85%] sm:max-w-[70%] p-3.5 rounded-3xl text-sm ${
                                  isMe 
                                    ? "bg-black text-white rounded-tr-none" 
                                    : "bg-gray-100 text-black rounded-tl-none border border-black/5"
                                }`}>
                                  <span className={`text-[10px] font-bold block mb-1 ${isMe ? "text-white/70" : "text-black/55"}`}>
                                    {displaySender}
                                  </span>
                                  <p className="font-semibold leading-relaxed text-xs sm:text-sm">{msg.text}</p>
                                  <span className={`text-[8px] font-mono mt-1.5 block text-right font-medium leading-none ${isMe ? "text-white/40" : "text-black/35"}`}>
                                    {msg.timestamp}
                                  </span>
                                </div>
                              </div>
                            );
                          });
                        })()}

                        {messages.filter((m) => m.bookingId === activeChatBookingId && ((deletedChatCutoffs[activeChatBookingId] || 0) === 0 || getBizChatMsgMs(m) > (deletedChatCutoffs[activeChatBookingId] || 0))).length === 0 && (
                          <div className="h-full flex flex-col items-center justify-center text-center text-black/30 space-y-1 py-12">
                            <MessageSquare className="text-black/15" size={32} />
                            <p className="text-xs font-bold text-black/50">Start a conversation</p>
                            <p className="text-xs max-w-xs leading-relaxed text-black/40 mx-auto">Send a message below to coordinate arrival time and job details with your customer.</p>
                          </div>
                        )}
                      </div>

                      {/* Inline Payment Arrangement Action Bar inside Chat */}
                      {(() => {
                        const chatInv = combinedInvoices.find(
                          (i) => i.bookingId === activeChatBookingId && i.status !== "paid" && i.status !== "void"
                        );
                        if (!chatInv) return null;
                        const hasReq = chatInv.paymentArrangement?.status === "requested";
                        return (
                          <div className="px-4 py-2.5 border-t border-black/5 bg-neutral-50 shrink-0 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <Receipt size={13} className="text-black/60 shrink-0" />
                                <span className="font-bold text-black truncate">
                                  Invoice #{chatInv.invoiceNumber} ({formatZar(chatInv.total)})
                                </span>
                                {hasReq && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900">
                                    Arrangement Requested: {chatInv.paymentArrangement?.requestedDate}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void openViewInvoiceModal(chatInv)}
                                  className="text-[11px] font-bold text-black/70 hover:text-black underline cursor-pointer border-none bg-transparent"
                                >
                                  View Invoice
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setArrangementDateInput(
                                      chatInv.paymentArrangement?.requestedDate ||
                                        chatInv.dueDate ||
                                        new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
                                    );
                                    setArrangementAmountInput(
                                      String(chatInv.paymentArrangement?.requestedAmount ?? chatInv.total)
                                    );
                                    setShowChatArrangementBox((prev) => !prev);
                                  }}
                                  className="px-2.5 py-1 rounded-xl bg-black text-white text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none"
                                >
                                  {hasReq ? "Respond to Arrangement" : "Set Arrangement"}
                                </button>
                              </div>
                            </div>

                            {showChatArrangementBox && (
                              <div className="p-3 bg-white rounded-2xl border border-black/10 space-y-2.5 text-xs">
                                {chatInv.paymentArrangement?.requestedNotes && (
                                  <p className="text-[11px] text-black/70 italic">
                                    Customer note: "{chatInv.paymentArrangement.requestedNotes}"
                                  </p>
                                )}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input
                                    type="date"
                                    value={arrangementDateInput}
                                    onChange={(e) => setArrangementDateInput(e.target.value)}
                                    className="text-xs px-3 py-2 bg-gray-50 border border-black/10 rounded-xl font-semibold text-black"
                                  />
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={arrangementAmountInput}
                                    onChange={(e) => setArrangementAmountInput(e.target.value)}
                                    placeholder="Agreed amount"
                                    className="text-xs px-3 py-2 bg-gray-50 border border-black/10 rounded-xl font-semibold text-black"
                                  />
                                </div>
                                <input
                                  type="text"
                                  value={arrangementTermsInput}
                                  onChange={(e) => setArrangementTermsInput(e.target.value)}
                                  placeholder="Optional terms or message to customer..."
                                  className="w-full text-xs px-3 py-2 bg-gray-50 border border-black/10 rounded-xl font-medium text-black"
                                />
                                <label className="flex items-center gap-2 text-[11px] font-semibold text-black/75 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={arrangementAllowBookings}
                                    onChange={(e) => setArrangementAllowBookings(e.target.checked)}
                                  />
                                  Allow customer to continue making new bookings under this arrangement
                                </label>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={isProcessingArrangement}
                                    onClick={() => void handleArrangementDecision(chatInv, "approve")}
                                    className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] uppercase tracking-wider cursor-pointer border-none disabled:opacity-50"
                                  >
                                    Approve Arrangement
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isProcessingArrangement}
                                    onClick={() => void handleArrangementDecision(chatInv, "decline")}
                                    className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold text-[11px] uppercase tracking-wider cursor-pointer disabled:opacity-50"
                                  >
                                    Decline
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Chat Input form */}
                      {bizChatError && (
                        <div className="px-4 pt-2 text-xs font-semibold text-red-700 bg-red-50 border-t border-red-200 flex items-center gap-1.5">
                          <AlertCircle size={13} /> {bizChatError}
                        </div>
                      )}
                      <form onSubmit={handleSendMessage} className="p-4 border-t border-black/5 flex items-center gap-3 bg-stone-50/40 shrink-0">
                        <input
                          type="text"
                          placeholder="Type message..."
                          value={inputText}
                          onChange={(e) => {
                            setInputText(e.target.value);
                            if (bizChatError) setBizChatError(null);
                          }}
                          className="flex-1 text-sm bg-white border border-black/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-black font-medium text-black"
                        />
                        <button
                          type="submit"
                          aria-label="Send message"
                          className="p-3.5 rounded-2xl bg-black text-white hover:bg-neutral-800 transition-colors flex items-center justify-center cursor-pointer shadow-sm border-none"
                        >
                          <Send size={15} />
                        </button>
                      </form>
                    </>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center text-black/30 p-8">
                      <MessageSquare size={48} className="text-black/10 mb-2 stroke-[1.2]" />
                      <p className="text-xs font-bold text-black">Select a conversation</p>
                      <p className="text-xs text-black/45 max-w-sm leading-relaxed mt-1">
                        Choose a customer from the sidebar to view messages or send updates.
                      </p>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* 2B. CUSTOMER REVIEWS & TRUST VIEW */}
            {activeTab === "reviews" && (
              <motion.div
                key="tab-reviews"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 sm:p-8"
              >
                <div className="border-b border-black/5 pb-5 mb-6">
                  <h2 className="text-xl font-black tracking-tight text-black font-heading leading-tight flex items-center gap-2">
                    <Star className="text-yellow-400 fill-yellow-400" size={18} /> Customer Reviews & Trust
                  </h2>
                  <p className="text-xs text-black/45 font-medium mt-1">
                    Monitor verified customer ratings and written feedback across completed jobs.
                  </p>
                </div>

                <ProviderReviewsPanel
                  provider={currentBusiness}
                  reviews={reviews}
                  allowWriting={false}
                />
              </motion.div>
            )}

            {/* 3. SETTINGS & PROFILE VIEW (6 Organized Sections) */}
            {activeTab === "settings" && (
              <motion.div
                key="tab-settings"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                {/* SECTION 1: PROVIDER PROFILE (Branding, Business Details, Contact & Service Areas) */}
                <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 sm:p-8 space-y-6">
                  <div className="border-b border-black/5 pb-4 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-black/5 flex items-center justify-center shrink-0">
                      <Building2 className="text-black" size={18} />
                    </div>
                    <div>
                      <h2 className="text-lg font-black tracking-tight text-black font-heading leading-tight">
                        Provider Profile
                      </h2>
                      <p className="text-xs text-black/45 font-medium mt-0.5">
                        Manage your company logo, profile photo, business details, contact information, and service areas.
                      </p>
                    </div>
                  </div>

                  {/* Logo & Profile Photo Upload Row */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-neutral-50/80 border border-black/8">
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl bg-white border border-black/10 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
                        <img
                          src={currentBusiness.logoUrl || "https://lh3.googleusercontent.com/d/1n1ZeKIMw-hAv5Fp_PhqPFt4begFn3kTH"}
                          alt="Company Logo"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <div className="text-xs font-black text-black">Company Logo</div>
                        <p className="text-[11px] text-black/50 font-medium">Shown on your header, invoices, and listings</p>
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black text-white text-[11px] font-bold cursor-pointer hover:bg-neutral-800 transition-colors">
                          <Upload size={12} />
                          <span>{isUploadingLogo ? "Uploading..." : "Upload Logo"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={isUploadingLogo}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              void handleUploadBrandingImage("logo", f);
                              e.currentTarget.value = "";
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-full bg-black text-white border border-black/10 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
                        {currentBusiness.profileImageUrl ? (
                          <img
                            src={currentBusiness.profileImageUrl}
                            alt="Profile"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-xl font-black font-heading">
                            {currentBusiness.name.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <div className="text-xs font-black text-black">Profile Picture</div>
                        <p className="text-[11px] text-black/50 font-medium">Displayed in sidebar and customer chats</p>
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-black/15 text-black text-[11px] font-bold cursor-pointer hover:border-black transition-colors">
                          <Camera size={12} />
                          <span>{isUploadingProfilePic ? "Uploading..." : "Upload Photo"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={isUploadingProfilePic}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              void handleUploadBrandingImage("profile", f);
                              e.currentTarget.value = "";
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {brandingStatusMsg && (
                    <div
                      className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                        brandingStatusMsg.type === "success"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-red-50 text-red-800 border-red-200"
                      }`}
                    >
                      {brandingStatusMsg.type === "success" ? <Check size={14} /> : <AlertCircle size={14} />}
                      <span>{brandingStatusMsg.text}</span>
                    </div>
                  )}

                  <form onSubmit={handleSaveSettings} className="space-y-6">
                    <AnimatePresence>
                      {saveSuccess && (
                        <motion.div
                          initial={{ opacity: 0, y: -5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -5 }}
                          className="p-3.5 bg-emerald-50 text-emerald-800 rounded-2xl border border-emerald-200 flex items-center gap-2 text-xs font-bold font-heading"
                        >
                          <Check size={14} className="stroke-[3]" /> Profile settings saved successfully.
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div>
                        <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">Business Name (read-only)</label>
                        <input
                          disabled
                          type="text"
                          value={currentBusiness.name}
                          className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/5 rounded-2xl font-black text-black/50"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">Contact Person / Owner</label>
                        <input
                          type="text"
                          required
                          value={currentBusiness.ownerName || ""}
                          onChange={(e) => setCurrentBusiness(prev => ({ ...prev, ownerName: e.target.value }))}
                          className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">Contact Phone Number</label>
                        <input
                          type="text"
                          required
                          value={currentBusiness.phone}
                          onChange={(e) => setCurrentBusiness(prev => ({ ...prev, phone: e.target.value }))}
                          className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">Primary Category</label>
                        <input
                          disabled
                          type="text"
                          value={currentBusiness.category.toUpperCase()}
                          className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/5 rounded-2xl font-bold text-black/50"
                        />
                      </div>

                      {/* Business Pinpoint Address */}
                      <div className="relative">
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest">Pinned Business Address</label>
                          {isValidCoordinate(currentBusiness.lat, currentBusiness.lng) && (
                            <span className="text-[10px] font-semibold text-emerald-700 tabular-nums">
                              {currentBusiness.lat.toFixed(4)}, {currentBusiness.lng.toFixed(4)}
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <input
                            type="text"
                            value={currentBusiness.address || ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSettingsLocationError(null);
                              setCurrentBusiness(prev => ({
                                ...prev,
                                address: val,
                                lat: 0,
                                lng: 0,
                                placeId: undefined
                              }));
                              if (settingsGeocodeTimeoutRef.current) {
                                clearTimeout(settingsGeocodeTimeoutRef.current);
                              }
                              if (val.trim().length >= 2) {
                                settingsGeocodeTimeoutRef.current = setTimeout(async () => {
                                  const res = await autocompletePlaces(val.trim(), {
                                    bias: isValidCoordinate(currentBusiness.lat, currentBusiness.lng)
                                      ? { lat: currentBusiness.lat, lng: currentBusiness.lng }
                                      : undefined,
                                    sessionToken: settingsSessionTokenRef.current
                                  });
                                  if (res.suggestions.length > 0) {
                                    setSettingsAddressSuggestions(res.suggestions);
                                    setShowSettingsAddressSuggestions(true);
                                  } else {
                                    if (res.error) setSettingsLocationError(res.error);
                                    setSettingsAddressSuggestions([]);
                                    setShowSettingsAddressSuggestions(false);
                                  }
                                }, 280);
                              } else {
                                setSettingsAddressSuggestions([]);
                                setShowSettingsAddressSuggestions(false);
                              }
                            }}
                            onBlur={() => setTimeout(() => setShowSettingsAddressSuggestions(false), 200)}
                            placeholder="Street address for distance & ETA calculations"
                            className="w-full text-sm pl-4 pr-24 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black"
                          />
                          <button
                            type="button"
                            onClick={handleUseCurrentGpsInSettings}
                            disabled={isLocatingSettingsGps}
                            className="absolute right-2 top-2 bottom-2 px-3 rounded-xl bg-black/5 hover:bg-black hover:text-white text-black text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer border-none disabled:opacity-50"
                          >
                            <Navigation size={11} />
                            <span>{isLocatingSettingsGps ? "Pinning..." : "Use GPS"}</span>
                          </button>
                        </div>
                        {settingsLocationError && (
                          <div className="mt-2 px-3 py-2 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-900 flex items-center gap-1.5">
                            <AlertCircle size={13} className="text-red-600 shrink-0" />
                            <span>{settingsLocationError}</span>
                          </div>
                        )}
                        {showSettingsAddressSuggestions && settingsAddressSuggestions.length > 0 && (
                          <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-black/10 rounded-2xl shadow-xl overflow-y-auto max-h-44 p-1.5 flex flex-col gap-1">
                            {settingsAddressSuggestions.map((s) => (
                              <button
                                key={s.placeId}
                                type="button"
                                onMouseDown={async () => {
                                  setShowSettingsAddressSuggestions(false);
                                  setSettingsLocationError(null);
                                  setCurrentBusiness(prev => ({ ...prev, address: s.fullText }));
                                  const details = await getPlaceDetails(s.placeId, settingsSessionTokenRef.current, s);
                                  settingsSessionTokenRef.current = createPlacesSessionToken();
                                  if (details.place && isValidCoordinate(details.place.lat, details.place.lng)) {
                                    setCurrentBusiness(prev => ({
                                      ...prev,
                                      address: details.place!.formattedAddress,
                                      lat: details.place!.lat,
                                      lng: details.place!.lng,
                                      placeId: details.place!.placeId,
                                      suburb: details.place!.suburb,
                                      city: details.place!.city,
                                      postalCode: details.place!.postalCode
                                    }));
                                  } else if (details.error) {
                                    setSettingsLocationError(details.error);
                                  }
                                }}
                                className="w-full text-left p-2 rounded-xl flex items-start gap-2 text-xs hover:bg-black hover:text-white transition-colors border-none bg-transparent cursor-pointer"
                              >
                                <MapPin size={13} className="shrink-0 mt-0.5" />
                                <div className="min-w-0">
                                  <div className="truncate font-semibold">{s.mainText}</div>
                                  {s.secondaryText && (
                                    <div className="truncate text-[10px] opacity-70">{s.secondaryText}</div>
                                  )}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Service Areas */}
                      <div>
                        <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">
                          Service Areas (comma-separated suburbs)
                        </label>
                        <input
                          type="text"
                          value={(currentBusiness.serviceAreaTags || []).join(", ")}
                          onChange={(e) => {
                            const tags = e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean);
                            setCurrentBusiness((prev) => ({
                              ...prev,
                              serviceAreaTags: tags,
                              ...(tags[0] ? { suburb: tags[0] } : {})
                            }));
                          }}
                          placeholder="e.g. Scottsville, Hayfields, Pelham"
                          className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <GlassButton
                        id="dashboard-save-settings-btn"
                        type="submit"
                        glassColor="rgba(0, 0, 0, 0.05)"
                        className="rounded-2xl border border-black/20 hover:border-black justify-center text-black px-6 h-11 text-xs font-bold uppercase tracking-widest transition-all cursor-pointer shadow-[0_10px_30px_rgba(0,0,0,0.05)]"
                      >
                        Save Profile Details
                      </GlassButton>
                    </div>
                  </form>
                </section>

                {/* SECTION 2: BANKING DETAILS */}
                <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 sm:p-8 space-y-6">
                  <div className="border-b border-black/5 pb-4 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-black/5 flex items-center justify-center shrink-0">
                      <Landmark className="text-black" size={18} />
                    </div>
                    <div>
                      <h3 className="text-lg font-black tracking-tight text-black font-heading leading-tight">
                        Banking Details
                      </h3>
                      <p className="text-xs text-black/45 font-medium mt-0.5">
                        Direct EFT payout details printed on invoices sent to customers.
                      </p>
                    </div>
                  </div>

                  {bankingStatusMessage && (
                    <div
                      className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                        bankingStatusMessage.type === "success"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-red-50 text-red-800 border-red-200"
                      }`}
                    >
                      {bankingStatusMessage.type === "success" ? <Check size={14} /> : <AlertCircle size={14} />}
                      <span>{bankingStatusMessage.text}</span>
                    </div>
                  )}

                  <form onSubmit={handleSaveBankingDetails} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">
                          Account Holder Name
                        </label>
                        <input
                          type="text"
                          required
                          value={bankingForm.accountHolderName}
                          onChange={(e) => setBankingForm((prev) => ({ ...prev, accountHolderName: e.target.value }))}
                          placeholder="e.g. QuickFlow Plumbing (Pty) Ltd"
                          className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">
                          Bank Name
                        </label>
                        <input
                          type="text"
                          required
                          value={bankingForm.bankName}
                          onChange={(e) => setBankingForm((prev) => ({ ...prev, bankName: e.target.value }))}
                          placeholder="e.g. FNB, Capitec, Standard Bank, Nedbank, Absa"
                          className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">
                          Account Number
                        </label>
                        <input
                          type="text"
                          required
                          value={bankingForm.accountNumber}
                          onChange={(e) => setBankingForm((prev) => ({ ...prev, accountNumber: e.target.value }))}
                          placeholder="e.g. 62012345678"
                          className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black tabular-nums"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">
                            Account Type
                          </label>
                          <select
                            value={bankingForm.accountType}
                            onChange={(e) => setBankingForm((prev) => ({ ...prev, accountType: e.target.value }))}
                            className="w-full text-sm px-3 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black"
                          >
                            <option value="Cheque / Current">Cheque / Current</option>
                            <option value="Savings">Savings</option>
                            <option value="Business Transmission">Business Transmission</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">
                            Branch Code
                          </label>
                          <input
                            type="text"
                            required
                            value={bankingForm.branchCode}
                            onChange={(e) => setBankingForm((prev) => ({ ...prev, branchCode: e.target.value }))}
                            placeholder="e.g. 250655"
                            className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black tabular-nums"
                          />
                        </div>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-bold text-black/45 uppercase tracking-widest mb-1.5">
                          Optional Payment Instructions
                        </label>
                        <input
                          type="text"
                          value={bankingForm.paymentInstructions || ""}
                          onChange={(e) => setBankingForm((prev) => ({ ...prev, paymentInstructions: e.target.value }))}
                          placeholder="e.g. Please use your Invoice Payment Reference when sending EFT."
                          className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <GlassButton
                        id="dashboard-save-banking-btn"
                        type="submit"
                        disabled={isSavingBanking}
                        glassColor="rgba(0, 0, 0, 0.05)"
                        className="rounded-2xl border border-black/20 hover:border-black justify-center text-black px-6 h-11 text-xs font-bold uppercase tracking-widest transition-all cursor-pointer"
                      >
                        {isSavingBanking ? "Saving Banking..." : "Save Banking Details"}
                      </GlassButton>
                    </div>
                  </form>

                  {/* Customer Booking Restriction Policy */}
                  <div className="border-t border-black/5 pt-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-black tracking-tight text-black font-heading">
                          Customer Booking Restrictions (Overdue Invoices)
                        </h4>
                        <p className="text-xs text-black/45 font-medium mt-0.5">
                          Control whether customers with overdue unpaid invoices for your business can make new bookings.
                        </p>
                      </div>
                      {policyStatusMessage && (
                        <span className="text-xs font-bold text-emerald-700">{policyStatusMessage}</span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {(
                        [
                          {
                            id: "payment_required",
                            title: "Payment Required",
                            desc: "Customers with overdue unpaid invoices cannot book your business until payment is received and verified."
                          },
                          {
                            id: "arrangement_allowed",
                            title: "Payment Arrangement Allowed",
                            desc: "Customers with overdue invoices are blocked unless you approve a payment arrangement permitting continued bookings."
                          },
                          {
                            id: "no_restrictions",
                            title: "No Restrictions",
                            desc: "Allow existing customers to book your business even if they have an overdue unpaid invoice."
                          }
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isSavingPolicy}
                          onClick={() => void handlePolicyChange(opt.id)}
                          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                            restrictionPolicy === opt.id
                              ? "bg-black text-white border-black shadow-md"
                              : "bg-gray-50 hover:bg-gray-100 text-black border-black/10"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-xs font-black uppercase tracking-wider">{opt.title}</span>
                            {restrictionPolicy === opt.id && <CheckCircle2 size={14} />}
                          </div>
                          <p className={`text-[11px] leading-relaxed ${restrictionPolicy === opt.id ? "text-white/75" : "text-black/55"}`}>
                            {opt.desc}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* SECTION 3: SUBSCRIPTION CANCELLATION REQUEST */}
                <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 sm:p-8 space-y-5">
                  <div className="border-b border-black/5 pb-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-black/5 flex items-center justify-center shrink-0">
                        <CreditCard className="text-black" size={18} />
                      </div>
                      <div>
                        <h3 className="text-lg font-black tracking-tight text-black font-heading leading-tight">
                          Subscription Cancellation Request
                        </h3>
                        <p className="text-xs text-black/45 font-medium mt-0.5">
                          Request to cancel your UrbanDash subscription and tell us why you are leaving.
                        </p>
                      </div>
                    </div>
                  </div>

                  {subscriptionStatusMsg && (
                    <div
                      className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                        subscriptionStatusMsg.type === "success"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-red-50 text-red-800 border-red-200"
                      }`}
                    >
                      {subscriptionStatusMsg.type === "success" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                      <span>{subscriptionStatusMsg.text}</span>
                    </div>
                  )}

                  {(() => {
                    const hasPendingRequest =
                      currentBusiness.cancellationRequested &&
                      currentBusiness.cancellationRequestStatus === "pending";

                    if (hasPendingRequest) {
                      const requestedDate =
                        currentBusiness.cancellationRequestedAt &&
                        !Number.isNaN(Date.parse(currentBusiness.cancellationRequestedAt))
                          ? new Date(currentBusiness.cancellationRequestedAt).toLocaleString("en-ZA", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit"
                            })
                          : "Recently";

                      return (
                        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-900">
                              <Clock size={14} /> Cancellation Request Pending Review
                            </span>
                            <span className="text-[11px] font-semibold text-amber-800/80">
                              Submitted {requestedDate}
                            </span>
                          </div>
                          <p className="text-xs text-amber-900/90 font-medium leading-relaxed">
                            We have received your request to cancel your subscription. Our team will review it and confirm once processed.
                          </p>
                          {currentBusiness.cancellationReason && (
                            <div className="p-3 rounded-xl bg-white/75 border border-amber-200/70 text-xs text-black/80">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-black/45 block mb-1">
                                Reason Provided
                              </span>
                              <p className="font-medium whitespace-pre-wrap">{currentBusiness.cancellationReason}</p>
                            </div>
                          )}
                        </div>
                      );
                    }

                    return (
                      <form
                        className="space-y-4"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          setSubscriptionStatusMsg(null);
                          const trimmed = cancellationReason.trim();
                          if (trimmed.length < 5) {
                            setSubscriptionStatusMsg({
                              type: "error",
                              text: "Please tell us why you want to cancel your subscription (at least 5 characters)."
                            });
                            return;
                          }
                          setIsCancellingSubscription(true);
                          const res = await submitCancellationRequestInFirestore(currentBusiness, trimmed);
                          setIsCancellingSubscription(false);
                          if (!res.ok) {
                            setSubscriptionStatusMsg({
                              type: "error",
                              text: res.error || "Could not submit your cancellation request. Please try again."
                            });
                            return;
                          }
                          const updatedBiz: BusinessProvider = {
                            ...currentBusiness,
                            cancellationRequested: true,
                            cancellationReason: res.reason || trimmed,
                            cancellationRequestedAt: res.requestedAt || new Date().toISOString(),
                            cancellationRequestedByEmail:
                              res.requestedByEmail || currentBusiness.email?.trim().toLowerCase(),
                            cancellationRequestStatus: "pending",
                            updatedAt: res.requestedAt || new Date().toISOString()
                          };
                          setCurrentBusiness(updatedBiz);
                          try {
                            const saved = localStorage.getItem("service_map_registered_businesses");
                            const list: BusinessProvider[] = saved ? JSON.parse(saved) : [];
                            const idx = list.findIndex((b) => b.id === updatedBiz.id);
                            if (idx >= 0) {
                              list[idx] = { ...list[idx], ...updatedBiz };
                            } else {
                              list.push(updatedBiz);
                            }
                            localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
                            window.dispatchEvent(new Event("businesses-updated"));
                          } catch {
                            // Ignore local storage errors
                          }
                          setCancellationReason("");
                          setSubscriptionStatusMsg({
                            type: "success",
                            text: "Your cancellation request has been submitted successfully. We will review your request and follow up shortly."
                          });
                        }}
                      >
                        <div className="space-y-2">
                          <label
                            htmlFor="cancellation-reason"
                            className="text-xs font-bold text-black/80 block"
                          >
                            Reason for cancelling your subscription <span className="text-red-600">*</span>
                          </label>
                          <textarea
                            id="cancellation-reason"
                            rows={4}
                            required
                            maxLength={1000}
                            value={cancellationReason}
                            onChange={(e) => setCancellationReason(e.target.value)}
                            placeholder="Please let us know why you would like to cancel your subscription..."
                            className="w-full text-sm px-4 py-3 bg-gray-50 border border-black/10 rounded-2xl focus:bg-white focus:outline-none focus:border-black transition-colors font-medium text-black resize-y"
                          />
                          <div className="flex items-center justify-between text-[11px] text-black/45 font-medium">
                            <span>Your subscription stays active until your request is reviewed.</span>
                            <span className="tabular-nums">{cancellationReason.length}/1000</span>
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={isCancellingSubscription}
                            className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer border-none transition-colors disabled:opacity-60"
                          >
                            {isCancellingSubscription ? "Submitting Request..." : "Submit Cancellation Request"}
                          </button>
                        </div>
                      </form>
                    );
                  })()}
                </section>

                {/* SECTION 4: NOTIFICATIONS */}
                <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 sm:p-8 space-y-5">
                  <div className="border-b border-black/5 pb-4 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-black/5 flex items-center justify-center shrink-0">
                      <Bell className="text-black" size={18} />
                    </div>
                    <div>
                      <h3 className="text-lg font-black tracking-tight text-black font-heading leading-tight">
                        Notifications
                      </h3>
                      <p className="text-xs text-black/45 font-medium mt-0.5">
                        Choose which operational alerts appear for your business.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(
                      [
                        {
                          key: "bookingAlerts",
                          title: "New Booking Requests",
                          desc: "Alert immediately when a customer submits a new job."
                        },
                        {
                          key: "messageAlerts",
                          title: "Customer Messages",
                          desc: "Show alerts for incoming messages from active jobs."
                        },
                        {
                          key: "invoiceAlerts",
                          title: "Invoices & EFT Proofs",
                          desc: "Notify when a customer uploads EFT proof of payment."
                        },
                        {
                          key: "jobReminders",
                          title: "Scheduled Job Reminders",
                          desc: "Highlight when an upcoming future job reaches its start time."
                        }
                      ] as const
                    ).map((pref) => {
                      const currentPrefs = currentBusiness.notificationPrefs || {
                        bookingAlerts: true,
                        messageAlerts: true,
                        invoiceAlerts: true,
                        jobReminders: true
                      };
                      const enabled = currentPrefs[pref.key] !== false;
                      return (
                        <button
                          key={pref.key}
                          type="button"
                          onClick={() => {
                            const updated: BusinessProvider = {
                              ...currentBusiness,
                              notificationPrefs: {
                                bookingAlerts: currentPrefs.bookingAlerts !== false,
                                messageAlerts: currentPrefs.messageAlerts !== false,
                                invoiceAlerts: currentPrefs.invoiceAlerts !== false,
                                jobReminders: currentPrefs.jobReminders !== false,
                                [pref.key]: !enabled
                              }
                            };
                            setCurrentBusiness(updated);
                            saveBusinessChanges(updated);
                          }}
                          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                            enabled ? "bg-neutral-50 border-black/15" : "bg-white border-black/8 opacity-75"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black text-black">{pref.title}</div>
                            <div className="text-[11px] text-black/50 mt-0.5">{pref.desc}</div>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0 ${
                              enabled ? "bg-emerald-600 text-white" : "bg-black/10 text-black/60"
                            }`}
                          >
                            {enabled ? "On" : "Off"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* SECTION 5: ACCOUNT & SECURITY */}
                <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 sm:p-8 space-y-5">
                  <div className="border-b border-black/5 pb-4 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-black/5 flex items-center justify-center shrink-0">
                      <ShieldCheck className="text-black" size={18} />
                    </div>
                    <div>
                      <h3 className="text-lg font-black tracking-tight text-black font-heading leading-tight">
                        Account & Security
                      </h3>
                      <p className="text-xs text-black/45 font-medium mt-0.5">
                        Manage your login credentials, session security, and account status.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-neutral-50 border border-black/8 space-y-1">
                      <span className="text-[10px] font-bold text-black/45 uppercase tracking-widest block">Registered Email</span>
                      <span className="text-sm font-bold text-black block truncate">{currentBusiness.email}</span>
                    </div>
                    <div className="p-4 rounded-2xl bg-neutral-50 border border-black/8 space-y-1">
                      <span className="text-[10px] font-bold text-black/45 uppercase tracking-widest block">Authentication Status</span>
                      <span className="text-sm font-bold text-emerald-700 block">
                        {currentBusiness.firebaseUid ? "Firebase Account Linked" : "Active Provider Session"}
                      </span>
                    </div>
                  </div>

                  {accountSecurityMsg && (
                    <div
                      className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                        accountSecurityMsg.type === "success"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-red-50 text-red-800 border-red-200"
                      }`}
                    >
                      {accountSecurityMsg.type === "success" ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                      <span>{accountSecurityMsg.text}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      disabled={isSendingPasswordReset}
                      onClick={handleSendAccountPasswordReset}
                      className="px-4 py-2.5 rounded-2xl border border-black/15 hover:border-black bg-white text-xs font-bold text-black flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <KeyRound size={14} />
                      <span>{isSendingPasswordReset ? "Sending Reset Link..." : "Send Password Reset Email"}</span>
                    </button>

                    <GlassButton
                      id="dashboard-logout-btn"
                      type="button"
                      onClick={onLogout}
                      glassColor="rgba(239, 68, 68, 0.08)"
                      className="rounded-2xl border border-red-500/20 hover:border-red-600 justify-center text-red-600 px-6 h-11 text-xs font-bold uppercase tracking-widest transition-all cursor-pointer flex items-center gap-2"
                    >
                      <LogOut size={13} /> Log Out
                    </GlassButton>
                  </div>

                  {/* Danger Zone */}
                  <div className="border-t border-black/5 pt-5">
                    <h4 className="text-xs font-black text-red-600 uppercase tracking-widest mb-1">Danger Zone</h4>
                    <p className="text-[11px] text-black/50 mb-4 font-medium leading-relaxed">
                      Deleting your provider account will permanently remove your business profile, service details, and history.
                    </p>

                    {deleteAccountError && (
                      <div className="mb-3 px-3.5 py-2.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                        {deleteAccountError}
                      </div>
                    )}
                    {!showDeleteConfirm ? (
                      <button
                        type="button"
                        onClick={() => setShowDeleteConfirm(true)}
                        className="px-5 py-2.5 bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700 font-bold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer border border-red-100"
                      >
                        Delete Provider Account
                      </button>
                    ) : (
                      <div className="bg-red-50/50 border border-red-500/10 rounded-2xl p-4 max-w-md space-y-3">
                        <p className="text-xs font-bold text-red-700 leading-normal">Are you absolutely sure you want to delete your account? All operational history will be lost.</p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={handleDeleteAccount}
                            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs uppercase tracking-wide rounded-xl transition-all cursor-pointer border-none"
                          >
                            Yes, Delete Permanently
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowDeleteConfirm(false)}
                            className="px-4 py-2 bg-white hover:bg-gray-50 text-black/70 border border-black/10 font-bold text-xs uppercase tracking-wide rounded-xl transition-all cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* SECTION 6: SUPPORT & HELP */}
                <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-5 sm:p-8 space-y-4">
                  <div className="border-b border-black/5 pb-4 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-black/5 flex items-center justify-center shrink-0">
                      <LifeBuoy className="text-black" size={18} />
                    </div>
                    <div>
                      <h3 className="text-lg font-black tracking-tight text-black font-heading leading-tight">
                        Support & Help
                      </h3>
                      <p className="text-xs text-black/45 font-medium mt-0.5">
                        Get assistance with partner verification, Whop billing, invoicing, or customer disputes.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-neutral-50 border border-black/8">
                    <div className="space-y-1">
                      <div className="text-xs font-black text-black">UrbanDash Partner Support</div>
                      <p className="text-xs text-black/60 font-medium">
                        Email our support team directly at <span className="font-bold text-black">urbandashapp@gmail.com</span>.
                      </p>
                    </div>
                    <a
                      href="mailto:urbandashapp@gmail.com?subject=UrbanDash%20Partner%20Support"
                      className="px-4 py-2.5 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 no-underline shrink-0"
                    >
                      <Mail size={13} />
                      <span>Contact Support</span>
                    </a>
                  </div>
                </section>
              </motion.div>
            )}

          </AnimatePresence>
        </main>
      </div>

      {/* Invoice Generation, Editing, Verification & Receipt Modal */}
      <AnimatePresence>
        {invoiceModalBooking && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              className="bg-white rounded-[2rem] w-full max-w-2xl border border-black/10 shadow-[0_25px_70px_rgba(0,0,0,0.25)] overflow-hidden my-8"
            >
              {/* Modal Header */}
              <div className="p-6 pb-4 border-b border-black/5 flex items-center justify-between bg-black text-white">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-white">
                    {invoiceMode === "view" ? <Receipt size={20} /> : <FileText size={20} />}
                  </div>
                  <div>
                    <h3 className="font-black text-lg tracking-tight text-white leading-tight">
                      {invoiceMode === "create"
                        ? "Generate Service Invoice"
                        : invoiceMode === "edit"
                        ? `Edit Invoice #${invoiceModalRecord?.invoiceNumber || ""}`
                        : (invoiceModalRecord || invoiceModalBooking.invoice)?.status === "paid"
                        ? "Settlement Receipt"
                        : "Official Service Invoice"}
                    </h3>
                    <p className="text-xs text-white/60 font-medium">
                      {invoiceMode === "create"
                        ? `Bill customer directly: ${invoiceModalBooking.serviceName}`
                        : `Invoice #${(invoiceModalRecord || invoiceModalBooking.invoice)?.invoiceNumber || "DRAFT"}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInvoiceModalBooking(null);
                    setInvoiceModalRecord(null);
                  }}
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-all cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Booking Context Banner */}
              <div className="bg-neutral-50 px-6 py-3.5 border-b border-black/5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-black/40 font-bold uppercase tracking-wider text-[10px] block">Customer</span>
                  <span className="font-bold text-black">{invoiceModalBooking.clientName || "Customer"}</span>
                  {invoiceModalBooking.clientEmail && (
                    <span className="text-black/50 ml-1.5">({invoiceModalBooking.clientEmail})</span>
                  )}
                </div>
                <div>
                  <span className="text-black/40 font-bold uppercase tracking-wider text-[10px] block">Service</span>
                  <span className="font-bold text-black">{invoiceModalBooking.serviceName}</span>
                </div>
                <div>
                  <span className="text-black/45 font-semibold text-[11px] block">Booking Status</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 text-xs capitalize">
                    <CheckCircle2 size={12} /> {invoiceModalBooking.status.replace("_", " ")}
                  </span>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-6 max-h-[65vh] overflow-y-auto space-y-5">
                {invoiceModalError && (
                  <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-red-900 font-semibold">
                    <div className="flex items-center gap-2">
                      <AlertCircle size={15} className="text-red-600 shrink-0" />
                      <span>{invoiceModalError.message}</span>
                    </div>
                    {invoiceModalError.code === "BANKING_REQUIRED" && (
                      <button
                        type="button"
                        onClick={() => {
                          setInvoiceModalBooking(null);
                          setInvoiceModalRecord(null);
                          setActiveTab("settings");
                        }}
                        className="px-3 py-1.5 rounded-xl bg-black text-white font-bold text-[11px] uppercase tracking-wider cursor-pointer border-none shrink-0"
                      >
                        Open Banking Settings
                      </button>
                    )}
                  </div>
                )}

                {invoiceMode === "create" || invoiceMode === "edit" ? (
                  <>
                    {/* Service Cost Pricing (Custom Price or Hourly Rate) */}
                    <div className="bg-neutral-50/80 rounded-2xl p-4 border border-black/5 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-black uppercase tracking-widest text-black flex items-center gap-2">
                          <DollarSign size={14} /> Service Price
                        </h4>
                        <div className="flex bg-black/[0.06] p-0.5 rounded-xl border border-black/5">
                          <button
                            type="button"
                            onClick={() => setInvoicePricingMode("flat")}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer border-none ${
                              invoicePricingMode === "flat"
                                ? "bg-white text-black shadow-sm"
                                : "bg-transparent text-black/50 hover:text-black"
                            }`}
                          >
                            Custom Price
                          </button>
                          <button
                            type="button"
                            onClick={() => setInvoicePricingMode("hourly")}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer border-none ${
                              invoicePricingMode === "hourly"
                                ? "bg-white text-black shadow-sm"
                                : "bg-transparent text-black/50 hover:text-black"
                            }`}
                          >
                            Hourly Rate
                          </button>
                        </div>
                      </div>

                      {invoicePricingMode === "flat" ? (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                              Service Description
                            </label>
                            <input
                              type="text"
                              value={invoiceServiceLabel}
                              onChange={(e) => setInvoiceServiceLabel(e.target.value)}
                              placeholder={invoiceModalBooking.serviceName || "Service completed"}
                              className="w-full text-sm font-semibold px-3 py-2 bg-white border border-black/10 rounded-xl text-black focus:outline-none focus:border-black"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                              Service Cost ($)
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-2.5 text-sm font-bold text-black/45">$</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={invoiceCustomPrice === 0 ? "" : invoiceCustomPrice}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setInvoiceCustomPrice(raw === "" ? 0 : Math.max(0, parseFloat(raw) || 0));
                                }}
                                placeholder="0.00"
                                className="w-full text-sm font-bold pl-7 pr-3 py-2 bg-white border border-black/10 rounded-xl text-black focus:outline-none focus:border-black tabular-nums"
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                              Hours Worked
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="200"
                              step="0.25"
                              value={invoiceHours === 0 ? "" : invoiceHours}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setInvoiceHours(raw === "" ? 0 : Math.max(0, parseFloat(raw) || 0));
                              }}
                              className="w-full text-sm font-bold px-3 py-2 bg-white border border-black/10 rounded-xl text-black focus:outline-none focus:border-black tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                              Hourly Rate ($/hr)
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-2.5 text-sm font-bold text-black/45">$</span>
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={invoiceHourlyRate === 0 ? "" : invoiceHourlyRate}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setInvoiceHourlyRate(raw === "" ? 0 : Math.max(0, parseFloat(raw) || 0));
                                }}
                                className="w-full text-sm font-bold pl-7 pr-3 py-2 bg-white border border-black/10 rounded-xl text-black focus:outline-none focus:border-black tabular-nums"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                            Payment Due Date
                          </label>
                          <input
                            type="date"
                            value={invoiceDueDate}
                            onChange={(e) => setInvoiceDueDate(e.target.value)}
                            className="w-full text-xs font-bold px-3 py-2 bg-white border border-black/10 rounded-xl text-black focus:outline-none focus:border-black"
                          />
                        </div>
                        <div className="flex items-end justify-between text-xs pb-2">
                          <span className="text-black/50 font-medium">Service Subtotal:</span>
                          <span className="font-black text-black tabular-nums">{formatZar(effectiveServiceCharge)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Materials & Parts Items */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-black uppercase tracking-widest text-black flex items-center gap-2">
                          <Layers size={14} /> Materials, Parts & Add-ons
                        </h4>
                        <span className="text-xs font-bold text-black/50">
                          {invoiceItems.length} item{invoiceItems.length !== 1 ? "s" : ""} added
                        </span>
                      </div>

                      {invoiceItems.length > 0 && (
                        <div className="divide-y divide-black/5 border border-black/5 rounded-2xl overflow-hidden bg-white">
                          {invoiceItems.map((item) => (
                            <div key={item.id} className="p-3 flex items-center justify-between text-xs">
                              <div className="flex-1 pr-3">
                                <p className="font-bold text-black">{item.description}</p>
                                <p className="text-[11px] text-black/40">
                                  {item.quantity} × {formatZar(item.unitPrice)}
                                </p>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-bold text-black">{formatZar(item.amount)}</span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItemFromInvoice(item.id)}
                                  className="text-red-500 hover:text-red-700 p-1 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="p-3 bg-neutral-50 rounded-2xl border border-black/5 flex flex-col sm:flex-row gap-2 items-center">
                        <input
                          type="text"
                          placeholder="Part / Material description (e.g. Copper valve, Filter)"
                          value={newItemDesc}
                          onChange={(e) => setNewItemDesc(e.target.value)}
                          className="w-full sm:flex-1 text-xs px-3 py-2 bg-white border border-black/10 rounded-xl font-medium"
                        />
                        <div className="flex w-full sm:w-auto items-center gap-2">
                          <input
                            type="number"
                            min="1"
                            max="99"
                            placeholder="Qty"
                            value={newItemQty}
                            onChange={(e) => setNewItemQty(Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-16 text-xs text-center px-2 py-2 bg-white border border-black/10 rounded-xl font-bold"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            placeholder="Price (R)"
                            value={newItemPrice || ""}
                            onChange={(e) => setNewItemPrice(Math.max(0, parseFloat(e.target.value) || 0))}
                            className="w-24 text-xs px-2 py-2 bg-white border border-black/10 rounded-xl font-bold"
                          />
                          <button
                            type="button"
                            onClick={handleAddItemToInvoice}
                            disabled={!newItemDesc.trim() || newItemPrice <= 0}
                            className="px-3 py-2 bg-black text-white hover:bg-neutral-800 disabled:opacity-30 disabled:pointer-events-none rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1 shrink-0 transition-all cursor-pointer"
                          >
                            <Plus size={13} /> Add
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Tax / VAT Selector */}
                    <div className="bg-neutral-50/80 rounded-2xl p-3.5 border border-black/5 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[11px] font-bold text-black/60 uppercase tracking-wider">
                        VAT / Service Tax (%)
                      </span>
                      <div className="flex items-center gap-2">
                        {[0, 15].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setInvoiceTaxRate(pct)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              Math.abs(invoiceTaxRate - pct) < 0.01
                                ? "bg-black text-white border-black"
                                : "bg-white text-black/65 border-black/10 hover:border-black/30"
                            }`}
                          >
                            {pct === 0 ? "No Tax (0%)" : "15% VAT"}
                          </button>
                        ))}
                        <div className="relative w-20">
                          <input
                            type="number"
                            min="0"
                            max="35"
                            step="0.5"
                            value={invoiceTaxRate}
                            onChange={(e) => {
                              const pct = Math.min(35, Math.max(0, parseFloat(e.target.value) || 0));
                              setInvoiceTaxRate(pct);
                            }}
                            className="w-full text-xs font-bold pl-2.5 pr-6 py-1.5 bg-white border border-black/10 rounded-lg text-black tabular-nums"
                          />
                          <span className="absolute right-2 top-1.5 text-xs font-bold text-black/45">%</span>
                        </div>
                      </div>
                    </div>

                    {/* Trade Notes */}
                    <div>
                      <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                        Invoice Notes / Payment Instructions
                      </label>
                      <textarea
                        rows={2}
                        value={invoiceNotes}
                        onChange={(e) => setInvoiceNotes(e.target.value)}
                        className="w-full text-xs p-3 bg-neutral-50 border border-black/10 rounded-xl font-medium"
                        placeholder="Add notes, warranty info, or direct transfer instructions..."
                      />
                    </div>

                    {/* Financial Summary (100% Direct to Business) */}
                    <div className="bg-neutral-100 rounded-2xl p-4 space-y-2 text-xs">
                      <div className="flex justify-between text-black/60">
                        <span>
                          {invoicePricingMode === "flat"
                            ? `${invoiceServiceLabel.trim() || invoiceModalBooking.serviceName || "Service Cost"}:`
                            : `Labor (${invoiceHours} hrs @ ${formatZar(invoiceHourlyRate)}/hr):`}
                        </span>
                        <span className="font-bold text-black">{formatZar(effectiveServiceCharge)}</span>
                      </div>
                      {effectiveItemsTotal > 0 && (
                        <div className="flex justify-between text-black/60">
                          <span>Materials & Parts:</span>
                          <span className="font-bold text-black">{formatZar(effectiveItemsTotal)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-black/60">
                        <span>Subtotal:</span>
                        <span className="font-bold text-black">{formatZar(effectiveSubtotal)}</span>
                      </div>
                      <div className="flex justify-between text-black/60">
                        <span>VAT / Tax ({invoiceTaxRate}%):</span>
                        <span className="font-bold text-black">{formatZar(effectiveTax)}</span>
                      </div>
                      <div className="border-t border-black/10 pt-2 flex justify-between items-center text-sm">
                        <span className="font-black text-black uppercase tracking-wide">Total Payable Directly to You:</span>
                        <span className="font-black text-xl text-black">{formatZar(effectiveTotal)}</span>
                      </div>
                    </div>
                  </>
                ) : (() => {
                  const liveMatch = combinedInvoices.find(
                    (i) =>
                      (invoiceModalRecord?.id && i.id === invoiceModalRecord.id) ||
                      (invoiceModalBooking?.id && i.bookingId === invoiceModalBooking.id)
                  );
                  const viewInv = mergeInvoiceRecords(
                    liveMatch,
                    invoiceModalRecord || invoiceModalBooking.invoice
                  );
                  if (!viewInv) {
                    return <p className="text-xs text-black/40 py-8 text-center font-bold">No invoice record found for this booking.</p>;
                  }
                  const canEditOrVoid = viewInv.status !== "paid" && viewInv.status !== "void";
                  return (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/5">
                        <div>
                          <p className="text-[10px] font-bold text-black/40 uppercase tracking-widest">Invoice & EFT Reference</p>
                          <p className="text-base font-black text-black">
                            #{viewInv.invoiceNumber}
                            {viewInv.paymentReference ? ` • Ref: ${viewInv.paymentReference}` : ""}
                          </p>
                          <p className="text-[11px] text-black/45">
                            Issued: {new Date(viewInv.createdAt).toLocaleDateString()} • Due: {viewInv.dueDate || "Upon Receipt"}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] font-semibold text-black/45">Status</p>
                          <span
                            className={`inline-flex items-center gap-1 font-bold text-xs mt-0.5 ${
                              viewInv.status === "paid"
                                ? "text-emerald-700"
                                : viewInv.status === "payment_submitted"
                                ? "text-blue-700"
                                : viewInv.status === "overdue" || viewInv.status === "additional_proof_requested"
                                ? "text-red-700"
                                : viewInv.status === "arrangement_approved"
                                ? "text-indigo-700"
                                : viewInv.status === "void"
                                ? "text-black/45"
                                : "text-amber-700"
                            }`}
                          >
                            {viewInv.status === "paid"
                              ? "Paid in Full"
                              : viewInv.status === "payment_submitted"
                              ? "Payment Submitted – Awaiting Verification"
                              : viewInv.status === "additional_proof_requested"
                              ? "Additional Proof Requested"
                              : viewInv.status === "arrangement_approved"
                              ? "Payment Arrangement Approved"
                              : viewInv.status === "void"
                              ? "Void / Cancelled"
                              : viewInv.status === "overdue"
                              ? "Overdue"
                              : "Unpaid"}
                          </span>
                        </div>
                      </div>

                      {/* Paid Settlement Stamp */}
                      {viewInv.status === "paid" && (
                        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-emerald-800 flex items-center gap-1.5">
                              <CheckCircle2 size={15} className="text-emerald-600" /> Direct Payment Verified & Received
                            </span>
                            <span className="text-[11px] font-semibold text-emerald-800">
                              {viewInv.paidAt ? new Date(viewInv.paidAt).toLocaleString() : "Settled"}
                            </span>
                          </div>
                          {viewInv.paymentVerification?.note && (
                            <p className="text-[11px] text-emerald-800">Note: {viewInv.paymentVerification.note}</p>
                          )}
                        </div>
                      )}

                      {/* Void Reason Stamp */}
                      {viewInv.status === "void" && (
                        <div className="bg-gray-100 border border-black/10 rounded-2xl p-4 text-xs text-black/70">
                          <p className="font-bold text-black">Invoice Voided / Cancelled</p>
                          {viewInv.voidReason && <p className="mt-1">Reason: {viewInv.voidReason}</p>}
                        </div>
                      )}

                      {/* Customer Proof of Payment Inspection & Verification Controls */}
                      {viewInv.proofOfPayment && (
                        <div className="bg-blue-50/60 border border-blue-200 rounded-2xl p-4 space-y-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-black text-blue-950 uppercase tracking-wider flex items-center gap-1.5">
                              <FileCheck size={14} /> Customer Proof of Payment
                            </h4>
                            <span className="text-[10px] font-semibold text-blue-800">
                              Submitted {new Date(viewInv.proofOfPayment.submittedAt).toLocaleString()}
                            </span>
                          </div>

                          <div className="bg-white rounded-xl p-3 border border-blue-100 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-black">{viewInv.proofOfPayment.fileName}</span>
                              {viewInv.proofOfPayment.fileDataUrl && (
                                <a
                                  href={viewInv.proofOfPayment.fileDataUrl}
                                  download={viewInv.proofOfPayment.fileName}
                                  className="text-[11px] font-bold text-blue-700 hover:underline flex items-center gap-1"
                                >
                                  <Download size={12} /> Download Proof
                                </a>
                              )}
                            </div>
                            {viewInv.proofOfPayment.message && (
                              <p className="text-xs text-black/75 italic">"{viewInv.proofOfPayment.message}"</p>
                            )}
                            {viewInv.proofOfPayment.fileDataUrl && viewInv.proofOfPayment.fileType?.startsWith("image/") && (
                              <img
                                src={viewInv.proofOfPayment.fileDataUrl}
                                alt="Proof of payment"
                                className="max-h-56 w-auto rounded-xl border border-black/10 object-contain"
                              />
                            )}
                          </div>

                          {canEditOrVoid && (
                            <div className="space-y-2.5 pt-1">
                              <input
                                type="text"
                                value={verifyNote}
                                onChange={(e) => setVerifyNote(e.target.value)}
                                placeholder="Optional verification note or reason..."
                                className="w-full text-xs px-3 py-2 bg-white border border-blue-200 rounded-xl font-medium text-black"
                              />
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <button
                                  type="button"
                                  disabled={isVerifyingPayment}
                                  onClick={() => void handleVerifyPaymentDecision("received")}
                                  className="py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] uppercase tracking-wider cursor-pointer border-none disabled:opacity-50"
                                >
                                  Payment Received
                                </button>
                                <button
                                  type="button"
                                  disabled={isVerifyingPayment}
                                  onClick={() => void handleVerifyPaymentDecision("not_received")}
                                  className="py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] uppercase tracking-wider cursor-pointer border-none disabled:opacity-50"
                                >
                                  Payment Not Received
                                </button>
                                <button
                                  type="button"
                                  disabled={isVerifyingPayment}
                                  onClick={() => void handleVerifyPaymentDecision("request_proof")}
                                  className="py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] uppercase tracking-wider cursor-pointer border-none disabled:opacity-50"
                                >
                                  Request Additional Proof
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Business Banking Snapshot Shown on Invoice */}
                      {viewInv.bankingSnapshot && (
                        <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-2xl p-4 space-y-1.5 text-xs">
                          <h4 className="font-black text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                            <Landmark size={13} /> Banking Details on Invoice
                          </h4>
                          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-emerald-900">
                            <span>Holder: <strong>{viewInv.bankingSnapshot.accountHolderName}</strong></span>
                            <span>Bank: <strong>{viewInv.bankingSnapshot.bankName}</strong></span>
                            <span>Account: <strong>{viewInv.bankingSnapshot.accountNumber || viewInv.bankingSnapshot.accountNumberMasked}</strong></span>
                            <span>Branch: <strong>{viewInv.bankingSnapshot.branchCode}</strong></span>
                          </div>
                        </div>
                      )}

                      {/* Payment Arrangement Panel */}
                      {(viewInv.paymentArrangement || canEditOrVoid) && viewInv.status !== "paid" && viewInv.status !== "void" && (
                        <div className="bg-neutral-50 border border-black/10 rounded-2xl p-4 space-y-3 text-xs">
                          <div className="flex items-center justify-between">
                            <h4 className="font-black uppercase tracking-wider text-black">Payment Arrangement</h4>
                            {viewInv.paymentArrangement?.status && (
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-lg bg-black/5 text-black">
                                {viewInv.paymentArrangement.status}
                              </span>
                            )}
                          </div>
                          {viewInv.paymentArrangement?.status === "requested" && (
                            <p className="text-[11px] text-amber-900 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                              Customer proposed paying <strong>{formatZar(viewInv.paymentArrangement.requestedAmount ?? viewInv.total)}</strong> by <strong>{viewInv.paymentArrangement.requestedDate}</strong>.
                              {viewInv.paymentArrangement.requestedNotes ? ` Note: "${viewInv.paymentArrangement.requestedNotes}"` : ""}
                            </p>
                          )}
                          {viewInv.paymentArrangement?.status === "approved" && (
                            <p className="text-[11px] text-indigo-900 bg-indigo-50 p-2.5 rounded-xl border border-indigo-200">
                              Agreed: <strong>{formatZar(viewInv.paymentArrangement.agreedAmount ?? viewInv.total)}</strong> by <strong>{viewInv.paymentArrangement.agreedDate}</strong>. Continued bookings: {viewInv.paymentArrangement.allowContinuedBookings !== false ? "Allowed" : "Restricted"}.
                            </p>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="date"
                              value={arrangementDateInput}
                              onChange={(e) => setArrangementDateInput(e.target.value)}
                              className="text-xs px-3 py-2 bg-white border border-black/10 rounded-xl font-semibold"
                            />
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={arrangementAmountInput}
                              onChange={(e) => setArrangementAmountInput(e.target.value)}
                              placeholder="Agreed amount (R)"
                              className="text-xs px-3 py-2 bg-white border border-black/10 rounded-xl font-semibold"
                            />
                          </div>
                          <input
                            type="text"
                            value={arrangementTermsInput}
                            onChange={(e) => setArrangementTermsInput(e.target.value)}
                            placeholder="Optional terms or message..."
                            className="w-full text-xs px-3 py-2 bg-white border border-black/10 rounded-xl font-medium"
                          />
                          <label className="flex items-center gap-2 text-[11px] font-semibold text-black/75 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={arrangementAllowBookings}
                              onChange={(e) => setArrangementAllowBookings(e.target.checked)}
                            />
                            Allow customer to continue making new bookings under this arrangement
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={isProcessingArrangement}
                              onClick={() => void handleArrangementDecision(viewInv, "approve")}
                              className="px-3.5 py-2 rounded-xl bg-black hover:bg-neutral-800 text-white font-bold text-[11px] uppercase tracking-wider cursor-pointer border-none"
                            >
                              Approve Arrangement
                            </button>
                            {viewInv.paymentArrangement?.status === "requested" && (
                              <button
                                type="button"
                                disabled={isProcessingArrangement}
                                onClick={() => void handleArrangementDecision(viewInv, "decline")}
                                className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold text-[11px] uppercase tracking-wider cursor-pointer"
                              >
                                Decline Request
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Line items */}
                      <div className="space-y-2">
                        <h4 className="text-[10px] font-bold text-black/40 uppercase tracking-widest">Itemized Breakdown</h4>
                        <div className="border border-black/5 rounded-2xl overflow-hidden divide-y divide-black/5 text-xs">
                          <div className="p-3 flex justify-between bg-neutral-50/50">
                            <div>
                              <p className="font-bold text-black">
                                {viewInv.pricingMode === "flat"
                                  ? (viewInv.serviceChargeLabel || invoiceModalBooking.serviceName || "Service Charge")
                                  : "Professional Labor"}
                              </p>
                              <p className="text-[11px] text-black/40">
                                {viewInv.pricingMode === "flat"
                                  ? "Custom service price"
                                  : `${viewInv.hoursWorked} hrs @ ${formatZar(viewInv.hourlyRate)}/hr`}
                              </p>
                            </div>
                            <span className="font-bold text-black">{formatZar(viewInv.laborTotal)}</span>
                          </div>

                          {viewInv.items?.map((it) => (
                            <div key={it.id} className="p-3 flex justify-between bg-white">
                              <div>
                                <p className="font-bold text-black">{it.description}</p>
                                <p className="text-[11px] text-black/40">{it.quantity} × {formatZar(it.unitPrice)}</p>
                              </div>
                              <span className="font-bold text-black">{formatZar(it.amount)}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Summary box */}
                      <div className="bg-neutral-50 rounded-2xl p-4 space-y-1.5 text-xs">
                        <div className="flex justify-between text-black/60">
                          <span>Subtotal:</span>
                          <span className="font-bold text-black">{formatZar(viewInv.subtotal)}</span>
                        </div>
                        <div className="flex justify-between text-black/60">
                          <span>VAT / Tax:</span>
                          <span className="font-bold text-black">{formatZar(viewInv.tax)}</span>
                        </div>
                        <div className="border-t border-black/10 pt-2 flex justify-between text-sm">
                          <span className="font-black text-black uppercase tracking-wider">Total:</span>
                          <span className="font-black text-xl text-black">{formatZar(viewInv.total)}</span>
                        </div>
                      </div>

                      {viewInv.notes && (
                        <div className="p-3 bg-neutral-50 rounded-xl text-xs text-black/60 border border-black/5">
                          <span className="font-bold text-black block mb-0.5">Notes:</span>
                          {viewInv.notes}
                        </div>
                      )}

                      {/* Void Invoice Section */}
                      {canEditOrVoid && (
                        <div className="pt-2 border-t border-black/5 space-y-2">
                          {!showVoidForm ? (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setShowAuditTrail((p) => !p)}
                                className="text-[11px] font-bold text-black/60 hover:text-black underline cursor-pointer border-none bg-transparent"
                              >
                                {showAuditTrail ? "Hide Audit Trail" : `View Audit Trail (${viewInv.auditTrail?.length || 0})`}
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowVoidForm(true)}
                                className="text-[11px] font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer border-none bg-transparent"
                              >
                                <Ban size={12} /> Cancel / Void Invoice
                              </button>
                            </div>
                          ) : (
                            <div className="p-3 bg-red-50 border border-red-200 rounded-2xl space-y-2 text-xs">
                              <p className="font-bold text-red-900">Cancel / Void Invoice #{viewInv.invoiceNumber}</p>
                              <input
                                type="text"
                                value={voidReasonInput}
                                onChange={(e) => setVoidReasonInput(e.target.value)}
                                placeholder="Reason for voiding this invoice (required)..."
                                className="w-full text-xs px-3 py-2 bg-white border border-red-200 rounded-xl text-black"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={isVoidingInvoice}
                                  onClick={() => void handleVoidInvoice()}
                                  className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] uppercase cursor-pointer border-none"
                                >
                                  {isVoidingInvoice ? "Voiding..." : "Confirm Void"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShowVoidForm(false)}
                                  className="px-3.5 py-2 rounded-xl bg-white text-black/70 border border-black/10 font-bold text-[11px] uppercase cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {showAuditTrail && viewInv.auditTrail && viewInv.auditTrail.length > 0 && (
                        <div className="bg-neutral-50 rounded-2xl p-3 border border-black/5 space-y-1.5 text-[11px]">
                          {viewInv.auditTrail.map((entry, idx) => (
                            <div key={idx} className="flex justify-between gap-2 text-black/70">
                              <span>
                                <strong className="text-black">{entry.actorName}</strong>: {entry.note || entry.action}
                              </span>
                              <span className="text-black/40 shrink-0 tabular-nums">
                                {new Date(entry.timestamp).toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Modal Footer */}
              <div className="p-5 border-t border-black/5 bg-neutral-50 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setInvoiceModalBooking(null);
                    setInvoiceModalRecord(null);
                  }}
                  className="px-5 py-2.5 rounded-xl border border-black/10 text-xs font-bold text-black/70 hover:bg-neutral-100 transition-all cursor-pointer"
                >
                  Close
                </button>

                {invoiceMode === "create" || invoiceMode === "edit" ? (
                  <button
                    type="button"
                    disabled={isSendingInvoice || effectiveTotal <= 0}
                    onClick={() => void handleSaveOrSendInvoice()}
                    className="px-6 py-2.5 rounded-xl bg-black hover:bg-neutral-800 disabled:opacity-40 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg transition-all cursor-pointer"
                  >
                    {isSendingInvoice ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Send size={13} />
                        {invoiceMode === "edit"
                          ? `Save Invoice Changes (${formatZar(effectiveTotal)})`
                          : `Send Invoice to Client (${formatZar(effectiveTotal)})`}
                      </>
                    )}
                  </button>
                ) : (() => {
                  const viewInv = invoiceModalRecord || invoiceModalBooking.invoice;
                  if (!viewInv) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      {viewInv.status !== "paid" && viewInv.status !== "void" && (
                        <button
                          type="button"
                          onClick={() => openEditInvoiceModal(viewInv, invoiceModalBooking)}
                          className="px-4 py-2.5 rounded-xl border border-black/15 bg-white hover:bg-neutral-100 text-black font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                          <Edit3 size={13} /> Edit Invoice
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          downloadInvoicePdf(viewInv, {
                            businessName: currentBusiness.name,
                            businessEmail: currentBusiness.email,
                            businessPhone: currentBusiness.phone,
                            businessAddress: currentBusiness.address,
                            clientName: invoiceModalBooking.clientName,
                            clientEmail: invoiceModalBooking.clientEmail,
                            clientPhone: invoiceModalBooking.clientPhone,
                            clientAddress: invoiceModalBooking.clientAddress || invoiceModalBooking.address,
                            serviceName: invoiceModalBooking.serviceName
                          })
                        }
                        className="px-5 py-2.5 rounded-xl bg-black hover:bg-neutral-800 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Download size={13} /> Download PDF
                      </button>
                    </div>
                  );
                })()}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
