import React, { useState, useEffect, useMemo, useRef, FormEvent } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft,
  Compass,
  List,
  Map as MapIcon,
  User,
  Plus,
  Minus,
  Search,
  Star,
  Clock,
  Phone,
  Shield,
  CheckCircle2,
  Wrench,
  Zap,
  Hammer,
  Droplets,
  ArrowRight,
  Info,
  Check,
  MapPin,
  X,
  Navigation,
  Calendar,
  MessageSquare,
  Send,
  Sprout,
  Receipt,
  FileText,
  AlertCircle,
  Printer,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Download,
  Upload,
  Copy,
  Landmark,
  FileCheck,
  ShieldAlert,
  CalendarClock,
  Trash2
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { GlassButton } from "@/components/ui/apple-tahoe-liquid-glass-button";
import {
  ServiceCategory,
  BusinessProvider,
  Booking,
  ChatMessage,
  BookingInvoice,
  ProviderReview
} from "../types";
import {
  sanitizeClientString,
  validateClientPhone,
  validateClientEmail,
  reportSecurityEvent,
  verifyPasswordClient
} from "../lib/security";
import { downloadInvoicePdf } from "../lib/invoicePdf";
import { GoogleIcon } from "./GoogleIcon";
import { 
  getBookingsFromFirestore, 
  saveBookingToFirestore, 
  updateBookingStatusInFirestore, 
  testFirestoreConnection,
  subscribeToFirestoreBookings,
  subscribeToFirestoreChatMessages,
  saveChatMessageToFirestore,
  deleteChatMessagesFromFirestore,
  saveClientProfile,
  saveClientDeletedConversations,
  getClientProfile,
  saveClientLocationToFirestore,
  getProvidersFromFirestore,
  signInWithGoogleAccount,
  consumeGoogleRedirectResult,
  signInWithFirebaseAccount,
  registerWithFirebaseAccount,
  linkPasswordCredentialToCurrentUser,
  signOutFirebase,
  subscribeToAuthState,
  resetPasswordWithFirebase,
  subscribeToFirestoreReviews,
  saveReviewToFirestore,
  establishCustomerSession,
  getCustomerSessionToken,
  setCustomerSessionToken,
  saveClientHiddenBookings,
  isBusinessSubscriptionActive,
  fetchInvoicesApi,
  fetchInvoiceByIdApi,
  subscribeToCustomerInvoices,
  mergeInvoiceRecords,
  submitInvoiceProofApi,
  submitPaymentArrangementApi,
  checkBookingEligibilityApi,
  createVerifiedBookingApi,
  BookingEligibilityResult
} from "../firebaseService";
import { formatZar } from "../lib/currency";
import {
  loadLocalReviews,
  saveLocalReview,
  mergeReviews,
  computeProviderTrustStats
} from "../lib/reviews";
import {
  StarRatingDisplay,
  ProviderReviewsModal,
  LeaveBookingReviewModal
} from "./ProviderReviews";
import {
  compareBookingsNewestFirst,
  buildScheduledAt
} from "../lib/bookingSchedule";
import {
  matchProblemToServices,
  ProblemSearchResult
} from "../lib/problemSearch";
import { APIProvider, Map as GoogleMap, AdvancedMarker, AdvancedMarkerAnchorPoint, Pin, useMap } from "@vis.gl/react-google-maps";
import {
  DEFAULT_CENTER,
  SUGGESTABLE_PLACES,
  SuggestablePlace,
  PlaceSuggestion,
  createPlacesSessionToken,
  autocompletePlaces,
  getPlaceDetails,
  geocodeAddress,
  reverseGeocodeCoords,
  computeRouteMatrix,
  RouteDistanceResult,
  detectSuburbFromAddress,
  isValidCoordinate,
  detectCurrentBrowserLocation,
  getGeolocationPermissionState,
  BrowserLocationError
} from "../lib/location";

const GEO_PERMISSION_DENIED_KEY = "urbandash_geo_permission_denied";

function getOrCreateGuestClientId(): string {
  const key = "service_map_guest_client_id";
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^guest-[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
  } catch {
    // Ignore storage read errors
  }
  const bytes = new Uint8Array(12);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const id = `guest-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
  try {
    localStorage.setItem(key, id);
  } catch {
    // Ignore storage write errors
  }
  return id;
}

// Google Maps API Key Setup (must come from environment configuration)
const API_KEY =
  process.env.GOOGLE_MAPS_PLATFORM_KEY ||
  (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
  "";
const hasValidKey = Boolean(API_KEY) && API_KEY !== "YOUR_API_KEY" && API_KEY.trim() !== "";
const MAP_ID =
  (import.meta as any).env?.VITE_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID";

// Default map focus center (Scottsville / Pietermaritzburg)
const PMB_CENTER = DEFAULT_CENTER;



// Categories Data
const CATEGORIES: ServiceCategory[] = [
  {
    id: "plumbing",
    name: "Plumbing",
    iconName: "Plumbing",
    description: "Leaky sinks, clogged drains, toilet and water pipe repairs",
    services: ["Leaky Sink Repair", "Unclog Drain & Pipes", "Water Heater Leak", "Faucet Replacement", "Toilet Repair"]
  },
  {
    id: "electrical",
    name: "Electrical",
    iconName: "Electrical",
    description: "Fuses, outlet additions, light fittings, and troubleshooting",
    services: ["Light Fixture Install", "Short-Circuit Repair", "New Outlet Installation", "Wiring Inspection", "Ceiling Fan Repair"]
  },
  {
    id: "cleaning",
    name: "Cleaning",
    iconName: "Cleaning",
    description: "Deep house cleaning, move-out cleaning, and carpets",
    services: ["Deep House Cleaning", "Carpet Deep Wash", "Window Cleaning", "Post-renovation Cleanup", "Kitchen Deep Clean"]
  },
  {
    id: "handyman",
    name: "Handyman",
    iconName: "Handyman",
    description: "Furniture assembly, TV mounting, picture placement",
    services: ["TV Wall Mounting", "Furniture Assembly", "Hanging & Framing", "Door & Lock Repair", "Cabinet Alignment"]
  },
  {
    id: "gardening",
    name: "Gardening",
    iconName: "Gardening",
    description: "Lawn care, tree shaping, and periodic weeding",
    services: ["Lawn Grooming & Cutting", "Weed & Bush Clearing", "Tree Branch Trimming", "Garden Bed Redesign", "Irrigation Repair"]
  }
];

// Initial Providers Data (Scottsville/Pietermaritzburg context)
const INITIAL_PROVIDERS: BusinessProvider[] = [];

// Helper to pan/zoom Google Map only on explicit programmatic commands (never fights user zoom/pan gestures)
const MapHandler = ({
  command
}: {
  command: { center?: { lat: number; lng: number }; zoom?: number; minZoom?: number; seq: number } | null;
}) => {
  const map = useMap();

  useEffect(() => {
    if (!map || !command) return;
    const hasCenter = Boolean(command.center && isValidCoordinate(command.center.lat, command.center.lng));
    const hasZoom = typeof command.zoom === "number" && Number.isFinite(command.zoom);
    let resolvedZoom = hasZoom ? Math.min(Math.max(command.zoom!, 3), 20) : undefined;

    if (typeof command.minZoom === "number") {
      const liveZoom = map.getZoom();
      if (typeof liveZoom === "number" && Number.isFinite(liveZoom) && liveZoom >= command.minZoom) {
        resolvedZoom = undefined;
      }
    }

    if (hasCenter && resolvedZoom !== undefined && typeof (map as any).moveCamera === "function") {
      try {
        (map as any).moveCamera({
          center: command.center,
          zoom: resolvedZoom
        });
        return;
      } catch {
        // Fallback to panTo/setCenter + setZoom below
      }
    }
    if (hasCenter && command.center) {
      if (typeof map.panTo === "function") {
        map.panTo(command.center);
      } else if (typeof map.setCenter === "function") {
        map.setCenter(command.center);
      }
    }
    if (resolvedZoom !== undefined) {
      map.setZoom(resolvedZoom);
    }
  }, [map, command]);

  return null;
};

interface ServiceMapPageProps {
  initialSearchQuery?: string;
  onBackToHome: () => void;
}

export default function ServiceMapPage({ initialSearchQuery = "", onBackToHome }: ServiceMapPageProps) {
  // Navigation tabs: 'explore' | 'bookings' | 'mapInfo' | 'profile' | null
  const [activeTab, setActiveTab] = useState<"explore" | "bookings" | "mapInfo" | "profile" | null>(null);
  
  // Search state
  const [searchVal, setSearchVal] = useState(initialSearchQuery);
  const [activeSearchQuery, setActiveSearchQuery] = useState(initialSearchQuery);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  
  // Selection flow
  const [selectedCategory, setSelectedCategory] = useState<ServiceCategory | null>(null);
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<BusinessProvider | null>(null);
  
  const upcomingBookingDates = useMemo(() => {
    const base = new Date();
    const fmt = (offset: number, prefix?: string) => {
      const d = new Date(base);
      d.setDate(base.getDate() + offset);
      const monthDay = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      if (prefix) return `${prefix}, ${monthDay}`;
      const weekday = d.toLocaleDateString("en-US", { weekday: "short" });
      return `${weekday}, ${monthDay}`;
    };
    return [fmt(0, "Today"), fmt(1, "Tomorrow"), fmt(2)];
  }, []);

  const BOOKING_TIME_SLOTS = ["09:00 AM", "01:00 PM", "03:30 PM"] as const;
  const [currentNowMs, setCurrentNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const formatTime24To12 = (hhmm: string): string => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
    if (!m) return hhmm;
    const h24 = Number(m[1]);
    const mins = Number(m[2]);
    if (!Number.isFinite(h24) || !Number.isFinite(mins) || h24 < 0 || h24 > 23 || mins < 0 || mins > 59) {
      return hhmm;
    }
    const period = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${String(h12).padStart(2, "0")}:${String(mins).padStart(2, "0")} ${period}`;
  };

  const getNextUpcomingTime24 = (nowMs: number = Date.now()): string | null => {
    const d = new Date(nowMs);
    const curMins = d.getHours() * 60 + d.getMinutes();
    const rounded = Math.ceil((curMins + 30) / 15) * 15;
    if (rounded >= 24 * 60) return null;
    const h = Math.floor(rounded / 60);
    const m = rounded % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  };

  const getCurrentTime24 = (nowMs: number = currentNowMs): string => {
    const d = new Date(nowMs);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const isBookingSlotPast = (dateOpt: string, timeOpt: string, nowMs: number = currentNowMs): boolean => {
    if (!timeOpt || !timeOpt.trim()) return true;
    const built = buildScheduledAt(dateOpt, timeOpt);
    if (!built.scheduledAtMs) return false;
    return built.scheduledAtMs <= nowMs;
  };

  const todayEnded = useMemo(() => {
    const d = new Date(currentNowMs);
    return d.getHours() === 23 && d.getMinutes() >= 55;
  }, [currentNowMs]);

  // Booking Form State
  const [bookingDate, setBookingDate] = useState(() => {
    const now = Date.now();
    const anyTodayLeft = BOOKING_TIME_SLOTS.some((slot) => {
      const built = buildScheduledAt(upcomingBookingDates[0], slot);
      return built.scheduledAtMs !== null && built.scheduledAtMs > now;
    });
    return anyTodayLeft ? upcomingBookingDates[0] : upcomingBookingDates[1];
  });
  const [bookingTime, setBookingTime] = useState(() => {
    const now = Date.now();
    const firstToday = BOOKING_TIME_SLOTS.find((slot) => {
      const built = buildScheduledAt(upcomingBookingDates[0], slot);
      return built.scheduledAtMs !== null && built.scheduledAtMs > now;
    });
    return firstToday || BOOKING_TIME_SLOTS[0];
  });
  const [useCustomBookingTime, setUseCustomBookingTime] = useState(false);
  const [customBookingTime24, setCustomBookingTime24] = useState(() => getNextUpcomingTime24(Date.now()) || "09:00");

  // Keep selected preset booking date/time valid as real time moves forward
  useEffect(() => {
    if (bookingDate === upcomingBookingDates[0] && todayEnded) {
      setBookingDate(upcomingBookingDates[1]);
      if (!useCustomBookingTime) setBookingTime(BOOKING_TIME_SLOTS[0]);
      return;
    }
    if (!useCustomBookingTime && isBookingSlotPast(bookingDate, bookingTime, currentNowMs)) {
      const nextSlot = BOOKING_TIME_SLOTS.find((slot) => !isBookingSlotPast(bookingDate, slot, currentNowMs));
      if (nextSlot) {
        setBookingTime(nextSlot);
      } else if (bookingDate === upcomingBookingDates[0]) {
        const nextCustom = getNextUpcomingTime24(currentNowMs);
        if (nextCustom) {
          setUseCustomBookingTime(true);
          setCustomBookingTime24(nextCustom);
          setBookingTime(formatTime24To12(nextCustom));
        } else {
          setBookingDate(upcomingBookingDates[1]);
          setBookingTime(BOOKING_TIME_SLOTS[0]);
        }
      }
    }
  }, [bookingDate, bookingTime, currentNowMs, todayEnded, upcomingBookingDates, useCustomBookingTime]);
  const [bookingNotes, setBookingNotes] = useState("");
  const [bookingAddress, setBookingAddress] = useState("32 Epworth School Rd, Scottsville, PMB");
  const [bookingPhone, setBookingPhone] = useState("+27 82 ");
  const [bookingError, setBookingError] = useState("");
  
  // Autocomplete Suggestions State (Google Places API New + Quick Presets)
  type LocationSuggestionOption =
    | { kind: "place"; suggestion: PlaceSuggestion }
    | { kind: "preset"; place: SuggestablePlace };

  const [problemSearchResult, setProblemSearchResult] = useState<ProblemSearchResult | null>(null);
  const [showProblemSuggestions, setShowProblemSuggestions] = useState(false);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  const [locationSearchError, setLocationSearchError] = useState<string | null>(null);
  const [pendingPinLocation, setPendingPinLocation] = useState<{
    address: string;
    shortName: string;
    lat: number;
    lng: number;
    placeId?: string;
    suburb?: string;
    city?: string;
    postalCode?: string;
    updatedAt: string;
  } | null>(null);
  const [isResolvingPin, setIsResolvingPin] = useState(false);

  const searchSessionTokenRef = useRef<string>(createPlacesSessionToken());
  const bookingSessionTokenRef = useRef<string>(createPlacesSessionToken());
  const customLocationSessionTokenRef = useRef<string>(createPlacesSessionToken());
  const profileSessionTokenRef = useRef<string>(createPlacesSessionToken());
  const searchAutocompleteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [addressSuggestions, setAddressSuggestions] = useState<LocationSuggestionOption[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Custom and Profile Suggestions States
  const [customLocationSuggestions, setCustomLocationSuggestions] = useState<LocationSuggestionOption[]>([]);
  const [showCustomSuggestions, setShowCustomSuggestions] = useState(false);
  const [profileLocationSuggestions, setProfileLocationSuggestions] = useState<LocationSuggestionOption[]>([]);
  const [showProfileSuggestions, setShowProfileSuggestions] = useState(false);
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const gpsRequestSeqRef = useRef(0);
  const hasUserOrGpsLocationRef = useRef(false);
  
  // Real-time client-sided Chat state
  const [chatModelOpen, setChatModelOpen] = useState(false);
  const [chatBookingId, setChatBookingId] = useState<string | null>(null);
  const [activeChatProviderKey, setActiveChatProviderKey] = useState<string | null>(null);
  const [deletedConversations, setDeletedConversations] = useState<Record<string, number>>({});
  const deletedMessageIdsRef = useRef<Set<string>>(new Set());
  const [confirmDeleteProviderKey, setConfirmDeleteProviderKey] = useState<string | null>(null);
  const [clientChatInput, setClientChatInput] = useState("");
  const [clientChatError, setClientChatError] = useState("");
  
  // Real-time provider GPS tracking states
  const [activeTrackingBookingId, setActiveTrackingBookingId] = useState<string | null>(null);
  const [autoPanTracking, setAutoPanTracking] = useState<boolean>(false);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // Client Invoice, Direct EFT Banking Snapshot, Proof Upload & Payment Arrangements state
  const [clientInvoiceBooking, setClientInvoiceBooking] = useState<Booking | null>(null);
  const [fullModalInvoice, setFullModalInvoice] = useState<BookingInvoice | null>(null);
  const [isLoadingModalInvoice, setIsLoadingModalInvoice] = useState<boolean>(false);
  const [customerInvoicesByBookingId, setCustomerInvoicesByBookingId] = useState<Record<string, BookingInvoice>>({});

  // Proof of Payment upload form state
  const [proofFileName, setProofFileName] = useState<string>("");
  const [proofFileType, setProofFileType] = useState<string>("");
  const [proofFileDataUrl, setProofFileDataUrl] = useState<string>("");
  const [proofMessage, setProofMessage] = useState<string>("");
  const [isSubmittingProof, setIsSubmittingProof] = useState<boolean>(false);
  const [proofError, setProofError] = useState<string>("");
  const [copiedField, setCopiedField] = useState<"account" | "reference" | null>(null);

  // Payment Arrangement modal & chat form state
  const [showArrangementForm, setShowArrangementForm] = useState<boolean>(false);
  const [arrangementDate, setArrangementDate] = useState<string>("");
  const [arrangementAmount, setArrangementAmount] = useState<string>("");
  const [arrangementNotes, setArrangementNotes] = useState<string>("");
  const [isSubmittingArrangement, setIsSubmittingArrangement] = useState<boolean>(false);
  const [arrangementError, setArrangementError] = useState<string>("");

  const [showClientChatArrangement, setShowClientChatArrangement] = useState<boolean>(false);
  const [chatArrangementDate, setChatArrangementDate] = useState<string>("");
  const [chatArrangementAmount, setChatArrangementAmount] = useState<string>("");
  const [chatArrangementNotes, setChatArrangementNotes] = useState<string>("");
  const [isSubmittingChatArrangement, setIsSubmittingChatArrangement] = useState<boolean>(false);
  const [chatArrangementError, setChatArrangementError] = useState<string>("");

  // Booking Restriction & Eligibility state per (customer, business)
  const [bookingEligibility, setBookingEligibility] = useState<BookingEligibilityResult | null>(null);
  const [isCheckingEligibility, setIsCheckingEligibility] = useState<boolean>(false);

  const [paymentSuccessNotification, setPaymentSuccessNotification] = useState<string | null>(null);
  const [dismissedInvoiceBanners, setDismissedInvoiceBanners] = useState<Record<string, boolean>>({});
  const [forgotPasswordNotice, setForgotPasswordNotice] = useState<string | null>(null);
  const lastCustomerSessionKeyRef = useRef<string>("");

  // Provider Star Ratings & Customer Reviews state
  const [reviews, setReviews] = useState<ProviderReview[]>(() => loadLocalReviews());
  const [reviewsModalProvider, setReviewsModalProvider] = useState<BusinessProvider | null>(null);
  const [reviewBookingTarget, setReviewBookingTarget] = useState<Booking | null>(null);

  useEffect(() => {
    const syncLocal = () => setReviews((prev) => mergeReviews(prev, loadLocalReviews()));
    window.addEventListener("reviews-updated", syncLocal);
    window.addEventListener("storage", syncLocal);
    const unsubReviews = subscribeToFirestoreReviews((remoteReviews) => {
      setReviews(mergeReviews(remoteReviews, loadLocalReviews()));
    });
    return () => {
      window.removeEventListener("reviews-updated", syncLocal);
      window.removeEventListener("storage", syncLocal);
      unsubReviews();
    };
  }, []);

  const handleSubmitReview = async (newReview: ProviderReview) => {
    const updatedLocal = saveLocalReview(newReview);
    setReviews((prev) => mergeReviews(prev, updatedLocal));

    if (newReview.bookingId) {
      setBookings((prev) =>
        prev.map((b) =>
          b.id === newReview.bookingId
            ? { ...b, reviewSubmitted: true, reviewRating: newReview.rating }
            : b
        )
      );
      try {
        const savedBookings = localStorage.getItem("service_map_active_bookings");
        if (savedBookings) {
          const parsed: Booking[] = JSON.parse(savedBookings);
          const updatedBookings = parsed.map((b) =>
            b.id === newReview.bookingId
              ? { ...b, reviewSubmitted: true, reviewRating: newReview.rating }
              : b
          );
          localStorage.setItem("service_map_active_bookings", JSON.stringify(updatedBookings));
        }
      } catch (e) {
        console.error(e);
      }
    }

    await saveReviewToFirestore(newReview).catch(() => false);
    setRegistrationSuccessAlert(`Review submitted for ${newReview.providerName}. Thank you for building marketplace trust.`);
    setTimeout(() => setRegistrationSuccessAlert(null), 4500);
  };

  const getEffectiveInvoice = (booking?: Booking | null): BookingInvoice | undefined => {
    if (!booking) return undefined;
    return mergeInvoiceRecords(customerInvoicesByBookingId[booking.id], booking.invoice);
  };

  const isClientInvoiceOverdue = (inv?: BookingInvoice | null): boolean => {
    if (!inv) return false;
    if (inv.status === "overdue") return true;
    if (inv.status === "paid" || inv.status === "void" || inv.status === "payment_submitted") return false;
    if (inv.dueDate) {
      const dueMs = new Date(inv.dueDate).getTime();
      if (Number.isFinite(dueMs) && Date.now() > dueMs) return true;
    }
    return false;
  };

  const getInvoiceStatusDisplay = (inv?: BookingInvoice | null): { label: string; textClass: string } => {
    if (!inv) return { label: "No Invoice", textClass: "text-black/50" };
    if (inv.status === "paid") return { label: "Paid in Full", textClass: "text-emerald-700" };
    if (inv.status === "void") return { label: "Void / Cancelled", textClass: "text-black/45" };
    if (inv.status === "payment_submitted") {
      return { label: "Payment Submitted – Awaiting Verification", textClass: "text-blue-700" };
    }
    if (inv.status === "additional_proof_requested") {
      return { label: "Additional Proof Requested", textClass: "text-amber-700" };
    }
    if (inv.status === "arrangement_approved") {
      return { label: "Payment Arrangement Approved", textClass: "text-emerald-700" };
    }
    if (inv.paymentArrangement?.status === "requested") {
      return { label: "Arrangement Requested", textClass: "text-amber-700" };
    }
    if (isClientInvoiceOverdue(inv)) {
      return { label: "Overdue", textClass: "text-red-700" };
    }
    return { label: "Payment Due", textClass: "text-amber-700" };
  };

  const applyInvoiceUpdateLocally = (bookingId: string, updatedInvoice: BookingInvoice) => {
    setCustomerInvoicesByBookingId((prev) => ({
      ...prev,
      [bookingId]: mergeInvoiceRecords(prev[bookingId], updatedInvoice) || updatedInvoice
    }));
    setFullModalInvoice((prev) =>
      prev && prev.id === updatedInvoice.id
        ? mergeInvoiceRecords(prev, updatedInvoice) || updatedInvoice
        : prev
    );
    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId
          ? { ...b, invoice: mergeInvoiceRecords(b.invoice, updatedInvoice) || updatedInvoice }
          : b
      )
    );
    setClientInvoiceBooking((prev) =>
      prev && prev.id === bookingId
        ? { ...prev, invoice: mergeInvoiceRecords(prev.invoice, updatedInvoice) || updatedInvoice }
        : prev
    );
    try {
      const saved = localStorage.getItem("service_map_active_bookings");
      if (saved) {
        const list: Booking[] = JSON.parse(saved);
        const updated = list.map((b) =>
          b.id === bookingId ? { ...b, invoice: updatedInvoice } : b
        );
        localStorage.setItem("service_map_active_bookings", JSON.stringify(updated));
      }
    } catch {
      // Ignore storage errors
    }
  };

  const refreshCustomerInvoices = async (userOverride?: any) => {
    const activeUser = userOverride || currentUser;
    if (!activeUser?.email) return;
    if (!getCustomerSessionToken()) {
      await establishCustomerSession({
        email: activeUser.email,
        name: activeUser.name,
        clientId: activeUser.uid || activeUser.email
      });
    }
    const { invoices } = await fetchInvoicesApi({}, "customer");
    if (invoices && invoices.length > 0) {
      setCustomerInvoicesByBookingId((prev) => {
        const next = { ...prev };
        for (const inv of invoices) {
          if (inv.bookingId) {
            next[inv.bookingId] = mergeInvoiceRecords(next[inv.bookingId], inv) || inv;
          }
        }
        return next;
      });
    }
  };

  const openClientInvoiceModal = async (
    booking: Booking,
    focusSection?: "proof" | "arrangement"
  ) => {
    const effective = getEffectiveInvoice(booking);
    if (!effective) return;
    setClientInvoiceBooking({ ...booking, invoice: effective });
    setFullModalInvoice(effective);
    setProofError("");
    setProofFileName("");
    setProofFileType("");
    setProofFileDataUrl("");
    setProofMessage("");
    setArrangementError("");
    setShowArrangementForm(focusSection === "arrangement");
    setArrangementDate(effective.paymentArrangement?.requestedDate || effective.dueDate?.slice(0, 10) || "");
    setArrangementAmount(effective.total ? String(effective.total.toFixed(2)) : "");
    setArrangementNotes("");

    if (focusSection) {
      setTimeout(() => {
        const targetId =
          focusSection === "proof" ? "client-proof-upload-section" : "client-arrangement-section";
        document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 160);
    }

    if (effective.id) {
      setIsLoadingModalInvoice(true);
      try {
        if (!getCustomerSessionToken() && currentUser?.email) {
          await establishCustomerSession({
            email: currentUser.email,
            name: currentUser.name,
            clientId: currentUser.uid || currentUser.email
          });
        }
        const { invoice: fetched } = await fetchInvoiceByIdApi(effective.id, "customer");
        if (fetched) {
          setFullModalInvoice(fetched);
          applyInvoiceUpdateLocally(booking.id, fetched);
        }
      } finally {
        setIsLoadingModalInvoice(false);
      }
    }
  };

  const handleCopyEftValue = async (field: "account" | "reference", value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      // Clipboard fallback unavailable in restricted frames
    }
  };

  const handleDownloadCustomerInvoicePdf = async (inv: BookingInvoice, booking: Booking) => {
    let invoiceForPdf = inv;
    if (inv.id && !inv.bankingSnapshot?.accountNumber) {
      if (!getCustomerSessionToken() && currentUser?.email) {
        await establishCustomerSession({
          email: currentUser.email,
          name: currentUser.name,
          clientId: currentUser.uid || currentUser.email
        });
      }
      const { invoice: fullInv } = await fetchInvoiceByIdApi(inv.id, "customer");
      if (fullInv) {
        invoiceForPdf = fullInv;
        applyInvoiceUpdateLocally(booking.id, fullInv);
      }
    }
    const prov = allProviders.find(
      (p) => p.id === booking.providerId || p.name === booking.providerName
    );
    downloadInvoicePdf(invoiceForPdf, {
      businessName: booking.providerName,
      businessPhone: booking.providerPhone,
      businessAddress: prov?.address,
      serviceName: booking.serviceName,
      clientName: booking.clientName || currentUser?.name,
      clientEmail: booking.clientEmail || currentUser?.email,
      clientPhone: booking.clientPhone,
      clientAddress: booking.clientAddress || booking.address
    });
  };

  const handleProofFileSelect = (file: File | null) => {
    setProofError("");
    if (!file) {
      setProofFileName("");
      setProofFileType("");
      setProofFileDataUrl("");
      return;
    }

    const resolveProofMimeType = (f: File): string | null => {
      const rawType = String(f.type || "").trim().toLowerCase();
      if (rawType === "image/png") return "image/png";
      if (rawType === "image/jpeg" || rawType === "image/jpg" || rawType === "image/pjpeg") {
        return "image/jpeg";
      }
      if (rawType === "image/webp") return "image/webp";
      if (rawType === "application/pdf" || rawType === "application/x-pdf") return "application/pdf";

      const lowerName = String(f.name || "").toLowerCase();
      if (lowerName.endsWith(".png")) return "image/png";
      if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
      if (lowerName.endsWith(".webp")) return "image/webp";
      if (lowerName.endsWith(".pdf")) return "application/pdf";
      return null;
    };

    const canonicalType = resolveProofMimeType(file);
    if (!canonicalType) {
      setProofError("Please upload a PNG, JPG, WEBP image or a PDF document.");
      return;
    }
    if (canonicalType === "application/pdf" && file.size > 480 * 1024) {
      setProofError("PDF files must be under 480 KB. Please upload a smaller PDF or a screenshot image.");
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setProofError("Unable to read the selected file. Please try another file.");
    };
    reader.onload = () => {
      let rawResult = String(reader.result || "");
      if (!rawResult) {
        setProofError("Selected file appears empty.");
        return;
      }
      // Normalize non-standard data URL MIME prefixes reported by some browsers/OSes
      rawResult = rawResult.replace(
        /^data:([^;,]*);base64,/i,
        (_m, mimePart: string) => {
          const lower = String(mimePart || "").trim().toLowerCase();
          if (
            lower === "image/png" ||
            lower === "image/jpeg" ||
            lower === "image/jpg" ||
            lower === "image/webp" ||
            lower === "application/pdf"
          ) {
            return `data:${lower === "image/jpg" ? "image/jpeg" : lower};base64,`;
          }
          return `data:${canonicalType};base64,`;
        }
      );

      if (canonicalType === "application/pdf") {
        if (rawResult.length > 740_000) {
          setProofError("PDF exceeds upload size limit. Please upload an image screenshot or smaller PDF.");
          return;
        }
        setProofFileName(file.name);
        setProofFileType("application/pdf");
        setProofFileDataUrl(rawResult);
        return;
      }

      // Compress/downscale image screenshots so uploads stay well below Firestore doc limits
      if (rawResult.length <= 420_000) {
        setProofFileName(file.name);
        setProofFileType(canonicalType);
        setProofFileDataUrl(rawResult);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const renderAt = (maxDim: number, quality: number): string | null => {
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) return null;
          ctx.drawImage(img, 0, 0, width, height);
          return canvas.toDataURL("image/jpeg", quality);
        };

        let compressed = renderAt(1200, 0.8);
        if (compressed && compressed.length > 740_000) {
          compressed = renderAt(900, 0.55);
        }
        if (!compressed) {
          setProofError("Unable to optimize image file.");
          return;
        }
        if (compressed.length > 740_000) {
          setProofError("Image is too large even after optimization. Please choose a smaller image.");
          return;
        }
        setProofFileName(file.name);
        setProofFileType("image/jpeg");
        setProofFileDataUrl(compressed);
      };
      img.onerror = () => {
        setProofError("Could not process image file. Please try PNG or JPG.");
      };
      img.src = rawResult;
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitProofOfPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!clientInvoiceBooking) return;
    const targetInv = mergeInvoiceRecords(getEffectiveInvoice(clientInvoiceBooking), fullModalInvoice);
    if (!targetInv || !targetInv.id || isSubmittingProof) return;
    if (targetInv.status === "paid" || targetInv.status === "void") return;

    if (!proofFileDataUrl || !proofFileName || !proofFileType) {
      setProofError("Please select your proof of payment file (PNG, JPG, WEBP, or PDF) before submitting.");
      return;
    }

    setProofError("");
    setIsSubmittingProof(true);
    try {
      if (!getCustomerSessionToken() && currentUser?.email) {
        await establishCustomerSession({
          email: currentUser.email,
          name: currentUser.name,
          clientId: currentUser.uid || currentUser.email
        });
      }
      const res = await submitInvoiceProofApi(targetInv.id, {
        fileName: proofFileName,
        fileType: proofFileType,
        fileDataUrl: proofFileDataUrl,
        ...(proofMessage.trim() ? { message: sanitizeClientString(proofMessage.trim()) } : {})
      });
      if (!res.success || !res.invoice) {
        setProofError(res.error || "Could not submit proof of payment. Please try again.");
        setIsSubmittingProof(false);
        return;
      }

      applyInvoiceUpdateLocally(clientInvoiceBooking.id, res.invoice);
      setProofFileName("");
      setProofFileType("");
      setProofFileDataUrl("");
      setProofMessage("");
      window.dispatchEvent(new Event("bookings-updated"));
      setPaymentSuccessNotification(
        `Proof of payment submitted for Invoice #${res.invoice.invoiceNumber} — Awaiting verification from ${clientInvoiceBooking.providerName}.`
      );
      setTimeout(() => setPaymentSuccessNotification(null), 5000);
    } catch {
      setProofError("Network error submitting proof of payment. Please try again.");
    } finally {
      setIsSubmittingProof(false);
    }
  };

  const handleRequestPaymentArrangement = async (
    e: FormEvent,
    source: "modal" | "chat",
    targetBookingOverride?: Booking
  ) => {
    e.preventDefault();
    const bookingObj = targetBookingOverride || clientInvoiceBooking;
    if (!bookingObj) return;
    const targetInv =
      source === "modal"
        ? fullModalInvoice || getEffectiveInvoice(bookingObj)
        : getEffectiveInvoice(bookingObj);
    if (!targetInv || !targetInv.id) return;

    const reqDate = (source === "modal" ? arrangementDate : chatArrangementDate).trim();
    const reqAmountStr = (source === "modal" ? arrangementAmount : chatArrangementAmount).trim();
    const reqNotes = (source === "modal" ? arrangementNotes : chatArrangementNotes).trim();

    if (!reqDate) {
      if (source === "modal") setArrangementError("Please select a proposed payment date.");
      else setChatArrangementError("Please select a proposed payment date.");
      return;
    }

    const parsedAmount = reqAmountStr ? Number(reqAmountStr) : undefined;
    if (reqAmountStr && (!Number.isFinite(parsedAmount) || (parsedAmount ?? 0) <= 0)) {
      if (source === "modal") setArrangementError("Proposed amount must be greater than zero.");
      else setChatArrangementError("Proposed amount must be greater than zero.");
      return;
    }

    if (source === "modal") {
      setArrangementError("");
      setIsSubmittingArrangement(true);
    } else {
      setChatArrangementError("");
      setIsSubmittingChatArrangement(true);
    }

    try {
      if (!getCustomerSessionToken() && currentUser?.email) {
        await establishCustomerSession({
          email: currentUser.email,
          name: currentUser.name,
          clientId: currentUser.uid || currentUser.email
        });
      }
      const res = await submitPaymentArrangementApi(targetInv.id, {
        action: "request",
        requestedDate: reqDate,
        ...(parsedAmount !== undefined ? { requestedAmount: parsedAmount } : {}),
        ...(reqNotes ? { requestedNotes: sanitizeClientString(reqNotes) } : {})
      });

      if (!res.success || !res.invoice) {
        const errText = res.error || "Unable to send payment arrangement request.";
        if (source === "modal") setArrangementError(errText);
        else setChatArrangementError(errText);
        return;
      }

      applyInvoiceUpdateLocally(bookingObj.id, res.invoice);
      if (source === "modal") {
        setShowArrangementForm(false);
        setArrangementNotes("");
      } else {
        setShowClientChatArrangement(false);
        setChatArrangementNotes("");
      }
      window.dispatchEvent(new Event("bookings-updated"));
      setPaymentSuccessNotification(
        `Payment arrangement requested for Invoice #${res.invoice.invoiceNumber}. ${bookingObj.providerName} has been notified.`
      );
      setTimeout(() => setPaymentSuccessNotification(null), 5000);
    } catch {
      const errText = "Network error sending arrangement request.";
      if (source === "modal") setArrangementError(errText);
      else setChatArrangementError(errText);
    } finally {
      if (source === "modal") setIsSubmittingArrangement(false);
      else setIsSubmittingChatArrangement(false);
    }
  };

  const getChatMsgMs = (m: ChatMessage): number => {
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

  const getDeletedConversationsStorageKey = (userObj: any) => {
    const rawKey = String(userObj?.uid || userObj?.email || "guest")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_@.-]/g, "");
    return `service_map_deleted_conversations_${rawKey || "guest"}`;
  };

  // Hydrate cached chat messages from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem("service_map_chat_messages");
      if (saved) {
        const parsed: ChatMessage[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setChatMessages([...parsed].sort((a, b) => getChatMsgMs(a) - getChatMsgMs(b)));
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const handleSendClientMessage = (e: React.FormEvent) => {
    e.preventDefault();
    setClientChatError("");
    const rawText = clientChatInput.trim();
    if (!rawText) return;

    const targetBooking =
      (chatBookingId ? customerBookings.find((b) => b.id === chatBookingId) : undefined) ||
      (chatBookingId ? bookings.find((b) => b.id === chatBookingId) : undefined) ||
      (activeChatProviderKey
        ? customerBookings.find(
            (b) => (b.providerId || b.providerName.trim().toLowerCase()) === activeChatProviderKey
          )
        : undefined) ||
      customerBookings[0];

    const resolvedBookingId = chatBookingId || targetBooking?.id;
    if (!resolvedBookingId) return;

    if (rawText.length > 1000) {
      setClientChatError("Your message exceeds the maximum length (1000 characters).");
      return;
    }

    const cleanText = sanitizeClientString(rawText);
    const nowIso = new Date().toISOString();
    const registeredSenderName = sanitizeClientString(
      currentUser?.name || targetBooking?.clientName || "Customer"
    );

    const newMsg: ChatMessage = {
      id: `m-${Date.now()}`,
      bookingId: resolvedBookingId,
      sender: "client",
      senderName: registeredSenderName,
      senderId: currentUser?.uid || currentUser?.email,
      providerId: targetBooking?.providerId,
      providerName: targetBooking?.providerName,
      clientId: targetBooking?.clientId || currentUser?.uid || currentUser?.email,
      createdAt: nowIso,
      text: cleanText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    try {
      const savedMessages = localStorage.getItem("service_map_chat_messages");
      const currentMsgs: ChatMessage[] = savedMessages ? JSON.parse(savedMessages) : [];
      const updated = [...currentMsgs, newMsg];
      localStorage.setItem("service_map_chat_messages", JSON.stringify(updated));
      setChatMessages(updated);

      void saveChatMessageToFirestore({
        id: newMsg.id,
        bookingId: resolvedBookingId,
        text: cleanText,
        senderName: registeredSenderName,
        senderType: "client",
        timestamp: newMsg.timestamp,
        senderId: newMsg.senderId,
        providerId: newMsg.providerId,
        providerName: newMsg.providerName,
        clientId: newMsg.clientId,
        createdAt: nowIso
      });
    } catch (err) {
      console.error(err);
    }

    setClientChatInput("");
  };
  
  // Active Bookings (persisted in session / local memory / localStorage)
  const [bookings, setBookings] = useState<Booking[]>(() => {
    try {
      const saved = localStorage.getItem("service_map_active_bookings");
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  const [newBookingSuccess, setNewBookingSuccess] = useState(false);
  const [dbStatus, setDbStatus] = useState<{ connected: boolean; tableExists: boolean; message: string }>({
    connected: false,
    tableExists: false,
    message: "Initializing..."
  });

  // Verify Firebase Firestore connection on mount
  useEffect(() => {
    let active = true;
    testFirestoreConnection().then((conn) => {
      if (!active) return;
      setDbStatus({
        connected: conn.connected,
        tableExists: conn.connected,
        message: conn.message
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // Keep bookings synchronized with localStorage
  useEffect(() => {
    try {
      localStorage.setItem("service_map_active_bookings", JSON.stringify(bookings));
    } catch (e) {
      console.error(e);
    }
  }, [bookings]);

  const [guestBookingIds, setGuestBookingIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("service_map_guest_booking_ids");
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  const recordGuestBookingId = (bookingId: string) => {
    setGuestBookingIds((prev) => {
      if (prev.includes(bookingId)) return prev;
      const next = [bookingId, ...prev].slice(0, 100);
      try {
        localStorage.setItem("service_map_guest_booking_ids", JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  useEffect(() => {
    const handleStorageChange = () => {
      try {
        const saved = localStorage.getItem("service_map_active_bookings");
        if (saved) {
          setBookings(JSON.parse(saved));
        }
        const savedGuest = localStorage.getItem("service_map_guest_booking_ids");
        if (savedGuest) {
          setGuestBookingIds(JSON.parse(savedGuest));
        }
      } catch (err) {
        console.error(err);
      }
    };
    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("bookings-updated", handleStorageChange);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("bookings-updated", handleStorageChange);
    };
  }, []);

  // Combine initial providers and custom-registered providers from localStorage
  const [allProviders, setAllProviders] = useState<BusinessProvider[]>(() => {
    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) {
        const parsed = JSON.parse(saved);
        const combined = [...parsed, ...INITIAL_PROVIDERS];
        const seen = new Set<string>();
        return combined.filter(p => {
          if (seen.has(p.id)) return false;
          seen.add(p.id);
          return true;
        });
      }
    } catch (e) {
      console.error(e);
    }
    return INITIAL_PROVIDERS;
  });

  // Keep state synchronized with localStorage events (without polling loops)
  useEffect(() => {
    const handleStorageChange = () => {
      try {
        const saved = localStorage.getItem("service_map_registered_businesses");
        if (saved) {
          const parsed = JSON.parse(saved);
          const combined = [...parsed, ...INITIAL_PROVIDERS];
          const seen = new Set<string>();
          const deduped = combined.filter(p => {
            if (seen.has(p.id)) return false;
            seen.add(p.id);
            return true;
          });
          setAllProviders(deduped);
        } else {
          setAllProviders(INITIAL_PROVIDERS);
        }
      } catch (e) {
        console.error(e);
      }
    };
    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("businesses-updated", handleStorageChange);

    // Merge any Firestore-registered providers (including Google-registered partners)
    getProvidersFromFirestore().then((remoteProviders) => {
      if (remoteProviders.length > 0) {
        setAllProviders((prev) => {
          const combined = [...remoteProviders, ...prev];
          const seen = new Set<string>();
          return combined.filter((p) => {
            if (seen.has(p.id)) return false;
            seen.add(p.id);
            return true;
          });
        });
      }
    }).catch(() => {});

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("businesses-updated", handleStorageChange);
    };
  }, []);

  const handleCancelBooking = (id: string) => {
    const existing = bookings.find((b) => b.id === id);
    if (!existing || existing.status === "completed" || existing.status === "cancelled" || existing.status === "declined") {
      return;
    }
    setBookings((prev) => {
      const next = prev.map((b) =>
        b.id === id && b.status !== "completed" ? { ...b, status: "cancelled" as const } : b
      );
      try {
        localStorage.setItem("service_map_active_bookings", JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
    window.dispatchEvent(new Event("bookings-updated"));
    updateBookingStatusInFirestore(id, "cancelled").catch(() => false);
  };

  // Mock Map interactive controls
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [mapOffset, setMapOffset] = useState({ x: -50, y: -80 }); // Center-shifted default
  const [zoomScale, setZoomScale] = useState(1.0);

  // Google Map Center and Zoom States (uncontrolled gestures + explicit programmatic commands)
  const [mapCenter, setMapCenter] = useState(PMB_CENTER);
  const [mapZoom, setMapZoom] = useState(13.8);
  const [cameraCommand, setCameraCommand] = useState<{
    center?: { lat: number; lng: number };
    zoom?: number;
    minZoom?: number;
    seq: number;
  } | null>(null);
  const [currentCameraCoords, setCurrentCameraCoords] = useState(PMB_CENTER);
  const cameraTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hasMovedRef = useRef(false);

  // Google Routes API driving distance & ETA cache keyed by providerId and bookingId
  const [routeDistancesByProviderId, setRouteDistancesByProviderId] = useState<Record<string, RouteDistanceResult>>({});
  const [isCalculatingRoutes, setIsCalculatingRoutes] = useState(false);
  const [routesError, setRoutesError] = useState<string | null>(null);
  const [bookingRoutesById, setBookingRoutesById] = useState<Record<string, RouteDistanceResult>>({});
  const [isCalculatingBookingRoutes, setIsCalculatingBookingRoutes] = useState(false);

  // Clear timeout on unmount
  const geocodeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (cameraTimeoutRef.current) {
        clearTimeout(cameraTimeoutRef.current);
      }
      if (geocodeTimeoutRef.current) {
        clearTimeout(geocodeTimeoutRef.current);
      }
      if (searchAutocompleteTimeoutRef.current) {
        clearTimeout(searchAutocompleteTimeoutRef.current);
      }
    };
  }, []);

  // User login/registration state
  const [currentUser, setCurrentUser] = useState<any>(() => {
    try {
      const saved = localStorage.getItem("service_map_current_user");
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return null; // Return null by default to force account registration/login
  });

  const guestBookingIdsKey = guestBookingIds.join(",");

  // Scoped real-time Firestore listeners for bookings and chat messages
  useEffect(() => {
    const guestClientId =
      currentUser?.authProvider === "guest" &&
      typeof currentUser?.uid === "string" &&
      currentUser.uid.startsWith("guest-")
        ? currentUser.uid
        : typeof currentUser?.uid !== "string" && guestBookingIds.length > 0
          ? getOrCreateGuestClientId()
          : undefined;

    const bookingScope = {
      role: "customer" as const,
      clientId: currentUser?.uid || guestClientId,
      clientEmail: currentUser?.email,
      guestBookingIds
    };

    let active = true;
    getBookingsFromFirestore(bookingScope)
      .then(({ data: dbItems }) => {
        if (!active || !dbItems || dbItems.length === 0) return;
        setBookings((currentLocalBookings) => {
          const merged = [...dbItems];
          currentLocalBookings.forEach((localItem) => {
            if (!merged.some((remoteItem) => remoteItem.id === localItem.id)) {
              merged.push(localItem);
            }
          });
          return merged;
        });
      })
      .catch(() => {});

    const unsubBookings = subscribeToFirestoreBookings(bookingScope, (remoteBookings) => {
      if (remoteBookings && remoteBookings.length > 0) {
        setBookings((currentLocal) => {
          const merged = [...remoteBookings];
          currentLocal.forEach((localItem) => {
            if (!merged.some((r) => r.id === localItem.id)) {
              merged.push(localItem);
            }
          });
          return merged;
        });
      }
    });

    const unsubChat = subscribeToFirestoreChatMessages(
      {
        role: "customer",
        clientId: currentUser?.uid || guestClientId,
        bookingIds: guestBookingIds
      },
      (remoteMsgs) => {
        const nowMs = Date.now();
        const remoteList = Array.isArray(remoteMsgs)
          ? remoteMsgs.filter((m) => !deletedMessageIdsRef.current.has(m.id))
          : [];
        setChatMessages((prevLocal) => {
          const remoteIds = new Set(remoteList.map((m) => m.id));
          const remoteSignatures = new Set(
            remoteList.map((m) => `${m.bookingId}|${m.sender}|${m.createdAt || ""}|${m.text}`)
          );
          const preservedLocal = prevLocal.filter((m) => {
            if (deletedMessageIdsRef.current.has(m.id)) return false;
            if (remoteIds.has(m.id)) return false;
            if (remoteSignatures.has(`${m.bookingId}|${m.sender}|${m.createdAt || ""}|${m.text}`)) return false;
            const msgMs = getChatMsgMs(m);
            return msgMs > 0 && nowMs - msgMs < 10_000;
          });
          const merged = [...remoteList, ...preservedLocal].sort(
            (a, b) => getChatMsgMs(a) - getChatMsgMs(b)
          );
          try {
            localStorage.setItem("service_map_chat_messages", JSON.stringify(merged));
          } catch {
            // Ignore local cache quota issues
          }
          return merged;
        });
      }
    );

    return () => {
      active = false;
      unsubBookings();
      unsubChat();
    };
  }, [currentUser?.uid, currentUser?.email, currentUser?.authProvider, guestBookingIdsKey]);

  // Auth states for Google sign-up (with required password) & Manual Sign-Up / Login
  const [authTabMode, setAuthTabMode] = useState<"register" | "login">("register");
  const [manualName, setManualName] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [manualPassword, setManualPassword] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualAddress, setManualAddress] = useState("");
  const [showManualPassword, setShowManualPassword] = useState(false);

  const [pendingGoogleUser, setPendingGoogleUser] = useState<{ user: any; triggerBookingAfter: boolean } | null>(null);
  const [pendingGooglePassword, setPendingGooglePassword] = useState("");
  const [pendingGooglePhone, setPendingGooglePhone] = useState("");
  const [showPendingGooglePassword, setShowPendingGooglePassword] = useState(false);

  const [authError, setAuthError] = useState("");
  const [showBookingAuthModal, setShowBookingAuthModal] = useState(false);
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [registrationSuccessAlert, setRegistrationSuccessAlert] = useState<string | null>(null);
  const [showLoggedInPopup, setShowLoggedInPopup] = useState(false);
  const loggedInPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerLoggedInPopup = () => {
    setShowLoggedInPopup(true);
    if (loggedInPopupTimerRef.current) {
      clearTimeout(loggedInPopupTimerRef.current);
    }
    loggedInPopupTimerRef.current = setTimeout(() => {
      setShowLoggedInPopup(false);
      loggedInPopupTimerRef.current = null;
    }, 4000);
  };

  useEffect(() => {
    try {
      if (sessionStorage.getItem("urbandash_show_logged_in_popup") === "1") {
        sessionStorage.removeItem("urbandash_show_logged_in_popup");
        triggerLoggedInPopup();
      }
    } catch {
      // Ignore storage access errors
    }
    return () => {
      if (loggedInPopupTimerRef.current) {
        clearTimeout(loggedInPopupTimerRef.current);
      }
    };
  }, []);

  const getStoredClientAccounts = (): any[] => {
    try {
      const saved = localStorage.getItem("service_map_client_accounts");
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  };

  const getPasswordStrength = (pw: string) => {
    if (!pw) return { score: 0, label: "", color: "bg-black/10" };
    let score = 0;
    if (pw.length >= 6) score += 1;
    if (pw.length >= 8) score += 1;
    if (/[A-Z]/.test(pw) && /[0-9]/.test(pw)) score += 1;
    if (/[^A-Za-z0-9]/.test(pw)) score += 1;
    if (score <= 1) return { score: 1, label: "Weak", color: "bg-red-500" };
    if (score === 2) return { score: 2, label: "Fair", color: "bg-amber-500" };
    if (score === 3) return { score: 3, label: "Good", color: "bg-emerald-500" };
    return { score: 4, label: "Strong", color: "bg-emerald-600" };
  };

  // User profile editing state
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editProfileName, setEditProfileName] = useState("");
  const [editProfileEmail, setEditProfileEmail] = useState("");
  const [editProfilePhone, setEditProfilePhone] = useState("");
  const [editProfileAddress, setEditProfileAddress] = useState("");

  const updateCurrentUserProfile = async (name: string, email: string, phone: string, address: string) => {
    const cleanName = sanitizeClientString(name.trim());
    const cleanEmail = sanitizeClientString(email.trim().toLowerCase());
    const cleanPhone = sanitizeClientString(phone.trim());
    const cleanAddress = sanitizeClientString(address.trim());

    if (!cleanName || !cleanEmail) {
      return "Name and email are required.";
    }
    if (!validateClientEmail(cleanEmail)) {
      return "Please enter a valid email address.";
    }
    if (cleanPhone && !validateClientPhone(cleanPhone)) {
      return "Invalid phone number format.";
    }

    try {
      const updatedUser = {
        ...currentUser,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        address: cleanAddress
      };
      localStorage.setItem("service_map_current_user", JSON.stringify(updatedUser));
      setCurrentUser(updatedUser);

      // Propagate updated display name to customer's active/historical bookings & local client chat messages
      const matchUid = String(currentUser?.uid || "").trim();
      const matchEmail = String(currentUser?.email || cleanEmail).trim().toLowerCase();
      setBookings((prev) => {
        const next = prev.map((b) => {
          const ownsBooking =
            (matchUid && b.clientId === matchUid) ||
            (matchEmail &&
              (b.clientEmail?.toLowerCase() === matchEmail || b.clientId?.toLowerCase() === matchEmail));
          return ownsBooking ? { ...b, clientName: cleanName, clientEmail: cleanEmail } : b;
        });
        try {
          localStorage.setItem("service_map_active_bookings", JSON.stringify(next));
        } catch {
          // Ignore quota error
        }
        return next;
      });
      setChatMessages((prev) => {
        const next = prev.map((m) => {
          if (m.sender !== "client") return m;
          const ownsMsg =
            (matchUid && m.senderId === matchUid) ||
            (matchEmail && (m.senderId?.toLowerCase() === matchEmail || m.clientId?.toLowerCase() === matchEmail));
          return ownsMsg ? { ...m, senderName: cleanName } : m;
        });
        try {
          localStorage.setItem("service_map_chat_messages", JSON.stringify(next));
        } catch {
          // Ignore quota error
        }
        return next;
      });

      // Keep local client accounts directory in sync
      try {
        const accounts = getStoredClientAccounts();
        const prevEmail = String(currentUser?.email || cleanEmail).trim().toLowerCase();
        const idx = accounts.findIndex((a) => String(a.email || "").trim().toLowerCase() === prevEmail);
        if (idx !== -1) {
          accounts[idx] = {
            ...accounts[idx],
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            address: cleanAddress
          };
          localStorage.setItem("service_map_client_accounts", JSON.stringify(accounts));
        }
      } catch (err) {
        console.error(err);
      }

      let resolvedBest: {
        formattedAddress: string;
        lat: number;
        lng: number;
        placeId?: string;
        suburb?: string;
        city?: string;
        postalCode?: string;
        updatedAt?: string;
      } | null = null;

      if (cleanAddress) {
        const geo = await geocodeAddress(cleanAddress, userLocation);
        if (geo.best) {
          resolvedBest = geo.best;
        } else if (geo.error) {
          return geo.error;
        }
      }

      if (cleanPhone) setBookingPhone(cleanPhone);

      if (currentUser?.uid) {
        await saveClientProfile(currentUser.uid, {
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          address: resolvedBest?.formattedAddress || cleanAddress,
          ...(resolvedBest
            ? {
                lat: resolvedBest.lat,
                lng: resolvedBest.lng,
                placeId: resolvedBest.placeId,
                suburb: resolvedBest.suburb,
                city: resolvedBest.city,
                postalCode: resolvedBest.postalCode,
                updatedAt: resolvedBest.updatedAt || new Date().toISOString()
              }
            : {})
        }).catch(() => {});
      }

      if (resolvedBest) {
        applyVerifiedCustomerLocation(
          {
            address: resolvedBest.formattedAddress,
            lat: resolvedBest.lat,
            lng: resolvedBest.lng,
            placeId: resolvedBest.placeId,
            suburb: resolvedBest.suburb,
            city: resolvedBest.city,
            postalCode: resolvedBest.postalCode,
            updatedAt: resolvedBest.updatedAt
          },
          { targetZoom: 16 }
        );
      } else if (cleanAddress) {
        setBookingAddress(cleanAddress);
      }

      return null; // success
    } catch (e) {
      console.error(e);
      return "Failed to update profile details.";
    }
  };

  // Find the nearest available provider in same category using actual driving distance from customer
  const getNearestAvailableProvider = (busyProvider: BusinessProvider) => {
    const availablePros = localizedProviders.filter(
      (p) =>
        p.id !== busyProvider.id &&
        p.category === busyProvider.category &&
        !p.isBusy &&
        !p.isOffline
    );
    if (availablePros.length === 0) return null;

    let nearest: BusinessProvider | null = null;
    let minDistance = Infinity;
    let nearestEtaLabel: string | undefined;

    availablePros.forEach((p) => {
      const route = routeDistancesByProviderId[p.id];
      if (route?.available && typeof route.distanceKm === "number") {
        if (p.serviceRadiusKm && route.distanceKm > Math.max(p.serviceRadiusKm, 1)) {
          return;
        }
        if (route.distanceKm < minDistance) {
          minDistance = route.distanceKm;
          nearest = p;
          nearestEtaLabel = route.etaLabel;
        }
      }
    });

    if (nearest) {
      return { provider: nearest, distanceKm: minDistance, etaLabel: nearestEtaLabel };
    }

    const fallbackPro = availablePros[0];
    const fallbackRoute = fallbackPro ? routeDistancesByProviderId[fallbackPro.id] : undefined;
    return fallbackPro
      ? {
          provider: fallbackPro,
          distanceKm: fallbackRoute?.available ? fallbackRoute.distanceKm : undefined,
          etaLabel: fallbackRoute?.available ? fallbackRoute.etaLabel : undefined
        }
      : null;
  };

  // Automatically sync active Firebase Google session on load/refresh ONLY when signup (password) is already completed
  useEffect(() => {
    const unsubscribe = subscribeToAuthState(async (fbUser) => {
      if (!fbUser || fbUser.isAnonymous) return;

      const fbEmail = (fbUser.email || "").trim().toLowerCase();
      const accounts = getStoredClientAccounts();
      const localAcc = accounts.find((a) => String(a.email || "").trim().toLowerCase() === fbEmail && Boolean(a.hasPassword || a.password));
      let hasCompletedSession = false;
      try {
        const curRaw = localStorage.getItem("service_map_current_user");
        if (curRaw) {
          const parsed = JSON.parse(curRaw);
          if (String(parsed.email || "").trim().toLowerCase() === fbEmail && parsed.authProvider !== "guest") {
            hasCompletedSession = true;
          }
        }
      } catch (e) {
        console.error(e);
      }

      const existingProfile = await getClientProfile(fbUser.uid).catch(() => null);
      if (!localAcc && !existingProfile?.hasPassword && !hasCompletedSession) {
        // User initiated Google popup for first-time sign-up and hasn't created a password yet
        return;
      }

      const displayName = existingProfile?.name || localAcc?.name || fbUser.displayName || fbEmail.split("@")[0] || "Urban Dash User";
      const emailAddr = (existingProfile?.email || localAcc?.email || fbEmail).toLowerCase();

      const syncedUser = {
        uid: fbUser.uid,
        name: displayName,
        email: emailAddr,
        phone: existingProfile?.phone || localAcc?.phone || "",
        address: existingProfile?.address || localAcc?.address || "",
        lat: existingProfile?.lat,
        lng: existingProfile?.lng,
        placeId: existingProfile?.placeId,
        suburb: existingProfile?.suburb,
        city: existingProfile?.city,
        postalCode: existingProfile?.postalCode,
        updatedAt: existingProfile?.updatedAt,
        photoURL: fbUser.photoURL || localAcc?.photoURL || "",
        authProvider: "google"
      };

      setCurrentUser(syncedUser);
      try {
        localStorage.setItem("service_map_current_user", JSON.stringify(syncedUser));
      } catch (e) {
        console.error(e);
      }
      if (syncedUser.phone) setBookingPhone(syncedUser.phone);
      if (syncedUser.address) setBookingAddress(syncedUser.address);
      if (
        !hasUserOrGpsLocationRef.current &&
        existingProfile &&
        isValidCoordinate(existingProfile.lat, existingProfile.lng) &&
        existingProfile.address
      ) {
        setUserLocations(prev =>
          prev.map((loc, idx) =>
            idx === 0 || loc.id === activeLocationId
              ? {
                  ...loc,
                  name: existingProfile.suburb || existingProfile.city || loc.name,
                  address: existingProfile.address,
                  lat: existingProfile.lat!,
                  lng: existingProfile.lng!,
                  placeId: existingProfile.placeId,
                  suburb: existingProfile.suburb,
                  city: existingProfile.city,
                  postalCode: existingProfile.postalCode,
                  updatedAt: existingProfile.updatedAt
                }
              : loc
          )
        );
        centerOnCoord(existingProfile.lat!, existingProfile.lng!, 15.5);
      }
      if (existingProfile?.deletedConversations) {
        setDeletedConversations((prev) => {
          const merged = { ...existingProfile.deletedConversations, ...prev };
          try {
            localStorage.setItem(getDeletedConversationsStorageKey(syncedUser), JSON.stringify(merged));
          } catch {
            // Ignore local storage error
          }
          return merged;
        });
      }
      if (Array.isArray(existingProfile?.hiddenBookingIds) && existingProfile.hiddenBookingIds.length > 0) {
        setHiddenBookingIds((prev) => {
          const merged = Array.from(new Set([...prev, ...existingProfile.hiddenBookingIds!]));
          try {
            const hKey = `urbandash_hidden_booking_ids_${String(fbUser.uid || fbEmail || "guest").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_")}`;
            localStorage.setItem(hKey, JSON.stringify(merged));
          } catch {
            // Ignore storage error
          }
          return merged;
        });
      }
    });
    return () => unsubscribe();
  }, []);

  // Hydrate & persist manually deleted conversation cutoffs per customer across logout/login
  useEffect(() => {
    if (!currentUser) {
      setDeletedConversations({});
      setChatModelOpen(false);
      setActiveChatProviderKey(null);
      return;
    }
    let cancelled = false;
    const storageKey = getDeletedConversationsStorageKey(currentUser);
    let localMap: Record<string, number> = {};
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          localMap = parsed;
        }
      }
    } catch {
      localMap = {};
    }
    setDeletedConversations(localMap);

    if (currentUser?.uid && !String(currentUser.uid).startsWith("guest-")) {
      getClientProfile(currentUser.uid)
        .then((prof) => {
          if (cancelled) return;
          if (prof?.deletedConversations && typeof prof.deletedConversations === "object") {
            const merged = { ...localMap, ...prof.deletedConversations };
            setDeletedConversations(merged);
            try {
              localStorage.setItem(storageKey, JSON.stringify(merged));
            } catch {
              // Ignore quota errors
            }
          }
          if (Array.isArray(prof?.hiddenBookingIds) && prof.hiddenBookingIds.length > 0) {
            setHiddenBookingIds((prev) => {
              const merged = Array.from(new Set([...prev, ...prof.hiddenBookingIds!]));
              try {
                localStorage.setItem(hiddenBookingsStorageKey, JSON.stringify(merged));
              } catch {
                // Ignore quota errors
              }
              return merged;
            });
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid, currentUser?.email]);

  // Synchronize authenticated customer session & invoices whenever customer identity changes
  useEffect(() => {
    if (!currentUser?.email && !currentUser?.uid) {
      lastCustomerSessionKeyRef.current = "";
      setCustomerInvoicesByBookingId({});
      return;
    }
    const unsubCustInvoices = subscribeToCustomerInvoices(
      currentUser?.uid,
      currentUser?.email,
      (liveInvoices) => {
        setCustomerInvoicesByBookingId((prev) => {
          const next = { ...prev };
          for (const inv of liveInvoices) {
            if (inv.bookingId) {
              next[inv.bookingId] = mergeInvoiceRecords(next[inv.bookingId], inv) || inv;
            }
          }
          return next;
        });
      }
    );
    if (currentUser?.email) {
      const identityKey = `${currentUser.uid || ""}|${String(currentUser.email).toLowerCase()}`;
      if (lastCustomerSessionKeyRef.current !== identityKey || !getCustomerSessionToken()) {
        lastCustomerSessionKeyRef.current = identityKey;
        establishCustomerSession({
          email: currentUser.email,
          name: currentUser.name,
          clientId: currentUser.uid || currentUser.email
        }).then(() => {
          void refreshCustomerInvoices(currentUser);
        });
      }
    }
    return () => unsubCustInvoices();
  }, [currentUser?.email, currentUser?.uid]);

  // Check booking eligibility for the currently selected business provider
  useEffect(() => {
    if (!selectedProvider) {
      setBookingEligibility(null);
      setIsCheckingEligibility(false);
      return;
    }
    let cancelled = false;
    setIsCheckingEligibility(true);
    checkBookingEligibilityApi({
      providerId: selectedProvider.id,
      clientId: currentUser?.uid || currentUser?.email,
      clientEmail: currentUser?.email
    })
      .then((res) => {
        if (!cancelled) setBookingEligibility(res);
      })
      .finally(() => {
        if (!cancelled) setIsCheckingEligibility(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedProvider?.id, currentUser?.email, currentUser?.uid, customerInvoicesByBookingId, bookings]);

  const completeGoogleSignInUser = async (user: any, triggerBookingAfter: boolean = false) => {
    try {
      const emailKey = (user.email || "").trim().toLowerCase();
      const accounts = getStoredClientAccounts();
      const localAcc = accounts.find((a) => String(a.email || "").trim().toLowerCase() === emailKey);
      const existingProfile = await getClientProfile(user.uid).catch(() => null);

      const isReturningUser = Boolean((localAcc && (localAcc.hasPassword || localAcc.password)) || existingProfile?.hasPassword);
      if (!isReturningUser) {
        // First-time Google sign-up: pause and require password creation
        setIsSigningUp(false);
        setPendingGoogleUser({ user, triggerBookingAfter });
        setPendingGooglePassword("");
        setPendingGooglePhone(existingProfile?.phone || (bookingPhone.trim().length > 6 ? bookingPhone.trim() : ""));
        setAuthError("");
        if (triggerBookingAfter) {
          setShowBookingAuthModal(true);
        } else {
          setActiveTab("profile");
        }
        return;
      }

      const displayName = sanitizeClientString(
        existingProfile?.name || localAcc?.name || user.displayName || emailKey.split("@")[0] || "Urban Dash User"
      ).slice(0, 80);
      const emailAddr = sanitizeClientString(
        (existingProfile?.email || localAcc?.email || emailKey).toLowerCase()
      ).slice(0, 128);
      const phone = existingProfile?.phone || localAcc?.phone || (bookingPhone.trim().length > 6 ? bookingPhone.trim() : "");
      const address = existingProfile?.address || localAcc?.address || "";

      const googleUserRecord = {
        uid: user.uid,
        name: displayName,
        email: emailAddr,
        phone,
        address,
        photoURL: user.photoURL || "",
        authProvider: "google"
      };

      if (emailAddr) {
        await saveClientProfile(user.uid, {
          name: displayName,
          email: emailAddr,
          phone,
          address,
          hasPassword: true
        }).catch(() => {});
      }

      localStorage.setItem("service_map_current_user", JSON.stringify(googleUserRecord));
      setCurrentUser(googleUserRecord);
      void establishCustomerSession({
        email: emailAddr,
        name: displayName,
        clientId: user.uid || emailAddr
      });
      setPendingGoogleUser(null);
      if (phone) setBookingPhone(phone);
      if (address) {
        setBookingAddress(address);
        if (existingProfile && isValidCoordinate(existingProfile.lat, existingProfile.lng)) {
          applyVerifiedCustomerLocation({
            address,
            lat: existingProfile.lat!,
            lng: existingProfile.lng!,
            placeId: existingProfile.placeId,
            suburb: existingProfile.suburb,
            city: existingProfile.city,
            postalCode: existingProfile.postalCode,
            updatedAt: existingProfile.updatedAt
          });
        } else {
          void geocodeAddress(address, userLocation).then((geo) => {
            if (geo.best) {
              applyVerifiedCustomerLocation(geo.best);
            }
          });
        }
      }

      setAuthError("");
      triggerLoggedInPopup();
      setIsSigningUp(false);

      if (triggerBookingAfter) {
        setShowBookingAuthModal(false);
        setTimeout(() => {
          const fakeEvent = { preventDefault: () => {} } as FormEvent;
          processBooking(fakeEvent, googleUserRecord);
        }, 120);
      }
    } catch (e) {
      console.error(e);
      setIsSigningUp(false);
      setAuthError("Could not complete Google sign-in. Please try again.");
    }
  };

  // Google Sign-Up / Login handler (requires password setup on first Google sign-up)
  const handleGoogleSignIn = async (triggerBookingAfter: boolean = false) => {
    setAuthError("");
    setIsSigningUp(true);
    const { user, error, redirected } = await signInWithGoogleAccount({
      flow: triggerBookingAfter ? "booking_auth" : "map_auth",
      triggerBookingAfter
    });
    if (redirected) {
      return;
    }
    if (!user) {
      setIsSigningUp(false);
      if (error) setAuthError(error);
      return;
    }
    await completeGoogleSignInUser(user, triggerBookingAfter);
  };

  useEffect(() => {
    let active = true;
    consumeGoogleRedirectResult().then((outcome) => {
      if (!active || !outcome) return;
      if (outcome.flow !== "map_auth" && outcome.flow !== "booking_auth") return;
      const triggerBooking = outcome.flow === "booking_auth" || Boolean(outcome.triggerBookingAfter);
      if (outcome.user) {
        void completeGoogleSignInUser(outcome.user, triggerBooking);
      } else if (outcome.error) {
        setAuthError(outcome.error);
        if (triggerBooking) {
          setShowBookingAuthModal(true);
        } else {
          setActiveTab("profile");
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Complete first-time Google Sign-Up after creating a mandatory password
  const handleCompletePendingGoogleSignup = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingGoogleUser) return;
    setAuthError("");

    const pw = pendingGooglePassword;
    const phoneInput = pendingGooglePhone.trim();

    if (!pw || pw.length < 6) {
      setAuthError("Please create a password of at least 6 characters.");
      return;
    }
    if (pw.length > 100) {
      setAuthError("Password exceeds allowed length limits.");
      return;
    }
    if (phoneInput && !validateClientPhone(phoneInput)) {
      setAuthError("Please enter a valid mobile phone number.");
      return;
    }

    setIsSigningUp(true);
    try {
      const { user, triggerBookingAfter } = pendingGoogleUser;
      const displayName = sanitizeClientString(
        user.displayName || user.email?.split("@")[0] || "Urban Dash User"
      ).slice(0, 80);
      const emailAddr = sanitizeClientString((user.email || "").trim().toLowerCase()).slice(0, 128);
      const cleanPhone = sanitizeClientString(phoneInput).slice(0, 20);
      const cleanAddress = sanitizeClientString(bookingAddress || "").slice(0, 256);

      const linkRes = await linkPasswordCredentialToCurrentUser(pw);
      if (!linkRes.linked) {
        setIsSigningUp(false);
        setAuthError(linkRes.error || "Could not link password to your Google account. Please try again.");
        return;
      }

      const newAccount = {
        uid: user.uid,
        name: displayName,
        email: emailAddr,
        hasPassword: true,
        phone: cleanPhone,
        address: cleanAddress,
        photoURL: user.photoURL || "",
        authProvider: "google"
      };

      const accounts = getStoredClientAccounts().filter(
        (a) => String(a.email || "").trim().toLowerCase() !== emailAddr
      );
      accounts.push(newAccount);
      localStorage.setItem("service_map_client_accounts", JSON.stringify(accounts));

      const googleUserRecord = {
        uid: user.uid,
        name: displayName,
        email: emailAddr,
        phone: cleanPhone,
        address: cleanAddress,
        photoURL: user.photoURL || "",
        authProvider: "google"
      };

      if (emailAddr) {
        await saveClientProfile(user.uid, {
          name: displayName,
          email: emailAddr,
          phone: cleanPhone,
          address: cleanAddress,
          hasPassword: true
        }).catch(() => {});
      }

      localStorage.setItem("service_map_current_user", JSON.stringify(googleUserRecord));
      setCurrentUser(googleUserRecord);
      await establishCustomerSession({
        email: emailAddr,
        name: displayName,
        clientId: user.uid || emailAddr
      });
      if (cleanPhone) setBookingPhone(cleanPhone);

      setPendingGoogleUser(null);
      setPendingGooglePassword("");
      setPendingGooglePhone("");
      setAuthError("");
      triggerLoggedInPopup();
      setIsSigningUp(false);

      if (triggerBookingAfter) {
        setShowBookingAuthModal(false);
        setTimeout(() => {
          const fakeEvent = { preventDefault: () => {} } as FormEvent;
          processBooking(fakeEvent, googleUserRecord);
        }, 120);
      }
    } catch (err) {
      console.error(err);
      setIsSigningUp(false);
      setAuthError("Could not finish Google sign-up. Please try again.");
    }
  };

  // Manual Email & Password Registration
  const handleManualRegister = async (e: FormEvent, triggerBookingAfter: boolean = false) => {
    e.preventDefault();
    setAuthError("");
    setForgotPasswordNotice(null);

    const cleanName = sanitizeClientString(manualName.trim());
    const cleanEmail = sanitizeClientString(manualEmail.trim().toLowerCase());
    const pw = manualPassword;
    const cleanPhone = sanitizeClientString(manualPhone.trim());
    const cleanAddress = sanitizeClientString(manualAddress.trim());

    if (!cleanName || cleanName.length < 2) {
      setAuthError("Full name must be at least 2 characters.");
      return;
    }
    if (cleanName.length > 80 || cleanEmail.length > 128 || pw.length > 100) {
      setAuthError("Inputs exceed allowed length limits.");
      return;
    }
    if (!cleanEmail || !validateClientEmail(cleanEmail)) {
      setAuthError("Please enter a valid email address.");
      reportSecurityEvent("ServiceMapPage::ManualRegister", `Blocked invalid email: ${cleanEmail.slice(0, 40)}`);
      return;
    }
    if (!pw || pw.length < 6) {
      setAuthError("Password must be at least 6 characters.");
      return;
    }
    if (cleanPhone && !validateClientPhone(cleanPhone)) {
      setAuthError("Please enter a valid phone number.");
      return;
    }

    const accounts = getStoredClientAccounts();
    if (accounts.some((a) => String(a.email || "").trim().toLowerCase() === cleanEmail)) {
      setAuthError("An account with this email already exists. Switch to Log In instead.");
      return;
    }

    setIsSigningUp(true);
    const fbReg = await registerWithFirebaseAccount(cleanEmail, pw);
    if (!fbReg.user) {
      setIsSigningUp(false);
      setAuthError(fbReg.error || "Unable to create customer account.");
      return;
    }

    const userRecord = {
      uid: fbReg.user.uid,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      address: cleanAddress,
      authProvider: "email"
    };

    try {
      accounts.push({ ...userRecord, hasPassword: true });
      localStorage.setItem("service_map_client_accounts", JSON.stringify(accounts));
      localStorage.setItem("service_map_current_user", JSON.stringify(userRecord));
    } catch (err) {
      console.error(err);
    }

    await saveClientProfile(fbReg.user.uid, {
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      address: cleanAddress,
      hasPassword: true
    }).catch(() => {});

    setCurrentUser(userRecord);
    await establishCustomerSession({
      email: cleanEmail,
      name: cleanName,
      clientId: fbReg.user.uid
    });
    if (cleanPhone) setBookingPhone(cleanPhone);
    if (cleanAddress) {
      setBookingAddress(cleanAddress);
      void geocodeAddress(cleanAddress, userLocation).then((geo) => {
        if (geo.best) {
          applyVerifiedCustomerLocation(geo.best);
        }
      });
    }

    setIsSigningUp(false);
    setManualPassword("");
    setAuthError("");
    triggerLoggedInPopup();

    if (triggerBookingAfter) {
      setShowBookingAuthModal(false);
      setTimeout(() => {
        const fakeEvent = { preventDefault: () => {} } as FormEvent;
        processBooking(fakeEvent, userRecord);
      }, 120);
    }
  };

  // Manual Email & Password Login
  const handleManualLogin = async (e: FormEvent, triggerBookingAfter: boolean = false) => {
    e.preventDefault();
    setAuthError("");
    setForgotPasswordNotice(null);

    const cleanEmail = sanitizeClientString(manualEmail.trim().toLowerCase());
    const pw = manualPassword;

    if (!cleanEmail || !pw) {
      setAuthError("Please enter your email and password.");
      return;
    }
    if (!validateClientEmail(cleanEmail)) {
      setAuthError("Please enter a valid email address.");
      return;
    }

    setIsSigningUp(true);
    let fbSignIn = await signInWithFirebaseAccount(cleanEmail, pw);
    const accounts = getStoredClientAccounts();
    const found = accounts.find((a) => String(a.email || "").trim().toLowerCase() === cleanEmail);

    if (!fbSignIn.user && found?.password && (fbSignIn.code === "auth/user-not-found" || fbSignIn.code === "auth/invalid-credential")) {
      const legacyValid = await verifyPasswordClient(pw, found.password);
      if (legacyValid) {
        const upgraded = await registerWithFirebaseAccount(cleanEmail, pw);
        if (upgraded.user) {
          fbSignIn = { user: upgraded.user };
        }
      }
    }

    if (!fbSignIn.user) {
      setIsSigningUp(false);
      setAuthError(fbSignIn.error || "Incorrect email or password.");
      return;
    }

    const existingProfile = await getClientProfile(fbSignIn.user.uid).catch(() => null);
    const matchedUser = {
      uid: fbSignIn.user.uid,
      name: existingProfile?.name || found?.name || fbSignIn.user.displayName || cleanEmail.split("@")[0],
      email: cleanEmail,
      phone: existingProfile?.phone || found?.phone || "",
      address: existingProfile?.address || found?.address || "",
      photoURL: fbSignIn.user.photoURL || found?.photoURL || "",
      authProvider: found?.authProvider || "email"
    };

    try {
      const nextAccounts = accounts.filter((a) => String(a.email || "").trim().toLowerCase() !== cleanEmail);
      nextAccounts.push({ ...matchedUser, hasPassword: true });
      localStorage.setItem("service_map_client_accounts", JSON.stringify(nextAccounts));
      localStorage.setItem("service_map_current_user", JSON.stringify(matchedUser));
    } catch (err) {
      console.error(err);
    }

    await saveClientProfile(fbSignIn.user.uid, {
      name: matchedUser.name,
      email: matchedUser.email,
      phone: matchedUser.phone,
      address: matchedUser.address,
      hasPassword: true
    }).catch(() => {});

    setCurrentUser(matchedUser);
    await establishCustomerSession({
      email: matchedUser.email,
      name: matchedUser.name,
      clientId: matchedUser.uid
    });
    if (matchedUser.phone) setBookingPhone(matchedUser.phone);
    if (matchedUser.address) {
      setBookingAddress(matchedUser.address);
      void geocodeAddress(matchedUser.address, userLocation).then((geo) => {
        if (geo.best) {
          applyVerifiedCustomerLocation(geo.best);
        }
      });
    }

    setIsSigningUp(false);
    setManualPassword("");
    setAuthError("");
    triggerLoggedInPopup();

    if (triggerBookingAfter) {
      setShowBookingAuthModal(false);
      setTimeout(() => {
        const fakeEvent = { preventDefault: () => {} } as FormEvent;
        processBooking(fakeEvent, matchedUser);
      }, 120);
    }
  };

  const handleForgotPassword = async () => {
    setAuthError("");
    setForgotPasswordNotice(null);
    const cleanEmail = manualEmail.trim().toLowerCase();
    if (!cleanEmail || !validateClientEmail(cleanEmail)) {
      setAuthError("Enter your email address first so we can send a password reset link.");
      return;
    }
    const result = await resetPasswordWithFirebase(cleanEmail);
    if (result.sent) {
      setForgotPasswordNotice(`Password reset link sent to ${cleanEmail}. Check your inbox.`);
    } else {
      setForgotPasswordNotice(
        result.error || "Password recovery emails require a Firebase Email/Password account. You can also sign in with Google."
      );
    }
  };


  // On mobile view, once the user registers or logs in, close activeTab drawer/panels/modals so they see the map directly
  useEffect(() => {
    if (currentUser && window.innerWidth < 768) {
      if (activeTab === "profile") {
        setActiveTab(null);
      }
      setShowBookingAuthModal(false);
    }
  }, [currentUser]);

  // User custom locations state
  interface UserLocationItem {
    id: string;
    name: string;
    lat: number;
    lng: number;
    address: string;
    placeId?: string;
    suburb?: string;
    city?: string;
    postalCode?: string;
    updatedAt?: string;
  }

  const [userLocations, setUserLocations] = useState<UserLocationItem[]>(() => {
    try {
      const saved = localStorage.getItem("service_map_user_locations");
      if (saved) {
        const parsed: UserLocationItem[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter((loc) => isValidCoordinate(loc.lat, loc.lng));
          if (valid.length > 0) return valid;
        }
      }
    } catch (e) {
      console.error(e);
    }
    return [
      {
        id: "default",
        name: "Scottsville House",
        lat: -29.6152,
        lng: 30.4024,
        address: "32 Epworth School Rd, Scottsville, PMB",
        suburb: "Scottsville",
        city: "Pietermaritzburg",
        postalCode: "3201"
      }
    ];
  });

  const [activeLocationId, setActiveLocationId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("service_map_active_location_id");
      if (saved) return saved;
    } catch (e) {
      console.error(e);
    }
    return "default";
  });

  const [newLocationName, setNewLocationName] = useState("");
  const [newLocationAddress, setNewLocationAddress] = useState("");
  const [newLocationLat, setNewLocationLat] = useState("");
  const [newLocationLng, setNewLocationLng] = useState("");

  const userLocation = userLocations.find(l => l.id === activeLocationId) || userLocations[0] || { id: "default", name: "Scottsville House", lat: -29.6152, lng: 30.4024, address: "32 Epworth School Rd, Scottsville, PMB" };

  const customerBookings = useMemo(() => {
    return bookings
      .filter((b) => {
        if (!currentUser) return false;
        if (currentUser.authProvider === "guest") {
          return guestBookingIds.includes(b.id);
        }
        const userEmail = String(currentUser.email || "").trim().toLowerCase();
        const userUid = String(currentUser.uid || "").trim();
        if (userUid && b.clientId === userUid) return true;
        if (
          userEmail &&
          (b.clientId?.toLowerCase() === userEmail || b.clientEmail?.toLowerCase() === userEmail)
        ) {
          return true;
        }
        return guestBookingIds.includes(b.id);
      })
      .sort(compareBookingsNewestFirst);
  }, [bookings, currentUser, guestBookingIds]);

  const hiddenBookingsStorageKey = useMemo(() => {
    const key = String(currentUser?.uid || currentUser?.email || "guest")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_");
    return `urbandash_hidden_booking_ids_${key}`;
  }, [currentUser?.uid, currentUser?.email]);

  const [hiddenBookingIds, setHiddenBookingIds] = useState<string[]>([]);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(hiddenBookingsStorageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      setHiddenBookingIds(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
    } catch {
      setHiddenBookingIds([]);
    }
    setConfirmClearHistory(false);
  }, [hiddenBookingsStorageKey]);

  const isPastBooking = (b: Booking, nowMs: number = currentNowMs): boolean => {
    if (b.status === "completed" || b.status === "cancelled" || b.status === "declined") {
      return true;
    }
    const scheduledMs =
      typeof b.scheduledAtMs === "number" && Number.isFinite(b.scheduledAtMs) && b.scheduledAtMs > 0
        ? b.scheduledAtMs
        : b.scheduledAt && !Number.isNaN(Date.parse(b.scheduledAt))
          ? Date.parse(b.scheduledAt)
          : 0;
    return scheduledMs > 0 && scheduledMs < nowMs;
  };

  const visibleCustomerBookings = useMemo(() => {
    if (hiddenBookingIds.length === 0) return customerBookings;
    const hiddenSet = new Set(hiddenBookingIds);
    return customerBookings.filter((b) => !(isPastBooking(b, currentNowMs) && hiddenSet.has(b.id)));
  }, [customerBookings, hiddenBookingIds, currentNowMs]);

  const removableHistoryBookings = useMemo(
    () => visibleCustomerBookings.filter((b) => isPastBooking(b, currentNowMs)),
    [visibleCustomerBookings, currentNowMs]
  );

  const handleRemoveBookingFromHistory = (bookingId: string) => {
    setHiddenBookingIds((prev) => {
      if (prev.includes(bookingId)) return prev;
      const next = [...prev, bookingId];
      try {
        localStorage.setItem(hiddenBookingsStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      if (currentUser?.uid && !String(currentUser.uid).startsWith("guest-")) {
        void saveClientHiddenBookings(currentUser.uid, next).catch(() => {});
      }
      return next;
    });
  };

  const handleClearBookingHistory = () => {
    const idsToHide = removableHistoryBookings.map((b) => b.id);
    if (idsToHide.length === 0) {
      setConfirmClearHistory(false);
      return;
    }
    setHiddenBookingIds((prev) => {
      const next = Array.from(new Set([...prev, ...idsToHide]));
      try {
        localStorage.setItem(hiddenBookingsStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      if (currentUser?.uid && !String(currentUser.uid).startsWith("guest-")) {
        void saveClientHiddenBookings(currentUser.uid, next).catch(() => {});
      }
      return next;
    });
    setConfirmClearHistory(false);
  };

  const getProviderConversationKey = (providerId?: string, providerName?: string) => {
    if (providerId && String(providerId).trim()) return String(providerId).trim();
    return String(providerName || "provider").trim().toLowerCase();
  };

  const businessConversations = useMemo(() => {
    if (!currentUser) return [];
    const groups = new Map<
      string,
      {
        providerKey: string;
        providerId?: string;
        providerName: string;
        providerAvatarUrl?: string;
        bookings: Booking[];
        latestBooking: Booking;
        visibleMessages: ChatMessage[];
        lastActivityMs: number;
      }
    >();

    for (const b of customerBookings) {
      const providerKey = getProviderConversationKey(b.providerId, b.providerName);
      const matchedProv = allProviders.find(
        (p) => (b.providerId && p.id === b.providerId) || p.name.toLowerCase() === b.providerName.toLowerCase()
      );
      const resolvedName = matchedProv?.name || b.providerName || "Service Provider";
      const avatarUrl = matchedProv?.logoUrl || matchedProv?.profileImageUrl;
      const existing = groups.get(providerKey);
      if (existing) {
        existing.bookings.push(b);
      } else {
        groups.set(providerKey, {
          providerKey,
          providerId: b.providerId || matchedProv?.id,
          providerName: resolvedName,
          providerAvatarUrl: avatarUrl,
          bookings: [b],
          latestBooking: b,
          visibleMessages: [],
          lastActivityMs: 0
        });
      }
    }

    const list = Array.from(groups.values()).map((grp) => {
      const sortedBookings = [...grp.bookings].sort(compareBookingsNewestFirst);
      const bookingIdSet = new Set(sortedBookings.map((b) => b.id));
      const cutoffMs = deletedConversations[grp.providerKey] || 0;
      const userEmailLower = String(currentUser?.email || "").trim().toLowerCase();
      const userUid = String(currentUser?.uid || "").trim();

      const dedupedById = new Map<string, ChatMessage>();
      for (const m of chatMessages) {
        const matchesBooking = bookingIdSet.has(m.bookingId);
        const matchesProviderAndClient =
          Boolean(grp.providerId && m.providerId && m.providerId === grp.providerId) &&
          (!m.clientId ||
            (userUid && m.clientId === userUid) ||
            (userEmailLower && m.clientId.toLowerCase() === userEmailLower));
        if (!matchesBooking && !matchesProviderAndClient) continue;
        const msgMs = getChatMsgMs(m);
        if (cutoffMs > 0 && msgMs <= cutoffMs) continue;
        dedupedById.set(m.id, m);
      }

      const visibleMessages = Array.from(dedupedById.values()).sort(
        (a, b) => getChatMsgMs(a) - getChatMsgMs(b)
      );
      const lastMsgMs =
        visibleMessages.length > 0 ? getChatMsgMs(visibleMessages[visibleMessages.length - 1]) : 0;
      const latestBookingCreated = sortedBookings[0]?.createdAt
        ? Date.parse(sortedBookings[0].createdAt) || 0
        : 0;
      const lastActivityMs = Math.max(lastMsgMs, latestBookingCreated);

      return {
        ...grp,
        bookings: sortedBookings,
        latestBooking: sortedBookings[0],
        visibleMessages,
        lastActivityMs
      };
    });

    return list.sort((a, b) => b.lastActivityMs - a.lastActivityMs);
  }, [customerBookings, allProviders, chatMessages, deletedConversations, currentUser]);

  const visibleBusinessConversations = useMemo(() => {
    return businessConversations.filter((conv) => {
      const cutoffMs = deletedConversations[conv.providerKey] || 0;
      if (cutoffMs > 0 && conv.visibleMessages.length === 0) {
        return conv.providerKey === activeChatProviderKey && chatModelOpen;
      }
      return true;
    });
  }, [businessConversations, deletedConversations, activeChatProviderKey, chatModelOpen]);

  const openBusinessConversation = (providerId?: string, providerName?: string, preferredBookingId?: string) => {
    const targetKey = getProviderConversationKey(providerId, providerName);
    const matching = businessConversations.find((c) => c.providerKey === targetKey);
    const fallbackBookingId =
      preferredBookingId ||
      matching?.latestBooking?.id ||
      customerBookings[0]?.id ||
      null;
    setActiveChatProviderKey(targetKey);
    setChatBookingId(fallbackBookingId);
    setConfirmDeleteProviderKey(null);
    setShowClientChatArrangement(false);
    setChatModelOpen(true);
  };

  const handleDeleteBusinessConversation = async (providerKey: string) => {
    const targetConv = businessConversations.find((c) => c.providerKey === providerKey);
    const bookingIds = (targetConv?.bookings || []).map((b) => b.id).filter(Boolean);
    const bookingIdSet = new Set(bookingIds);
    const userEmailLower = String(currentUser?.email || "").trim().toLowerCase();
    const userUid = String(currentUser?.uid || "").trim();

    const matchesTargetConv = (m: ChatMessage): boolean => {
      if (bookingIdSet.has(m.bookingId)) return true;
      if (targetConv?.providerId && m.providerId === targetConv.providerId) {
        if (!m.clientId) return true;
        if (userUid && m.clientId === userUid) return true;
        if (userEmailLower && m.clientId.toLowerCase() === userEmailLower) return true;
      }
      return false;
    };

    const msgsToDelete = chatMessages.filter(matchesTargetConv);
    const msgIdsToDelete = msgsToDelete.map((m) => m.id).filter(Boolean);
    msgIdsToDelete.forEach((id) => deletedMessageIdsRef.current.add(id));

    const maxMsgMs = msgsToDelete.reduce((acc, m) => Math.max(acc, getChatMsgMs(m)), 0);
    const cutoffMs = Math.max(Date.now(), maxMsgMs);
    const nextDeleted = {
      ...deletedConversations,
      [providerKey]: cutoffMs
    };
    setDeletedConversations(nextDeleted);
    setConfirmDeleteProviderKey(null);

    // Immediately remove conversation messages from React state and localStorage cache
    setChatMessages((prev) => {
      const next = prev.filter((m) => !matchesTargetConv(m) && !deletedMessageIdsRef.current.has(m.id));
      try {
        localStorage.setItem("service_map_chat_messages", JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });

    try {
      const rawCached = localStorage.getItem("service_map_chat_messages");
      if (rawCached) {
        const parsed: ChatMessage[] = JSON.parse(rawCached);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(
            (m) => !matchesTargetConv(m) && !deletedMessageIdsRef.current.has(m.id)
          );
          localStorage.setItem("service_map_chat_messages", JSON.stringify(cleaned));
        }
      }
    } catch {
      // Ignore storage error
    }

    try {
      localStorage.setItem(getDeletedConversationsStorageKey(currentUser), JSON.stringify(nextDeleted));
    } catch {
      // Ignore storage error
    }
    if (currentUser?.uid) {
      void saveClientDeletedConversations(currentUser.uid, nextDeleted, {
        name: currentUser.name,
        email: currentUser.email,
        phone: currentUser.phone,
        address: currentUser.address
      }).catch(() => {});
    }

    const remaining = businessConversations.filter((c) => {
      if (c.providerKey === providerKey) return false;
      const cCutoff = nextDeleted[c.providerKey] || 0;
      return cCutoff === 0 || c.visibleMessages.length > 0;
    });
    if (remaining.length > 0) {
      setActiveChatProviderKey(remaining[0].providerKey);
      setChatBookingId(remaining[0].latestBooking.id);
    } else {
      setActiveChatProviderKey(null);
      setChatBookingId(null);
      setChatModelOpen(false);
    }

    const guestClientId =
      currentUser?.authProvider === "guest" &&
      typeof currentUser?.uid === "string" &&
      currentUser.uid.startsWith("guest-")
        ? currentUser.uid
        : undefined;

    await deleteChatMessagesFromFirestore({
      role: "customer",
      providerId: targetConv?.providerId,
      clientId: currentUser?.uid || guestClientId,
      bookingIds,
      messageIds: msgIdsToDelete
    }).catch(() => {});
  };

  const localizedProviders = useMemo(() => {
    return allProviders
      .filter((p) => isBusinessSubscriptionActive(p) && isValidCoordinate(p.lat, p.lng))
      .map((p) => {
        const trustStats = computeProviderTrustStats(p, reviews);

        return {
          ...p,
          lat: p.lat,
          lng: p.lng,
          rating: trustStats.averageRating,
          reviewsCount: trustStats.totalCount
        };
      });
  }, [allProviders, reviews]);

  // Compute actual road driving distances & ETAs via Google Routes API when customer or provider location changes
  useEffect(() => {
    const validProviders = allProviders.filter((p) => isBusinessSubscriptionActive(p));

    if (!isValidCoordinate(userLocation.lat, userLocation.lng) || validProviders.length === 0) {
      setRouteDistancesByProviderId({});
      setIsCalculatingRoutes(false);
      return;
    }

    let cancelled = false;
    setIsCalculatingRoutes(true);
    setRoutesError(null);

    computeRouteMatrix(
      { lat: userLocation.lat, lng: userLocation.lng },
      validProviders.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng }))
    )
      .then((res) => {
        if (cancelled) return;
        const map: Record<string, RouteDistanceResult> = {};
        for (const item of res.results) {
          map[item.id] = item;
        }
        setRouteDistancesByProviderId(map);
        if (res.status !== "OK" && res.error) {
          setRoutesError(res.error);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setRoutesError("Driving distance service temporarily unavailable.");
      })
      .finally(() => {
        if (!cancelled) setIsCalculatingRoutes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [allProviders, userLocation.lat, userLocation.lng]);

  // Compute road driving distance & ETA for customer's tracked bookings
  useEffect(() => {
    if (activeTab !== "bookings" || customerBookings.length === 0) return;

    const groups = new Map<
      string,
      { origin: { lat: number; lng: number }; destinations: Array<{ id: string; lat: number; lng: number }> }
    >();
    const missingResults: Record<string, RouteDistanceResult> = {};

    for (const b of customerBookings) {
      const prov = allProviders.find((p) => p.id === b.providerId || p.name === b.providerName);
      const cLat = isValidCoordinate(b.clientLat, b.clientLng) ? (b.clientLat as number) : userLocation.lat;
      const cLng = isValidCoordinate(b.clientLat, b.clientLng) ? (b.clientLng as number) : userLocation.lng;
      const pLat = prov && isValidCoordinate(prov.lat, prov.lng) ? prov.lat : b.providerLat;
      const pLng = prov && isValidCoordinate(prov.lat, prov.lng) ? prov.lng : b.providerLng;

      if (!isValidCoordinate(cLat, cLng) || !isValidCoordinate(pLat, pLng)) {
        missingResults[b.id] = {
          id: b.id,
          available: false,
          condition: "MISSING_COORDINATES",
          error: "Driving distance unavailable"
        };
        continue;
      }

      const originKey = `${cLat.toFixed(5)},${cLng.toFixed(5)}`;
      const existing = groups.get(originKey);
      if (existing) {
        existing.destinations.push({ id: b.id, lat: pLat as number, lng: pLng as number });
      } else {
        groups.set(originKey, {
          origin: { lat: cLat, lng: cLng },
          destinations: [{ id: b.id, lat: pLat as number, lng: pLng as number }]
        });
      }
    }

    if (groups.size === 0) {
      setBookingRoutesById(missingResults);
      return;
    }

    let cancelled = false;
    setIsCalculatingBookingRoutes(true);

    Promise.all(
      Array.from(groups.values()).map((g) => computeRouteMatrix(g.origin, g.destinations))
    )
      .then((responses) => {
        if (cancelled) return;
        const merged: Record<string, RouteDistanceResult> = { ...missingResults };
        for (const r of responses) {
          for (const item of r.results) {
            merged[item.id] = item;
          }
        }
        setBookingRoutesById(merged);
      })
      .finally(() => {
        if (!cancelled) setIsCalculatingBookingRoutes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, customerBookings, allProviders, userLocation.lat, userLocation.lng]);

  // Live GPS tracking camera auto-panner
  useEffect(() => {
    if (!autoPanTracking) return;
    
    // Find booking we are currently tracking
    const trackedBooking = bookings.find(b => b.id === activeTrackingBookingId) || bookings.find(b => b.status === "en_route" || b.status === "accepted" || b.status === "pending" || b.status === "in_progress");
    if (!trackedBooking) return;

    // Look up live provider coordinate
    const p = localizedProviders.find(prov => prov.name === trackedBooking.providerName);
    if (p) {
      centerOnCoord(p.lat, p.lng);
    }
  }, [bookings, activeTrackingBookingId, autoPanTracking, localizedProviders]);

  useEffect(() => {
    try {
      localStorage.setItem("service_map_user_locations", JSON.stringify(userLocations));
    } catch (e) {
      console.error(e);
    }
  }, [userLocations]);

  useEffect(() => {
    try {
      localStorage.setItem("service_map_active_location_id", activeLocationId);
    } catch (e) {
      console.error(e);
    }
  }, [activeLocationId]);

  useEffect(() => {
    if (userLocation) {
      setBookingAddress(userLocation.address);
    }
  }, [activeLocationId]);

  // Convert lat, lng to SVG canvas coordinate (approximate projection)
  const getSvgCoords = (lat: number, lng: number) => {
    const centerLat = userLocation.lat;
    const centerLng = userLocation.lng;
    const scaleX = 11800;
    const scaleY = -15000;
    const x = 780 + (lng - centerLng) * scaleX;
    const y = 460 + (lat - centerLat) * scaleY;
    return { x, y };
  };

  const applyVerifiedCustomerLocation = (
    locData: {
      address?: string;
      formattedAddress?: string;
      lat: number;
      lng: number;
      name?: string;
      placeId?: string;
      suburb?: string;
      city?: string;
      postalCode?: string;
      updatedAt?: string;
    },
    options?: { updateSearchBar?: boolean; targetZoom?: number; skipCenter?: boolean; skipProviderRefresh?: boolean; fromGps?: boolean }
  ) => {
    if (!isValidCoordinate(locData.lat, locData.lng)) return;
    hasUserOrGpsLocationRef.current = true;
    if (!options?.fromGps) {
      gpsRequestSeqRef.current += 1;
    }
    const resolvedAddr = (
      locData.address ||
      locData.formattedAddress ||
      `${locData.lat.toFixed(5)}, ${locData.lng.toFixed(5)}`
    ).trim();
    const nowIso = locData.updatedAt || new Date().toISOString();
    const detectedSuburb =
      locData.suburb ||
      detectSuburbFromAddress(resolvedAddr, { suburb: locData.suburb, city: locData.city }) ||
      undefined;
    const labelName =
      locData.name ||
      detectedSuburb ||
      resolvedAddr.split(",")[0]?.trim() ||
      userLocation.name;

    setBookingAddress(resolvedAddr);
    if (options?.updateSearchBar) {
      setSearchVal(resolvedAddr);
    }
    setLocationSearchError(null);
    setPendingPinLocation(null);

    setUserLocations((prev) => {
      let updated = false;
      const mapped = prev.map((loc) => {
        if (loc.id === activeLocationId || (activeLocationId === "default" && loc.id === "default")) {
          updated = true;
          return {
            ...loc,
            name: labelName,
            address: resolvedAddr,
            lat: locData.lat,
            lng: locData.lng,
            placeId: locData.placeId,
            suburb: detectedSuburb,
            city: locData.city,
            postalCode: locData.postalCode,
            updatedAt: nowIso
          };
        }
        return loc;
      });
      if (!updated && mapped.length > 0) {
        mapped[0] = {
          ...mapped[0],
          name: labelName,
          address: resolvedAddr,
          lat: locData.lat,
          lng: locData.lng,
          placeId: locData.placeId,
          suburb: detectedSuburb,
          city: locData.city,
          postalCode: locData.postalCode,
          updatedAt: nowIso
        };
      }
      return mapped;
    });

    setCurrentUser((prevUser: any) => {
      if (!prevUser) return prevUser;
      const nextUser = {
        ...prevUser,
        address: resolvedAddr,
        lat: locData.lat,
        lng: locData.lng,
        placeId: locData.placeId,
        suburb: detectedSuburb,
        city: locData.city,
        postalCode: locData.postalCode,
        updatedAt: nowIso
      };
      try {
        localStorage.setItem("service_map_current_user", JSON.stringify(nextUser));
      } catch (e) {
        console.error(e);
      }
      return nextUser;
    });

    if (currentUser?.uid) {
      void saveClientLocationToFirestore(
        currentUser.uid,
        {
          address: resolvedAddr,
          lat: locData.lat,
          lng: locData.lng,
          placeId: locData.placeId,
          suburb: detectedSuburb,
          city: locData.city,
          postalCode: locData.postalCode,
          updatedAt: nowIso
        },
        {
          name: currentUser.name,
          email: currentUser.email,
          phone: currentUser.phone
        }
      ).catch(() => false);
    }

    if (!options?.skipCenter) {
      centerOnCoord(locData.lat, locData.lng, options?.targetZoom ?? 15.5);
    }

    if (!options?.skipProviderRefresh) {
      // Refresh provider directory when moving to a new customer coordinate
      getProvidersFromFirestore()
        .then((remote) => {
          if (remote.length > 0) {
            setAllProviders((prev) => {
              const seen = new Set<string>();
              return [...remote, ...prev].filter((p) => {
                if (seen.has(p.id)) return false;
                seen.add(p.id);
                return true;
              });
            });
          }
        })
        .catch(() => {});
    }
  };

  const handleAddLocationSubmit = async () => {
    setLocationSearchError(null);
    const typedName = newLocationName.trim();
    const typedAddress = newLocationAddress.trim();
    let lat = parseFloat(newLocationLat);
    let lng = parseFloat(newLocationLng);
    let placeMeta: {
      address: string;
      placeId?: string;
      suburb?: string;
      city?: string;
      postalCode?: string;
    } = { address: typedAddress };

    if (!isValidCoordinate(lat, lng)) {
      if (!typedAddress) {
        setLocationSearchError("Please enter a valid street address or select a suggested location.");
        return;
      }
      const geo = await geocodeAddress(typedAddress, userLocation);
      if (!geo.best || !isValidCoordinate(geo.best.lat, geo.best.lng)) {
        setLocationSearchError(geo.error || `Could not verify coordinates for "${typedAddress}".`);
        return;
      }
      lat = geo.best.lat;
      lng = geo.best.lng;
      placeMeta = {
        address: geo.best.formattedAddress,
        placeId: geo.best.placeId,
        suburb: geo.best.suburb,
        city: geo.best.city,
        postalCode: geo.best.postalCode
      };
    }

    const finalAddress = placeMeta.address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    const nowIso = new Date().toISOString();
    const detectedSuburb =
      placeMeta.suburb ||
      detectSuburbFromAddress(finalAddress, { suburb: placeMeta.suburb, city: placeMeta.city }) ||
      undefined;
    const finalName = typedName || detectedSuburb || finalAddress.split(",")[0]?.trim() || "Saved Location";

    const newLoc: UserLocationItem = {
      id: `custom-${Date.now()}`,
      name: finalName,
      address: finalAddress,
      lat,
      lng,
      placeId: placeMeta.placeId,
      suburb: detectedSuburb,
      city: placeMeta.city,
      postalCode: placeMeta.postalCode,
      updatedAt: nowIso
    };

    hasUserOrGpsLocationRef.current = true;
    gpsRequestSeqRef.current += 1;
    setUserLocations((prev) => [...prev, newLoc]);
    setActiveLocationId(newLoc.id);
    setBookingAddress(finalAddress);
    setLocationSearchError(null);
    setPendingPinLocation(null);
    centerOnCoord(lat, lng, 16);

    if (currentUser?.uid) {
      void saveClientLocationToFirestore(
        currentUser.uid,
        {
          address: finalAddress,
          lat,
          lng,
          placeId: placeMeta.placeId,
          suburb: detectedSuburb,
          city: placeMeta.city,
          postalCode: placeMeta.postalCode,
          updatedAt: nowIso
        },
        {
          name: currentUser.name,
          email: currentUser.email,
          phone: currentUser.phone
        }
      ).catch(() => false);
    }

    // Clear fields
    setNewLocationName("");
    setNewLocationAddress("");
    setNewLocationLat("");
    setNewLocationLng("");
  };

  const requestCurrentGpsLocation = (options?: {
    updateSavedLocationForm?: boolean;
    source?: "auto" | "manual";
    isCancelled?: () => boolean;
  }) => {
    const source = options?.source ?? "manual";
    if (source === "manual" && isLocatingGps) return;
    if (source === "manual") {
      setLocationSearchError(null);
    }
    setAutoPanTracking(false);
    const requestSeq = ++gpsRequestSeqRef.current;

    if (typeof window !== "undefined" && window.isSecureContext === false) {
      setLocationSearchError("Location detection requires a secure HTTPS connection.");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      if (source === "manual") {
        setLocationSearchError("GPS location detection is not supported in this browser.");
      }
      return;
    }

    setIsLocatingGps(true);

    // Trigger navigator.geolocation synchronously inside the current call stack
    // so iPhone Safari and Android Chrome display the native permission prompt cleanly.
    detectCurrentBrowserLocation()
      .then(async (gps) => {
        if (options?.isCancelled?.() || requestSeq !== gpsRequestSeqRef.current) return;

        try {
          localStorage.removeItem(GEO_PERMISSION_DENIED_KEY);
        } catch {
          // Ignore storage error
        }

        const { lat, lng } = gps;
        const coordLabel = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

        if (options?.updateSavedLocationForm) {
          setNewLocationLat(lat.toFixed(6));
          setNewLocationLng(lng.toFixed(6));
          setNewLocationAddress(coordLabel);
        }

        // Immediately center the map and move the current-location marker on GPS fix
        applyVerifiedCustomerLocation(
          {
            address: coordLabel,
            lat,
            lng,
            name: "Current Location"
          },
          { targetZoom: 16, fromGps: true }
        );
        setIsLocatingGps(false);

        // Enrich with street address asynchronously without blocking GPS centering
        const rev = await reverseGeocodeCoords(lat, lng).catch(() => null);
        if (options?.isCancelled?.() || requestSeq !== gpsRequestSeqRef.current) return;

        if (rev && rev.status === "OK") {
          const resolvedAddress = rev.formattedAddress || coordLabel;
          if (options?.updateSavedLocationForm) {
            setNewLocationAddress(resolvedAddress);
          }
          applyVerifiedCustomerLocation(
            {
              address: resolvedAddress,
              lat,
              lng,
              name: rev.shortName || rev.suburb || rev.city || "Current Location",
              placeId: rev.placeId,
              suburb: rev.suburb,
              city: rev.city,
              postalCode: rev.postalCode
            },
            { skipCenter: true, skipProviderRefresh: true, fromGps: true }
          );
        }
      })
      .catch((err: unknown) => {
        if (options?.isCancelled?.() || requestSeq !== gpsRequestSeqRef.current) return;
        setIsLocatingGps(false);

        if (err instanceof BrowserLocationError && err.code === "PERMISSION_DENIED") {
          try {
            localStorage.setItem(GEO_PERMISSION_DENIED_KEY, "1");
          } catch {
            // Ignore storage error
          }
          if (source === "manual") {
            setLocationSearchError(err.message);
          } else {
            // Non-blocking fallback notice on initial denial while manual search stays active
            setLocationSearchError(
              "Location access was declined. Search or enter your address above to find providers near you."
            );
          }
          return;
        }

        if (
          err instanceof BrowserLocationError &&
          (err.code === "POSITION_UNAVAILABLE" || err.code === "TIMEOUT")
        ) {
          setLocationSearchError(
            "Location services appear to be disabled. Please enable Location Services in your device settings, or enter your address above."
          );
          return;
        }

        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Unable to access your device GPS location. Enable Location Services or enter your address above.";
        setLocationSearchError(msg);
      });
  };

  // Automatically request fresh high-accuracy browser geolocation when the map view opens
  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;

    const triggerAutoGeolocation = async () => {
      if (typeof window !== "undefined" && window.isSecureContext === false) {
        return;
      }
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        return;
      }

      let storedDenied = false;
      try {
        storedDenied = localStorage.getItem(GEO_PERMISSION_DENIED_KEY) === "1";
      } catch {
        storedDenied = false;
      }

      if (storedDenied) {
        const permState = await getGeolocationPermissionState();
        if (cancelled) return;
        if (permState === "denied" || permState === "unsupported") {
          // User previously denied permission; do not repeatedly prompt and keep manual address search ready.
          return;
        }
        try {
          localStorage.removeItem(GEO_PERMISSION_DENIED_KEY);
        } catch {
          // Ignore storage error
        }
      }

      requestCurrentGpsLocation({
        updateSavedLocationForm: false,
        source: "auto",
        isCancelled
      });
    };

    void triggerAutoGeolocation();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleUseCurrentGpsLocation = () => {
    requestCurrentGpsLocation({ updateSavedLocationForm: true, source: "manual" });
  };

  const handlePinDropOnMap = async (lat: number, lng: number) => {
    if (!isValidCoordinate(lat, lng)) return;
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    setIsResolvingPin(true);
    setLocationSearchError(null);
    const rev = await reverseGeocodeCoords(roundedLat, roundedLng);
    setIsResolvingPin(false);
    if (rev?.error && rev.status !== "OK" && rev.status !== "ZERO_RESULTS") {
      setLocationSearchError(rev.error);
    }
    const resolvedAddress = rev?.formattedAddress || `${roundedLat.toFixed(5)}, ${roundedLng.toFixed(5)}`;
    setPendingPinLocation({
      lat: roundedLat,
      lng: roundedLng,
      address: resolvedAddress,
      shortName: rev?.shortName || rev?.suburb || "Pinned Location",
      placeId: rev?.placeId,
      suburb: rev?.suburb,
      city: rev?.city,
      postalCode: rev?.postalCode,
      updatedAt: new Date().toISOString()
    });
  };

  const handleConfirmPendingPin = () => {
    if (!pendingPinLocation) return;
    applyVerifiedCustomerLocation(
      {
        address: pendingPinLocation.address,
        lat: pendingPinLocation.lat,
        lng: pendingPinLocation.lng,
        name: pendingPinLocation.shortName,
        placeId: pendingPinLocation.placeId,
        suburb: pendingPinLocation.suburb,
        city: pendingPinLocation.city,
        postalCode: pendingPinLocation.postalCode,
        updatedAt: pendingPinLocation.updatedAt
      },
      { updateSearchBar: true, targetZoom: 16 }
    );
  };

  const resolveAndApplyPlaceSuggestion = async (
    placeId: string,
    tokenRef: React.MutableRefObject<string>,
    onResolved: (resolved: {
      address: string;
      lat: number;
      lng: number;
      name: string;
      placeId?: string;
      suburb?: string;
      city?: string;
      postalCode?: string;
      updatedAt?: string;
    }) => void,
    fallbackSuggestion?: PlaceSuggestion
  ) => {
    setLocationSearchError(null);
    setIsSearchingLocation(true);
    const details = await getPlaceDetails(placeId, tokenRef.current, fallbackSuggestion);
    tokenRef.current = createPlacesSessionToken();
    setIsSearchingLocation(false);
    if (!details.place || !isValidCoordinate(details.place.lat, details.place.lng)) {
      setLocationSearchError(details.error || "Unable to verify coordinates for the selected location.");
      return;
    }
    onResolved({
      address: details.place.formattedAddress,
      lat: details.place.lat,
      lng: details.place.lng,
      name: details.place.name,
      placeId: details.place.placeId,
      suburb: details.place.suburb,
      city: details.place.city,
      postalCode: details.place.postalCode,
      updatedAt: details.place.updatedAt
    });
  };

  const handleCustomAddressInputChange = (val: string) => {
    setNewLocationAddress(val);
    setNewLocationLat("");
    setNewLocationLng("");
    setLocationSearchError(null);

    if (geocodeTimeoutRef.current) {
      clearTimeout(geocodeTimeoutRef.current);
    }

    if (val.trim().length >= 2) {
      geocodeTimeoutRef.current = setTimeout(async () => {
        const res = await autocompletePlaces(val.trim(), {
          bias: userLocation,
          sessionToken: customLocationSessionTokenRef.current
        });
        if (res.suggestions.length > 0) {
          setCustomLocationSuggestions(
            res.suggestions.map((suggestion) => ({ kind: "place", suggestion }))
          );
          setShowCustomSuggestions(true);
        } else if (res.error) {
          setLocationSearchError(res.error);
          setCustomLocationSuggestions([]);
          setShowCustomSuggestions(false);
        } else {
          setCustomLocationSuggestions([]);
          setShowCustomSuggestions(false);
        }
      }, 280);
    } else {
      setCustomLocationSuggestions([]);
      setShowCustomSuggestions(false);
    }
  };

  const handleCustomAddressInputFocus = () => {
    if (!newLocationAddress.trim()) {
      setCustomLocationSuggestions(SUGGESTABLE_PLACES.map((place) => ({ kind: "preset", place })));
      setShowCustomSuggestions(true);
    } else if (customLocationSuggestions.length > 0) {
      setShowCustomSuggestions(true);
    }
  };

  const handleSelectCustomSuggestion = async (option: LocationSuggestionOption) => {
    setShowCustomSuggestions(false);
    if (option.kind === "preset") {
      setNewLocationName(option.place.name);
      setNewLocationAddress(option.place.address);
      setNewLocationLat(option.place.lat.toFixed(6));
      setNewLocationLng(option.place.lng.toFixed(6));
      centerOnCoord(option.place.lat, option.place.lng, 16);
      return;
    }
    setNewLocationAddress(option.suggestion.fullText);
    await resolveAndApplyPlaceSuggestion(
      option.suggestion.placeId,
      customLocationSessionTokenRef,
      (resolved) => {
        setNewLocationName(resolved.name || resolved.suburb || "Saved Location");
        setNewLocationAddress(resolved.address);
        setNewLocationLat(resolved.lat.toFixed(6));
        setNewLocationLng(resolved.lng.toFixed(6));
        centerOnCoord(resolved.lat, resolved.lng, 16);
      },
      option.suggestion
    );
  };

  const handleProfileAddressInputChange = (val: string) => {
    setEditProfileAddress(val);
    if (geocodeTimeoutRef.current) {
      clearTimeout(geocodeTimeoutRef.current);
    }

    if (val.trim().length >= 2) {
      geocodeTimeoutRef.current = setTimeout(async () => {
        const res = await autocompletePlaces(val.trim(), {
          bias: userLocation,
          sessionToken: profileSessionTokenRef.current
        });
        if (res.suggestions.length > 0) {
          setProfileLocationSuggestions(
            res.suggestions.map((suggestion) => ({ kind: "place", suggestion }))
          );
          setShowProfileSuggestions(true);
        } else {
          if (res.error) setAuthError(res.error);
          setProfileLocationSuggestions([]);
          setShowProfileSuggestions(false);
        }
      }, 280);
    } else {
      setProfileLocationSuggestions([]);
      setShowProfileSuggestions(false);
    }
  };

  const handleProfileAddressInputFocus = () => {
    if (!editProfileAddress.trim()) {
      setProfileLocationSuggestions(SUGGESTABLE_PLACES.map((place) => ({ kind: "preset", place })));
      setShowProfileSuggestions(true);
    } else if (profileLocationSuggestions.length > 0) {
      setShowProfileSuggestions(true);
    }
  };

  const handleSelectProfileSuggestion = async (option: LocationSuggestionOption) => {
    setShowProfileSuggestions(false);
    if (option.kind === "preset") {
      setEditProfileAddress(option.place.address);
      applyVerifiedCustomerLocation(option.place);
      return;
    }
    setEditProfileAddress(option.suggestion.fullText);
    await resolveAndApplyPlaceSuggestion(
      option.suggestion.placeId,
      profileSessionTokenRef,
      (resolved) => {
        setEditProfileAddress(resolved.address);
        applyVerifiedCustomerLocation(resolved);
      },
      option.suggestion
    );
  };

  const handleAddressInputChange = (val: string) => {
    setBookingAddress(val);
    if (geocodeTimeoutRef.current) {
      clearTimeout(geocodeTimeoutRef.current);
    }

    if (val.trim().length >= 2) {
      geocodeTimeoutRef.current = setTimeout(async () => {
        const res = await autocompletePlaces(val.trim(), {
          bias: userLocation,
          sessionToken: bookingSessionTokenRef.current
        });
        if (res.suggestions.length > 0) {
          setAddressSuggestions(
            res.suggestions.map((suggestion) => ({ kind: "place", suggestion }))
          );
          setShowSuggestions(true);
        } else {
          if (res.error) setBookingError(res.error);
          setAddressSuggestions([]);
          setShowSuggestions(false);
        }
      }, 280);
    } else {
      setAddressSuggestions([]);
      setShowSuggestions(false);
    }
  };

  const handleAddressInputFocus = () => {
    if (!bookingAddress.trim()) {
      setAddressSuggestions(SUGGESTABLE_PLACES.map((place) => ({ kind: "preset", place })));
      setShowSuggestions(true);
    } else if (addressSuggestions.length > 0) {
      setShowSuggestions(true);
    }
  };

  const handleSelectSuggestion = async (option: LocationSuggestionOption) => {
    setShowSuggestions(false);
    if (option.kind === "preset") {
      applyVerifiedCustomerLocation(option.place);
      return;
    }
    setBookingAddress(option.suggestion.fullText);
    await resolveAndApplyPlaceSuggestion(
      option.suggestion.placeId,
      bookingSessionTokenRef,
      (resolved) => {
        applyVerifiedCustomerLocation(resolved);
      },
      option.suggestion
    );
  };

  const handleSearchInputChange = (val: string) => {
    setSearchVal(val);
    setLocationSearchError(null);
    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setProblemSearchResult(null);
      setShowProblemSuggestions(false);
      return;
    }
    const preview = matchProblemToServices(trimmed, CATEGORIES, localizedProviders);
    setProblemSearchResult(preview);
    setShowProblemSuggestions(preview.recognized);
  };

  // Reference for dragging calculations
  const mapContainerRef = useRef<HTMLDivElement>(null);

  // Auto-redirect or filter based on search query
  useEffect(() => {
    if (initialSearchQuery) {
      setSearchVal(initialSearchQuery);
      void handleSearchMatch(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  // Clear search and reset view to explore root
  const handleClearSearch = () => {
    setSearchVal("");
    setActiveSearchQuery("");
    setProblemSearchResult(null);
    setShowProblemSuggestions(false);
    setLocationSearchError(null);
    setSelectedCategory(null);
    setSelectedService(null);
    setSelectedProvider(null);
    setActiveTab("explore");
    searchInputRef.current?.focus();
  };

  // Live display countdown for active en_route bookings (status updates only from provider actions)
  useEffect(() => {
    const timer = setInterval(() => {
      setBookings(prevBookings =>
        prevBookings.map(b => {
          if (b.status === "en_route" && b.etaMinutes && b.etaMinutes > 1) {
            return { ...b, etaMinutes: b.etaMinutes - 1 };
          }
          return b;
        })
      );
    }, 30000); // decrement each 30s
    return () => clearInterval(timer);
  }, []);

  const handleSearchSubmit = (e?: FormEvent) => {
    if (e) e.preventDefault();
    setShowProblemSuggestions(false);
    setActiveTab("explore");
    void handleSearchMatch(searchVal);
  };

  const handleSearchMatch = async (query: string) => {
    setLocationSearchError(null);
    setShowProblemSuggestions(false);
    const trimmed = query.trim();
    if (!trimmed) {
      setActiveSearchQuery("");
      setProblemSearchResult(null);
      setSelectedCategory(null);
      setSelectedService(null);
      setSelectedProvider(null);
      setActiveTab("explore");
      centerOnCoord(userLocation.lat, userLocation.lng);
      return;
    }

    setActiveSearchQuery(trimmed);
    setActiveTab("explore");

    const match = matchProblemToServices(trimmed, CATEGORIES, localizedProviders);
    setProblemSearchResult(match);

    if (match.recognized && match.primaryCategory) {
      setSelectedCategory(match.primaryCategory);
      setSelectedService(match.suggestedService || match.primaryCategory.services[0] || null);
      setSelectedProvider(null);

      // Center map on nearest available provider in the identified service category
      const matchingProviders = localizedProviders
        .filter((p) => p.category === match.primaryCategory!.id && !p.isOffline)
        .map((p) => {
          const route = routeDistancesByProviderId[p.id];
          return {
            ...p,
            dist: route?.available && typeof route.distanceKm === "number" ? route.distanceKm : Infinity
          };
        })
        .sort((a, b) => a.dist - b.dist);

      const nearestPro = matchingProviders[0] || match.matchedProviders[0];
      if (nearestPro) {
        centerOnCoord(nearestPro.lat, nearestPro.lng);
      }
      return;
    }

    setSelectedCategory(null);
    setSelectedService(null);
    setSelectedProvider(null);
    setLocationSearchError(
      match.summaryText ||
        "Describe your household problem (for example: 'My pipes are leaking', 'Sewage is overflowing in my yard', or 'My electricity has gone off')."
    );
  };

  // Map navigation helper (centering accurately on coordinates without snapping user zoom)
  const centerOnCoord = (lat: number, lng: number, targetZoom?: number) => {
    const safeCoords = isValidCoordinate(lat, lng) ? { lat, lng } : DEFAULT_CENTER;
    const centerLat = -29.6152;
    const centerLng = 30.4024;
    const factorLat = 4000;
    const factorLng = 4000;

    const deltaLat = safeCoords.lat - centerLat;
    const deltaLng = safeCoords.lng - centerLng;

    // Shift SVG fallback offset smoothly
    setMapOffset({
      x: -50 - deltaLng * factorLng,
      y: -80 + deltaLat * factorLat
    });
    if (typeof targetZoom === "number") {
      setZoomScale(targetZoom >= 17 ? 1.65 : targetZoom >= 15.5 ? 1.35 : 1.0);
    }

    // Issue explicit programmatic camera command without interrupting gesture zoom
    setMapCenter(safeCoords);
    if (typeof targetZoom === "number") {
      setMapZoom(targetZoom);
    }
    setCameraCommand(prev => ({
      center: safeCoords,
      zoom: targetZoom,
      seq: (prev?.seq || 0) + 1
    }));
  };

  // Drag operations
  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    hasMovedRef.current = false;
    setAutoPanTracking(false);
    setDragStart({ x: e.clientX - mapOffset.x, y: e.clientY - mapOffset.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const dx = e.clientX - mapOffset.x - dragStart.x;
    const dy = e.clientY - mapOffset.y - dragStart.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      hasMovedRef.current = true;
    }
    setMapOffset({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setIsDragging(true);
      hasMovedRef.current = false;
      setAutoPanTracking(false);
      const touch = e.touches[0];
      setDragStart({ x: touch.clientX - mapOffset.x, y: touch.clientY - mapOffset.y });
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - mapOffset.x - dragStart.x;
    const dy = touch.clientY - mapOffset.y - dragStart.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      hasMovedRef.current = true;
    }
    setMapOffset({ x: touch.clientX - dragStart.x, y: touch.clientY - dragStart.y });
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  // Handle Zoom actions
  const handleZoomIn = () => {
    setZoomScale(prev => Math.min(prev + 0.15, 2.2));
    setMapZoom(prev => {
      const next = Math.min(prev + 1, 20);
      setCameraCommand(c => ({ zoom: next, seq: (c?.seq || 0) + 1 }));
      return next;
    });
  };

  const handleZoomOut = () => {
    setZoomScale(prev => Math.max(prev - 0.15, 0.85));
    setMapZoom(prev => {
      const next = Math.max(prev - 1, 3);
      setCameraCommand(c => ({ zoom: next, seq: (c?.seq || 0) + 1 }));
      return next;
    });
  };

  const handleLocateCenter = () => {
    requestCurrentGpsLocation({ updateSavedLocationForm: false });
  };

  const handleContinueAsGuest = () => {
    const guestId = getOrCreateGuestClientId();
    const guestUser = {
      uid: guestId,
      name: "Guest User",
      email: "guest@urbandash.io",
      phone: bookingPhone || "+27 82 555 0192",
      address: bookingAddress || "32 Epworth School Rd, Scottsville, PMB",
      authProvider: "guest"
    };
    try {
      localStorage.setItem("service_map_current_user", JSON.stringify(guestUser));
    } catch (e) {
      console.error(e);
    }
    setCurrentUser(guestUser);
    void establishCustomerSession({
      email: guestUser.email,
      name: guestUser.name,
      clientId: guestId
    });
    setShowBookingAuthModal(false);
    setTimeout(() => {
      const fakeEvent = { preventDefault: () => {} } as FormEvent;
      processBooking(fakeEvent, guestUser);
    }, 120);
  };

  // Final Action Booking Submission
  const processBooking = async (e: FormEvent, overrideUser?: any) => {
    e.preventDefault();
    setBookingError("");
    const effectiveUser = overrideUser || currentUser;
    if (!effectiveUser) {
      setAuthError("");
      setShowBookingAuthModal(true);
      return;
    }
    if (!selectedProvider || !selectedService) return;

    if (bookingEligibility && !bookingEligibility.allowed) {
      setBookingError(
        bookingEligibility.reason ||
          "New bookings with this business are temporarily restricted until your overdue invoice is resolved."
      );
      return;
    }

    // Strict client-side validation thresholds and sanitization
    const rawAddress = (bookingAddress || "").trim();
    if (!rawAddress) {
      setBookingError("Please enter a valid physical dispatch address.");
      return;
    }
    
    if (rawAddress.length > 256) {
      setBookingError("Supplied dispatch address exceeds length bounds (maximum 256 characters).");
      return;
    }

    const rawPhone = (bookingPhone || effectiveUser?.phone || "").trim();
    if (!validateClientPhone(rawPhone)) {
      setBookingError("Please enter a valid mobile contact number (7–20 digits).");
      return;
    }

    const rawNotes = (bookingNotes || "").trim();
    if (rawNotes.length > 2000) {
      setBookingError("Notes exceed maximum allowable size (maximum 2000 characters).");
      return;
    }

    const escAddress = sanitizeClientString(rawAddress);
    const escNotes = sanitizeClientString(rawNotes || "No additional comments.");

    let providerRoute = routeDistancesByProviderId[selectedProvider.id];
    if (!providerRoute && isValidCoordinate(userLocation.lat, userLocation.lng) && isValidCoordinate(selectedProvider.lat, selectedProvider.lng)) {
      const matrixRes = await computeRouteMatrix(userLocation, [
        { id: selectedProvider.id, lat: selectedProvider.lat, lng: selectedProvider.lng }
      ]);
      providerRoute = matrixRes.results[0];
    }
    const estimatedEta = providerRoute?.available ? providerRoute.durationMinutes : undefined;

    const clientIdentifier =
      effectiveUser?.uid ||
      (effectiveUser?.authProvider === "guest" ? getOrCreateGuestClientId() : effectiveUser?.email) ||
      getOrCreateGuestClientId();
    if (!getCustomerSessionToken() && effectiveUser?.email) {
      await establishCustomerSession({
        email: effectiveUser.email,
        name: effectiveUser.name,
        clientId: clientIdentifier
      });
    }

    if (useCustomBookingTime && !/^\d{1,2}:\d{2}$/.test(customBookingTime24.trim())) {
      setBookingError("Please choose a valid custom arrival time.");
      return;
    }

    const effectiveBookingTime = useCustomBookingTime ? formatTime24To12(customBookingTime24) : bookingTime;
    const schedulePayload = buildScheduledAt(bookingDate, effectiveBookingTime);
    if (schedulePayload.scheduledAtMs !== null && schedulePayload.scheduledAtMs <= Date.now()) {
      setBookingError("That time slot has already passed. Please choose an upcoming arrival time.");
      return;
    }
    const createdAtIso = new Date().toISOString();
    const bookingRandom = Math.random().toString(36).slice(2, 6);

    const newBooking: Booking = {
      id: `b-${Date.now()}-${bookingRandom}`,
      serviceName: selectedService,
      providerName: selectedProvider.name,
      providerPhone: selectedProvider.phone,
      priceHour: selectedProvider.priceHour || 0,
      status: "pending",
      scheduledTime: schedulePayload.scheduledTime,
      scheduledAt: schedulePayload.scheduledAt,
      scheduledAtMs: schedulePayload.scheduledAtMs,
      createdAt: createdAtIso,
      address: escAddress,
      notes: escNotes,
      ...(estimatedEta !== undefined ? { etaMinutes: estimatedEta } : {}),
      clientId: clientIdentifier,
      clientName: sanitizeClientString(effectiveUser?.name || "Registered Customer"),
      clientEmail: effectiveUser?.email || "",
      clientPhone: sanitizeClientString(bookingPhone || effectiveUser?.phone || ""),
      clientAddress: escAddress,
      providerId: selectedProvider.id,
      clientLat: userLocation.lat,
      clientLng: userLocation.lng,
      providerLat: selectedProvider.lat,
      providerLng: selectedProvider.lng
    };

    const verifiedRes = await createVerifiedBookingApi(newBooking);
    if (verifiedRes.restricted) {
      setBookingEligibility(
        verifiedRes.eligibility || {
          allowed: false,
          policy: "payment_required",
          reason:
            verifiedRes.error ||
            "New bookings with this business are temporarily restricted due to an overdue invoice."
        }
      );
      setBookingError(
        verifiedRes.error ||
          "New bookings with this business are temporarily restricted due to an overdue invoice."
      );
      return;
    }

    if (!verifiedRes.success) {
      setBookingError(verifiedRes.error || "Unable to complete booking request. Please try again.");
      return;
    }

    const savedBooking = verifiedRes.booking || newBooking;
    recordGuestBookingId(savedBooking.id);
    setBookings((prev) =>
      [savedBooking, ...prev.filter((b) => b.id !== savedBooking.id)].sort(compareBookingsNewestFirst)
    );
    setNewBookingSuccess(true);
    setActiveTrackingBookingId(savedBooking.id);
    setAutoPanTracking(false);
    centerOnCoord(userLocation.lat, userLocation.lng);
    window.dispatchEvent(new Event("bookings-updated"));
  };

  // Fetch Providers matching selected category (or all categories when none selected), sorted strictly by actual driving distance
  const filteredProviders = useMemo(() => {
    return localizedProviders
      .filter((p) => !selectedCategory || p.category === selectedCategory.id)
      .map((p) => {
        const route = routeDistancesByProviderId[p.id];
        const hasRoadDistance = Boolean(route?.available && typeof route.distanceKm === "number");
        return {
          ...p,
          distanceKm: hasRoadDistance ? route.distanceKm : undefined,
          durationMinutes: hasRoadDistance ? route.durationMinutes : undefined,
          etaLabel: hasRoadDistance ? route.etaLabel : undefined,
          routeAvailable: hasRoadDistance
        };
      })
      .filter((p) => {
        if (!p.serviceRadiusKm) return true;
        if (typeof p.distanceKm === "number") {
          return p.distanceKm <= Math.max(p.serviceRadiusKm, 1);
        }
        return true;
      })
      .sort((a, b) => {
        const aDist = typeof a.distanceKm === "number" ? a.distanceKm : Infinity;
        const bDist = typeof b.distanceKm === "number" ? b.distanceKm : Infinity;
        return aDist - bDist;
      });
  }, [localizedProviders, selectedCategory?.id, routeDistancesByProviderId]);

  const isZoomInDisabled = hasValidKey ? mapZoom >= 20 : zoomScale >= 2.2;
  const isZoomOutDisabled = hasValidKey ? mapZoom <= 3 : zoomScale <= 0.85;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#FFFFFF] text-black font-sans select-none">
      
      {/* Celebration Success Toast Banner */}
      <AnimatePresence>
        {registrationSuccessAlert && (
          <motion.div
            initial={{ y: -80, opacity: 0, x: "-50%" }}
            animate={{ y: 24, opacity: 1, x: "-50%" }}
            exit={{ y: -80, opacity: 0, x: "-50%" }}
            transition={{ type: "spring", stiffness: 350, damping: 25 }}
            className="absolute top-0 left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-sm pointer-events-auto"
          >
            <div className="flex items-start gap-3 bg-white/95 border border-emerald-500/20 shadow-[0_20px_50px_rgba(0,0,0,0.12)] p-4 rounded-3xl backdrop-blur-xl">
              <div className="flex items-center justify-center w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 shrink-0">
                <CheckCircle2 size={16} className="stroke-[2.5]" />
              </div>
              <div className="flex-1 min-w-0 text-left">
                <h4 className="text-[11px] font-black text-black uppercase tracking-wider">Review Submitted</h4>
                <p className="text-[11px] font-semibold text-black/70 leading-normal mt-0.5">
                  {registrationSuccessAlert}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRegistrationSuccessAlert(null)}
                className="p-1 border-none bg-transparent hover:bg-black/5 text-black/30 hover:text-black rounded-lg cursor-pointer transition-colors"
              >
                <X size={12} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* 1. MAP BACKGROUND OVERLAY - Custom Styled Google Map & SVG Fallback */}
      {hasValidKey ? (
        <div className="absolute inset-0 w-full h-full bg-[#FFFFFF]">
          <APIProvider apiKey={API_KEY} version="weekly" libraries={["marker", "places"]}>
            <GoogleMap
              defaultCenter={PMB_CENTER}
              defaultZoom={13.8}
              onClick={() => {
                setActiveTab(null);
                setChatModelOpen(false);
              }}
              onCameraChanged={(ev) => {
                if (ev.detail.center) {
                  if (ev.detail.gesture) {
                    setAutoPanTracking(false);
                  }
                  if (cameraTimeoutRef.current) {
                    clearTimeout(cameraTimeoutRef.current);
                  }
                  cameraTimeoutRef.current = setTimeout(() => {
                    setCurrentCameraCoords(ev.detail.center);
                    if (ev.detail.zoom !== undefined) {
                      setMapZoom(ev.detail.zoom);
                    }
                    cameraTimeoutRef.current = null;
                  }, 120);
                }
              }}
              mapId={MAP_ID}
              colorScheme="LIGHT"
              renderingType="VECTOR"
              disableDefaultUI={true}
              gestureHandling="greedy"
              scrollwheel={true}
              isFractionalZoomEnabled={true}
              clickableIcons={false}
              backgroundColor="#FFFFFF"
              minZoom={3}
              maxZoom={20}
              internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
              style={{ width: "100%", height: "100%" }}
            >
              {/* Sync map updates programmatically without fighting user zoom/pan */}
              <MapHandler command={cameraCommand} />

              {/* User Current Location (draggable pinpoint beacon) */}
              <AdvancedMarker
                position={{
                  lat: pendingPinLocation?.lat ?? userLocation.lat,
                  lng: pendingPinLocation?.lng ?? userLocation.lng
                }}
                anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
                zIndex={40}
                draggable={true}
                title="Current location (drag pin to adjust)"
                onDragEnd={(ev) => {
                  const latLng = ev.latLng;
                  if (!latLng) return;
                  const newLat = typeof latLng.lat === "function" ? latLng.lat() : Number(latLng.lat);
                  const newLng = typeof latLng.lng === "function" ? latLng.lng() : Number(latLng.lng);
                  if (isValidCoordinate(newLat, newLng)) {
                    void handlePinDropOnMap(newLat, newLng);
                  }
                }}
              >
                <div 
                  className="flex items-center justify-center cursor-grab active:cursor-grabbing"
                  style={{ width: "48px", height: "48px" }}
                >
                  <div className="absolute w-9 h-9 rounded-full bg-[#8B5CF6]/20 ring-1 ring-[#A78BFA]/30 pointer-events-none" />
                  <div className="relative w-4 h-4 rounded-full bg-white border-2 border-[#7C3AED] flex items-center justify-center shadow-[0_0_14px_rgba(139,92,246,0.45)] pointer-events-none">
                    <div className="w-1.5 h-1.5 rounded-full bg-[#7C3AED]" />
                  </div>
                </div>
              </AdvancedMarker>

              {/* Custom Location Draft Preview Pin */}
              {newLocationLat && newLocationLng && !isNaN(parseFloat(newLocationLat)) && !isNaN(parseFloat(newLocationLng)) && (
                <AdvancedMarker
                  position={{ lat: parseFloat(newLocationLat), lng: parseFloat(newLocationLng) }}
                  zIndex={45}
                >
                  <div className="flex flex-col items-center" style={{ transform: "translate(-50%, -100%)", pointerEvents: "none" }}>
                    <div className="px-2.5 py-0.5 bg-white/95 text-black border border-black/10 text-[9px] font-bold rounded-full shadow-md whitespace-nowrap mb-1 backdrop-blur-md">
                      {newLocationName || "Draft Pin"}
                    </div>
                    <div className="w-5 h-5 rounded-full bg-[#7C3AED] border border-white flex items-center justify-center shadow-[0_0_12px_rgba(124,58,237,0.5)]">
                      <MapPin size={11} className="text-white" />
                    </div>
                  </div>
                </AdvancedMarker>
              )}

              {/* Clean White Landmark Anchors */}
              {/* Hayfields Mall */}
              <AdvancedMarker
                position={{ lat: -29.6152, lng: 30.4024 }}
                zIndex={8}
                onClick={() => {
                  setSelectedCategory(CATEGORIES[0]);
                  setSelectedService("Leaky Sink Repair");
                  const p = localizedProviders.find((x) => x.category === CATEGORIES[0].id && !x.isOffline) || localizedProviders.find((x) => x.category === CATEGORIES[0].id);
                  if (p) setSelectedProvider(p);
                  setActiveTab("explore");
                  centerOnCoord(-29.6152, 30.4024);
                }}
              >
                <div 
                  className="flex flex-col items-center cursor-pointer group hover:scale-105 transition-transform duration-200"
                  style={{ width: "140px", height: "48px", transform: 'translate(-50%, -50%)', display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
                >
                  <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-md backdrop-blur-md flex items-center gap-1.5 mb-1 transition-colors group-hover:border-[#8B5CF6] group-hover:bg-white">
                    <span className="text-[8.5px] font-semibold tracking-tight text-black/85 group-hover:text-black whitespace-nowrap">Hayfields Mall</span>
                  </div>
                  <div className="w-3.5 h-3.5 rounded-full bg-white border border-[#8B5CF6]/60 flex items-center justify-center shadow-sm">
                    <Compass size={8} className="text-[#7C3AED]" />
                  </div>
                </div>
              </AdvancedMarker>

              {/* Bluff Meat Supply */}
              <AdvancedMarker
                position={{ lat: -29.6190, lng: 30.4120 }}
                zIndex={8}
                onClick={() => {
                  setSelectedCategory(CATEGORIES[0]);
                  setSelectedService("Unclog Drain & Pipes");
                  const p = localizedProviders.find((x) => x.category === CATEGORIES[0].id && !x.isOffline) || localizedProviders.find((x) => x.category === CATEGORIES[0].id);
                  if (p) setSelectedProvider(p);
                  setActiveTab("explore");
                  centerOnCoord(-29.6190, 30.4120);
                }}
              >
                <div 
                  className="flex flex-col items-center cursor-pointer group hover:scale-105 transition-transform duration-200"
                  style={{ width: "140px", height: "48px", transform: 'translate(-50%, -50%)', display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
                >
                  <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-md backdrop-blur-md flex items-center gap-1.5 mb-1 transition-colors group-hover:border-[#8B5CF6] group-hover:bg-white">
                    <span className="text-[8.5px] font-semibold tracking-tight text-black/85 group-hover:text-black whitespace-nowrap">Bluff Meat Supply</span>
                  </div>
                  <div className="w-3.5 h-3.5 rounded-full bg-white border border-[#8B5CF6]/60 flex items-center justify-center shadow-sm">
                    <Wrench size={8} className="text-[#7C3AED]" />
                  </div>
                </div>
              </AdvancedMarker>

              {/* Greater Edendale Mall */}
              <AdvancedMarker
                position={{ lat: -29.6160, lng: 30.3750 }}
                zIndex={8}
                onClick={() => {
                  setSelectedCategory(CATEGORIES[3]); // handyman
                  setSelectedService("Furniture Assembly");
                  const p = localizedProviders.find((x) => x.category === CATEGORIES[3].id && !x.isOffline) || localizedProviders.find((x) => x.category === CATEGORIES[3].id);
                  if (p) setSelectedProvider(p);
                  setActiveTab("explore");
                  centerOnCoord(-29.6160, 30.3750);
                }}
              >
                <div 
                  className="flex flex-col items-center cursor-pointer group hover:scale-105 transition-transform duration-200"
                  style={{ width: "150px", height: "48px", transform: 'translate(-50%, -50%)', display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
                >
                  <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-md backdrop-blur-md flex items-center gap-1.5 mb-1 transition-colors group-hover:border-[#8B5CF6] group-hover:bg-white">
                    <span className="text-[8.5px] font-semibold tracking-tight text-black/85 group-hover:text-black whitespace-nowrap">Greater Edendale Mall</span>
                  </div>
                  <div className="w-3.5 h-3.5 rounded-full bg-white border border-[#8B5CF6]/60 flex items-center justify-center shadow-sm">
                    <Hammer size={8} className="text-[#7C3AED]" />
                  </div>
                </div>
              </AdvancedMarker>

              {/* Epworth School */}
              <AdvancedMarker
                position={{ lat: -29.6186, lng: 30.3980 }}
                zIndex={4}
              >
                <div 
                  className="flex flex-col items-center pointer-events-none"
                  style={{ width: "120px", height: "32px", transform: 'translate(-50%, -50%)', display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
                >
                  <div className="px-2 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-sm flex items-center gap-1 text-[8px] font-semibold text-black/70">
                    Epworth School
                  </div>
                </div>
              </AdvancedMarker>

              {/* RotoTank Pietermaritzburg */}
              <AdvancedMarker
                position={{ lat: -29.6152, lng: 30.4024 }}
                zIndex={8}
                onClick={() => {
                  setSelectedCategory(CATEGORIES[0]);
                  setSelectedService("Water Heater Leak");
                  const p = localizedProviders.find((x) => x.category === CATEGORIES[0].id && !x.isOffline) || localizedProviders.find((x) => x.category === CATEGORIES[0].id);
                  if (p) setSelectedProvider(p);
                  setActiveTab("explore");
                  centerOnCoord(-29.6152, 30.4024);
                }}
              >
                <div 
                  className="flex flex-col items-center cursor-pointer group hover:scale-105 transition-transform duration-200"
                  style={{ width: "140px", height: "48px", transform: 'translate(-50%, -50%)', display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
                >
                  <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-md backdrop-blur-md flex items-center gap-1.5 mb-1 transition-colors group-hover:border-[#8B5CF6] group-hover:bg-white">
                    <span className="text-[8.5px] font-semibold tracking-tight text-black/85 group-hover:text-black whitespace-nowrap">RotoTank PMB</span>
                  </div>
                  <div className="w-3.5 h-3.5 rounded-full bg-white border border-[#8B5CF6]/60 flex items-center justify-center shadow-sm">
                    <Wrench size={8} className="text-[#7C3AED]" />
                  </div>
                </div>
              </AdvancedMarker>

              {/* Intaba Ridge Secure Eco Estate */}
              <AdvancedMarker
                position={{ lat: -29.6380, lng: 30.3850 }}
                zIndex={4}
              >
                <div 
                  className="flex flex-col items-center pointer-events-none"
                  style={{ width: "180px", height: "32px", transform: 'translate(-50%, -50%)', display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
                >
                  <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-sm flex items-center gap-1 text-[8px] font-semibold text-black/75">
                    Intaba Ridge Secure Eco Estate
                  </div>
                </div>
              </AdvancedMarker>

              {/* Active UrbanDash Provider Location Pins */}
              {filteredProviders.map(p => {
                const isSelected = selectedProvider?.id === p.id;
                const pinFill = p.isOffline
                  ? "#78716C"
                  : isSelected
                  ? "#7C3AED"
                  : p.isBusy
                  ? "#5B21B6"
                  : "#6D28D9";
                const pinWidth = isSelected ? 36 : 30;
                const pinHeight = isSelected ? 44 : 37;
                return (
                  <AdvancedMarker
                    key={p.id}
                    position={{ lat: p.lat, lng: p.lng }}
                    zIndex={isSelected ? 50 : p.isOffline ? 5 : 20}
                    onClick={() => {
                      setSelectedProvider(p);
                      centerOnCoord(p.lat, p.lng);
                    }}
                  >
                    <div
                      title={`${p.name} • ${
                        typeof p.distanceKm === "number"
                          ? `${p.distanceKm.toFixed(1)} km${p.etaLabel ? ` • ${p.etaLabel}` : ""}`
                          : isCalculatingRoutes
                          ? "Calculating..."
                          : "Driving distance unavailable"
                      }`}
                      className={`flex flex-col items-center cursor-pointer transition-transform duration-300 ${
                        isSelected ? "scale-105" : "hover:scale-105"
                      } ${p.isOffline && !isSelected ? "opacity-65 hover:opacity-95" : ""}`}
                    >
                      <div className={`px-2.5 py-1 rounded-full border backdrop-blur-md flex items-center gap-1.5 mb-1 text-[10px] tracking-tight transition-all duration-300 ${
                        isSelected
                          ? p.isOffline
                            ? "bg-white text-stone-700 border-stone-400 font-bold shadow-lg"
                            : "bg-white text-black border-[#8B5CF6] font-bold shadow-[0_6px_22px_rgba(124,58,237,0.3)] ring-2 ring-[#8B5CF6]/20"
                          : p.isOffline
                          ? "bg-white/90 text-stone-500 border-black/10 font-semibold shadow-sm"
                          : p.isBusy
                          ? "bg-white/95 text-amber-900 border-amber-400/50 font-semibold shadow-md hover:border-[#8B5CF6]"
                          : "bg-white/95 text-black border-black/10 font-semibold shadow-md hover:border-[#8B5CF6]"
                      }`}>
                        <span className="whitespace-nowrap">{p.name}</span>
                        <div className="flex items-center gap-0.5 shrink-0 tabular-nums text-[9.5px] text-yellow-500 font-bold">
                          <Star size={9} className="fill-yellow-400 text-yellow-500" />
                          <span className="text-black/80">{Number(p.rating || 5).toFixed(1)}</span>
                        </div>
                      </div>
                      <div className="relative flex items-center justify-center drop-shadow-[0_6px_12px_rgba(109,40,217,0.32)]">
                        {isSelected && !p.isOffline && (
                          <div className="absolute top-1 w-8 h-8 rounded-full bg-[#8B5CF6]/35 blur-md pointer-events-none" />
                        )}
                        <svg
                          width={pinWidth}
                          height={pinHeight}
                          viewBox="0 0 36 45"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path
                            d="M18 1.5C8.887 1.5 1.5 8.887 1.5 18c0 11.45 14.08 23.7 15.68 25.05a1.25 1.25 0 0 0 1.64 0C20.42 41.7 34.5 29.45 34.5 18 34.5 8.887 27.113 1.5 18 1.5Z"
                            fill={pinFill}
                            stroke="#FFFFFF"
                            strokeWidth="2.2"
                          />
                        </svg>
                        <div
                          className={`absolute flex items-center justify-center pointer-events-none ${
                            p.isBusy ? "text-[#FDE68A]" : "text-white"
                          }`}
                          style={{ top: isSelected ? "9px" : "7px" }}
                        >
                          {p.category === "plumbing" && <Wrench size={isSelected ? 14 : 12} />}
                          {p.category === "electrical" && <Zap size={isSelected ? 14 : 12} />}
                          {p.category === "cleaning" && <Droplets size={isSelected ? 14 : 12} />}
                          {p.category === "handyman" && <Hammer size={isSelected ? 14 : 12} />}
                          {p.category === "gardening" && <Sprout size={isSelected ? 14 : 12} />}
                        </div>
                      </div>
                    </div>
                  </AdvancedMarker>
                );
              })}

              {/* Tracking lines removed as per user request */}
            </GoogleMap>
          </APIProvider>
        </div>
      ) : (
        <div 
          ref={mapContainerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={(e) => {
            const delta = e.deltaY < 0 ? 0.08 : -0.08;
            setZoomScale(prev => Math.min(Math.max(Number((prev + delta).toFixed(3)), 0.85), 2.2));
          }}
          onClick={() => {
            if (!hasMovedRef.current) {
              setActiveTab(null);
              setChatModelOpen(false);
            }
          }}
          className={`absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing overflow-hidden`}
          style={{
            transform: `translate3d(${mapOffset.x}px, ${mapOffset.y}px, 0) scale(${zoomScale})`,
            transformOrigin: "center center",
            willChange: "transform",
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transition: isDragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)"
          }}
        >
          {/* SVG map visual vector layers (Clean White Navigation Aesthetic) */}
          <svg 
            viewBox="0 0 1600 1200" 
            className="w-[1600px] h-[1200px] select-none pointer-events-none"
            style={{ width: 1600, height: 1200 }}
          >
            {/* White Base Canvas */}
            <rect width="1600" height="1200" fill="#FFFFFF" />

            {/* Subtle Urban Building Blocks / Footprints */}
            <g fill="#F4F5F8" stroke="#E7E9F0" strokeWidth="1" opacity="0.95">
              <rect x="605" y="230" width="90" height="55" rx="3" />
              <rect x="710" y="235" width="75" height="60" rx="3" />
              <rect x="835" y="245" width="110" height="65" rx="3" />
              <rect x="595" y="370" width="120" height="75" rx="3" />
              <rect x="825" y="385" width="130" height="70" rx="3" />
              <rect x="615" y="520" width="105" height="65" rx="3" />
              <rect x="830" y="525" width="125" height="60" rx="3" />
              <rect x="330" y="230" width="95" height="60" rx="3" />
              <rect x="345" y="380" width="105" height="55" rx="3" />
              <rect x="1080" y="380" width="115" height="75" rx="3" />
              <rect x="1085" y="520" width="95" height="65" rx="3" />
            </g>

            {/* Light Parklands */}
            <polygon points="200,50 490,40 520,120 480,210 250,150 180,110" fill="#EAF7EE" stroke="#D5ECDC" strokeWidth="1" opacity="0.9" />
            <text x="350" y="110" fill="#5B8C6A" fontSize="10" fontWeight="600" letterSpacing="0.06em">KZN NATIONAL BOTANICAL</text>

            <polygon points="200,430 380,420 410,490 350,560 210,510" fill="#EAF7EE" stroke="#D5ECDC" strokeWidth="1" opacity="0.9" />
            <text x="280" y="480" fill="#5B8C6A" fontSize="9.5" fontWeight="600">PHOSWA'S PARADISE</text>

            <polygon points="1000,620 1200,640 1230,750 1100,730 980,680" fill="#EAF7EE" stroke="#D5ECDC" strokeWidth="1" opacity="0.85" />
            <text x="1060" y="690" fill="#5B8C6A" fontSize="9.5" fontWeight="600" letterSpacing="0.04em">SHORTTS RETREAT</text>

            <polygon points="800,920 1100,890 1150,1050 900,1080 750,990" fill="#EAF7EE" stroke="#D5ECDC" strokeWidth="1" opacity="0.85" />
            <text x="920" y="980" fill="#5B8C6A" fontSize="10" fontWeight="600" letterSpacing="0.03em">INTABA RIDGE ECO ESTATE</text>

            {/* Light Rivers - Msunduzi & Slangspruit */}
            <path 
              d="M -50,610 Q 150,580 320,620 T 670,490 T 1100,600 T 1400,660 T 1700,620" 
              fill="none" 
              stroke="#D8ECFE" 
              strokeWidth="14" 
              strokeLinecap="round" 
              opacity="0.95"
            />
            <path 
              d="M -50,610 Q 150,580 320,620 T 670,490 T 1100,600 T 1400,660 T 1700,620" 
              fill="none" 
              stroke="#C2E0FD" 
              strokeWidth="5" 
              strokeLinecap="round" 
              opacity="0.85"
            />
            <text x="1220" y="630" fill="#5C89B5" fontSize="9.5" fontWeight="600" transform="rotate(6 1220 635)">Msunduzi River</text>

            <path 
              d="M 120,950 Q 300,820 480,780 T 700,530" 
              fill="none" 
              stroke="#D8ECFE" 
              strokeWidth="7" 
              strokeLinecap="round" 
              opacity="0.9"
            />
            <text x="360" y="780" fill="#5C89B5" fontSize="8.5" fontWeight="600" transform="rotate(-15 360 780)">Slangspruit</text>

            {/* Clean Light Grey Street Grid with Subtle Outlines */}
            <g stroke="#E6E9F0" strokeWidth="5" opacity="0.9">
              <line x1="-100" y1="200" x2="1800" y2="200" />
              <line x1="-100" y1="350" x2="1800" y2="350" />
              <line x1="-100" y1="500" x2="1800" y2="500" />
              <line x1="-100" y1="650" x2="1800" y2="650" />
              <line x1="-100" y1="800" x2="1800" y2="800" />
              <line x1="-100" y1="950" x2="1800" y2="950" />
              <line x1="300" y1="-100" x2="300" y2="1300" />
              <line x1="550" y1="-100" x2="550" y2="1300" />
              <line x1="800" y1="-100" x2="800" y2="1300" />
              <line x1="1050" y1="-100" x2="1050" y2="1300" />
              <line x1="1300" y1="-100" x2="1300" y2="1300" />
            </g>
            <g stroke="#F8F9FB" strokeWidth="2.5" opacity="0.95">
              <line x1="-100" y1="200" x2="1800" y2="200" />
              <line x1="-100" y1="350" x2="1800" y2="350" />
              <line x1="-100" y1="500" x2="1800" y2="500" />
              <line x1="-100" y1="650" x2="1800" y2="650" />
              <line x1="-100" y1="800" x2="1800" y2="800" />
              <line x1="-100" y1="950" x2="1800" y2="950" />
              <line x1="300" y1="-100" x2="300" y2="1300" />
              <line x1="550" y1="-100" x2="550" y2="1300" />
              <line x1="800" y1="-100" x2="800" y2="1300" />
              <line x1="1050" y1="-100" x2="1050" y2="1300" />
              <line x1="1300" y1="-100" x2="1300" y2="1300" />
            </g>

            {/* Primary Arterial Corridors (Clean Light Grey with Subtle Outline) */}
            <path 
              d="M 500,-50 L 590,150 L 780,450 L 1100,690 L 1450,1050" 
              fill="none" 
              stroke="#DCE1EA" 
              strokeWidth="11" 
              strokeLinecap="round" 
            />
            <path 
              d="M 500,-50 L 590,150 L 780,450 L 1100,690 L 1450,1050" 
              fill="none" 
              stroke="#F3F5F9" 
              strokeWidth="6" 
              strokeLinecap="round" 
            />

            {/* Route R56 diagonal corridor */}
            <path 
              d="M 120,400 L 400,520 L 750,580 L 800,820 L 910,1110" 
              fill="none" 
              stroke="#DCE1EA" 
              strokeWidth="9" 
              strokeLinecap="round" 
            />
            <path 
              d="M 120,400 L 400,520 L 750,580 L 800,820 L 910,1110" 
              fill="none" 
              stroke="#F3F5F9" 
              strokeWidth="4.5" 
              strokeLinecap="round" 
            />

            {/* Minimal Highway Shields */}
            <rect x="750" y="560" width="24" height="15" rx="3" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.75" />
            <text x="754" y="570.5" fill="#475569" fontSize="8" fontWeight="600">R56</text>

            <rect x="1100" y="640" width="28" height="15" rx="3" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.75" />
            <text x="1103" y="650.5" fill="#475569" fontSize="8" fontWeight="600">R103</text>

            {/* Minimal, Clean Muted Neighborhood Labels */}
            <text x="822" y="222" fill="#64748B" fontSize="11" fontWeight="600" letterSpacing="0.12em">SCOTTSVILLE</text>
            <text x="410" y="310" fill="#64748B" fontSize="10" fontWeight="600">Phayiphini</text>
            <text x="290" y="190" fill="#64748B" fontSize="11" fontWeight="600" letterSpacing="0.06em">MVUBUKAZI</text>
            <text x="1080" y="240" fill="#94A3B8" fontSize="9.5" fontWeight="500">LINCOLN MEADE</text>
            <text x="1170" y="740" fill="#64748B" fontSize="11" fontWeight="600" letterSpacing="0.05em">Ashburton</text>
            <text x="730" y="910" fill="#94A3B8" fontSize="9.5" fontWeight="500">Ambleton</text>
            <text x="590" y="605" fill="#64748B" fontSize="10" fontWeight="500">THE GRANGE</text>

            {/* Airport */}
            <text x="820" y="475" fill="#64748B" fontSize="9.5" fontWeight="600">Pietermaritzburg Airport</text>

            {/* Tracking lines removed as per user request */}
          </svg>

          {/* 2. LIGHTNING INTERACTIVE PINS PLACED ON VECTOR FALLBACK */}
          {/* User Current Location (minimalist violet beacon) */}
          <div 
            className="absolute flex items-center justify-center w-12 h-12 pointer-events-none transform -translate-x-1/2 -translate-y-1/2 transition-all duration-500 z-30"
            style={{ 
              left: getSvgCoords(userLocation.lat, userLocation.lng).x, 
              top: getSvgCoords(userLocation.lat, userLocation.lng).y 
            }}
          >
            <div className="absolute w-9 h-9 rounded-full bg-[#8B5CF6]/20 ring-1 ring-[#A78BFA]/30" />
            <div className="relative w-4 h-4 rounded-full bg-white border-2 border-[#7C3AED] flex items-center justify-center shadow-[0_0_14px_rgba(139,92,246,0.45)]">
              <div className="w-1.5 h-1.5 rounded-full bg-[#7C3AED]" />
            </div>
          </div>

          {/* Custom Location Draft Preview Pin on Custom Map */}
          {newLocationLat && newLocationLng && !isNaN(parseFloat(newLocationLat)) && !isNaN(parseFloat(newLocationLng)) && (
            <div 
              className="absolute flex flex-col items-center pointer-events-none transform -translate-x-1/2 -translate-y-full transition-all duration-300 z-30"
              style={{
                left: getSvgCoords(parseFloat(newLocationLat), parseFloat(newLocationLng)).x,
                top: getSvgCoords(parseFloat(newLocationLat), parseFloat(newLocationLng)).y
              }}
            >
              <div className="px-2 py-0.5 bg-white/95 text-black border border-black/10 text-[8px] font-bold rounded-full shadow-md whitespace-nowrap mb-1">
                {newLocationName || "Draft Pin"}
              </div>
              <div className="w-4 h-4 rounded-full bg-[#7C3AED] border border-white flex items-center justify-center shadow-[0_0_10px_rgba(124,58,237,0.5)]">
                <MapPin size={9} className="text-white" />
              </div>
            </div>
          )}

          {/* Clean White Landmark Anchors */}
          {/* Hayfields Mall */}
          <div 
            onClick={() => {
              setSelectedCategory(CATEGORIES[0]);
              setSelectedService("Leaky Sink Repair");
              const p = localizedProviders.find(x => x.id === "p1");
              if (p) {
                setSelectedProvider(p);
                setActiveTab("explore");
                centerOnCoord(p.lat, p.lng);
              }
            }}
            className="absolute flex flex-col items-center cursor-pointer group transform -translate-x-1/2 -translate-y-1/2 hover:scale-105 transition-transform duration-200 z-10"
            style={{ left: 950, top: 250 }}
          >
            <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-md flex items-center gap-1.5 mb-1 transition-colors group-hover:border-[#8B5CF6] group-hover:bg-white">
              <span className="text-[8.5px] font-semibold tracking-tight text-black/85 group-hover:text-black whitespace-nowrap">Hayfields Mall</span>
            </div>
            <div className="w-3.5 h-3.5 rounded-full bg-white border border-[#8B5CF6]/60 flex items-center justify-center shadow-sm">
              <Compass size={8} className="text-[#7C3AED]" />
            </div>
          </div>

          {/* Bluff Meat Supply */}
          <div 
            onClick={() => {
              setSelectedCategory(CATEGORIES[0]);
              setSelectedService("Unclog Drain & Pipes");
              const p = localizedProviders.find(x => x.id === "p2");
              if (p) {
                setSelectedProvider(p);
                setActiveTab("explore");
                centerOnCoord(p.lat, p.lng);
              }
            }}
            className="absolute flex flex-col items-center cursor-pointer group transform -translate-x-1/2 -translate-y-1/2 hover:scale-105 transition-transform duration-200 z-10"
            style={{ left: 890, top: 410 }}
          >
            <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-md flex items-center gap-1.5 mb-1 transition-colors group-hover:border-[#8B5CF6] group-hover:bg-white">
              <span className="text-[8.5px] font-semibold tracking-tight text-black/85 group-hover:text-black whitespace-nowrap">Bluff Meat Supply</span>
            </div>
            <div className="w-3.5 h-3.5 rounded-full bg-white border border-[#8B5CF6]/60 flex items-center justify-center shadow-sm">
              <Wrench size={8} className="text-[#7C3AED]" />
            </div>
          </div>

          {/* Greater Edendale Mall */}
          <div 
            onClick={() => {
              setSelectedCategory(CATEGORIES[3]); // handyman
              setSelectedService("Furniture Assembly");
              const p = localizedProviders.find(x => x.id === "p7");
              if (p) {
                setSelectedProvider(p);
                setActiveTab("explore");
                centerOnCoord(p.lat, p.lng);
              }
            }}
            className="absolute flex flex-col items-center cursor-pointer group transform -translate-x-1/2 -translate-y-1/2 hover:scale-105 transition-transform duration-200 z-10"
            style={{ left: 450, top: 510 }}
          >
            <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-md flex items-center gap-1.5 mb-1 transition-colors group-hover:border-[#8B5CF6] group-hover:bg-white">
              <span className="text-[8.5px] font-semibold tracking-tight text-black/85 group-hover:text-black whitespace-nowrap">Greater Edendale Mall</span>
            </div>
            <div className="w-3.5 h-3.5 rounded-full bg-white border border-[#8B5CF6]/60 flex items-center justify-center shadow-sm">
              <Hammer size={8} className="text-[#7C3AED]" />
            </div>
          </div>

          {/* Epworth School */}
          <div 
            className="absolute flex flex-col items-center pointer-events-none transform -translate-x-1/2 -translate-y-1/2 z-0"
            style={{ left: 910, top: 310 }}
          >
            <div className="px-2 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-sm flex items-center gap-1 mb-1 text-[8px] font-semibold text-black/70">
              Epworth School
            </div>
          </div>

          {/* RotoTank Pietermaritzburg */}
          <div 
            onClick={() => {
              setSelectedCategory(CATEGORIES[0]);
              setSelectedService("Water Heater Leak");
              const p = localizedProviders.find(x => x.id === "p1");
              if (p) {
                setSelectedProvider(p);
                setActiveTab("explore");
                centerOnCoord(p.lat, p.lng);
              }
            }}
            className="absolute flex flex-col items-center cursor-pointer group transform -translate-x-1/2 -translate-y-1/2 hover:scale-105 transition-transform duration-200 z-10"
            style={{ left: 710, top: 820 }}
          >
            <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-md flex items-center gap-1.5 mb-1 transition-colors group-hover:border-[#8B5CF6] group-hover:bg-white">
              <span className="text-[8.5px] font-semibold tracking-tight text-black/85 group-hover:text-black whitespace-nowrap">RotoTank PMB</span>
            </div>
            <div className="w-3.5 h-3.5 rounded-full bg-white border border-[#8B5CF6]/60 flex items-center justify-center shadow-sm">
              <Wrench size={8} className="text-[#7C3AED]" />
            </div>
          </div>

          {/* Intaba Ridge Secure Eco Estate */}
          <div 
            className="absolute flex flex-col items-center pointer-events-none transform -translate-x-1/2 -translate-y-1/2 z-0"
            style={{ left: 880, top: 960 }}
          >
            <div className="px-2.5 py-0.5 bg-white/95 rounded-full border border-black/10 shadow-sm flex items-center gap-1 mb-1 text-[8px] font-semibold text-black/75">
              Intaba Ridge Secure Eco Estate
            </div>
          </div>

          {/* Active Provider Location Pins on Custom Vector Map Fallback */}
          {filteredProviders.map(p => {
            const svgCoords = getSvgCoords(p.lat, p.lng);
            const isSelected = selectedProvider?.id === p.id;
            const pinFill = p.isOffline
              ? "#78716C"
              : isSelected
              ? "#7C3AED"
              : p.isBusy
              ? "#5B21B6"
              : "#6D28D9";
            return (
              <div 
                key={p.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedProvider(p);
                  centerOnCoord(p.lat, p.lng);
                }}
                className={`absolute flex flex-col items-center cursor-pointer transition-transform duration-300 transform -translate-x-1/2 -translate-y-full ${
                  isSelected ? "z-30 scale-105" : p.isOffline ? "z-10 opacity-65 hover:opacity-95" : "z-20 hover:scale-105"
                }`}
                style={{ 
                  left: svgCoords.x, 
                  top: svgCoords.y 
                }}
              >
                <div className={`px-2 py-0.5 rounded-full border backdrop-blur-md flex items-center gap-1 mb-0.5 text-[8.5px] tracking-tight transition-all duration-300 ${
                  isSelected 
                    ? p.isOffline
                      ? "bg-white text-stone-700 border-stone-400 font-bold shadow-lg"
                      : "bg-white text-black border-[#8B5CF6] font-bold shadow-[0_6px_18px_rgba(124,58,237,0.3)]"
                    : p.isOffline
                    ? "bg-white/90 text-stone-500 border-black/10 font-semibold"
                    : p.isBusy
                    ? "bg-white/95 text-amber-900 border-amber-400/50 font-semibold"
                    : "bg-white/95 text-black border-black/10 font-semibold hover:border-[#8B5CF6]"
                }`}>
                  <span className="whitespace-nowrap">{p.name}</span>
                </div>
                <div className="relative flex items-center justify-center drop-shadow-md">
                  {isSelected && !p.isOffline && (
                    <div className="absolute top-0.5 w-6 h-6 rounded-full bg-[#8B5CF6]/35 blur-sm pointer-events-none" />
                  )}
                  <svg
                    width={isSelected ? 30 : 25}
                    height={isSelected ? 36 : 30}
                    viewBox="0 0 36 45"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M18 1.5C8.887 1.5 1.5 8.887 1.5 18c0 11.45 14.08 23.7 15.68 25.05a1.25 1.25 0 0 0 1.64 0C20.42 41.7 34.5 29.45 34.5 18 34.5 8.887 27.113 1.5 18 1.5Z"
                      fill={pinFill}
                      stroke="#FFFFFF"
                      strokeWidth="2.4"
                    />
                  </svg>
                  <div
                    className={`absolute flex items-center justify-center pointer-events-none ${
                      p.isBusy ? "text-[#FDE68A]" : "text-white"
                    }`}
                    style={{ top: isSelected ? "7px" : "6px" }}
                  >
                    {p.category === "plumbing" ? <Wrench size={isSelected ? 12 : 10} /> : p.category === "electrical" ? <Zap size={isSelected ? 12 : 10} /> : p.category === "cleaning" ? <Droplets size={isSelected ? 12 : 10} /> : p.category === "gardening" ? <Sprout size={isSelected ? 12 : 10} /> : <Hammer size={isSelected ? 12 : 10} />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3. CAPTIVATING TOP SLIDING SEARCH PILL (Problem-to-service search tool) */}
      <div 
        ref={searchContainerRef}
        className="absolute top-6 md:top-8 left-1/2 -translate-x-1/2 z-40 w-full max-w-2xl px-4 flex flex-col items-center pointer-events-auto"
      >
        <div className="w-full flex items-center gap-2 md:gap-4 relative">
          <form 
            onSubmit={handleSearchSubmit}
            className="flex h-12 md:h-16 flex-1 items-center gap-2 md:gap-3 rounded-full px-4 md:px-6 py-2 focus-within:border-white/95 focus-within:bg-white/75 transition-all duration-300 liquid-glass-premium liquid-glass-hover shadow-lg"
          >
            <button 
              type="submit" 
              id="search-pill-icon-btn" 
              className="border-none bg-transparent cursor-pointer p-0 m-0 outline-none flex items-center shrink-0" 
              title="Search problem"
              onClick={handleSearchSubmit}
            >
              <Search className="h-4 w-4 md:h-5 md:w-5 text-black/40 hover:text-black transition-colors" />
            </button>
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Describe your household problem (e.g. my pipes are leaking, geyser, power off)"
              value={searchVal}
              onFocus={() => {
                if (problemSearchResult?.recognized) {
                  setShowProblemSuggestions(true);
                }
              }}
              onChange={(e) => handleSearchInputChange(e.target.value)}
              onBlur={() => {
                setTimeout(() => setShowProblemSuggestions(false), 200);
              }}
              className="h-full flex-1 bg-transparent text-xs md:text-sm font-normal text-black placeholder:text-black/35 placeholder:font-normal focus:outline-none font-sans"
            />
            {isSearchingLocation && (
              <span className="w-3.5 h-3.5 border-2 border-black/20 border-t-black rounded-full animate-spin shrink-0" />
            )}
            {searchVal && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="p-1 rounded-full text-black/30 hover:text-black hover:bg-black/5 transition-colors border-none bg-transparent cursor-pointer shrink-0"
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
            <button 
              type="submit"
              id="search-pill-find-btn"
              className="text-black/40 font-bold text-[10px] md:text-xs tracking-widest hover:text-black transition-colors uppercase shrink-0 border-none bg-none outline-none pr-1 md:pr-3 cursor-pointer"
            >
              FIND
            </button>
          </form>

          <GlassButton 
            onClick={handleLocateCenter}
            disabled={isLocatingGps}
            size="icon"
            className="h-12 w-12 md:h-16 md:w-16 rounded-full shrink-0 flex items-center justify-center shadow-lg"
            title={isLocatingGps ? "Detecting current location..." : "Use my current location"}
            aria-label={isLocatingGps ? "Detecting current location" : "Use my current location"}
          >
            <Navigation size={16} className={`text-black text-center rotate-45 transform -translate-x-0.5 translate-y-0.5 md:w-[20px] md:h-[20px] ${isLocatingGps ? "animate-pulse opacity-60" : ""}`} />
          </GlassButton>
        </div>

        {/* Logged In Glass Popup underneath the search bar (matches Book a Service button design) */}
        <AnimatePresence>
          {showLoggedInPopup && (
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="mt-2.5 flex justify-center pointer-events-auto"
              role="status"
              aria-live="polite"
            >
              <GlassButton
                type="button"
                size="sm"
                onClick={() => setShowLoggedInPopup(false)}
                className="rounded-full px-6 text-[10px] font-black uppercase tracking-widest text-[#1A1830] border-none cursor-pointer whitespace-nowrap shrink-0"
              >
                <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                <span>Logged in</span>
              </GlassButton>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Live Problem-to-Service Match Preview */}
        {showProblemSuggestions && problemSearchResult?.recognized && problemSearchResult.primaryCategory && (
          <div className="w-full mt-2 liquid-glass-dropdown rounded-3xl overflow-y-auto max-h-64 p-2 flex flex-col gap-1 text-left">
            <div className="px-3 py-1 text-[9px] font-black text-black/45 uppercase tracking-widest border-b border-black/5">
              Matched Service Trade
            </div>
            <button
              type="button"
              onMouseDown={() => void handleSearchMatch(searchVal)}
              className="w-full text-left p-2.5 rounded-2xl flex items-start gap-2.5 text-xs hover:bg-[#1A1830]/85 hover:text-white transition-colors duration-150 group border-none bg-transparent cursor-pointer text-[#1A1830]"
            >
              <Wrench size={14} className="text-black shrink-0 mt-0.5 group-hover:text-white transition-colors" />
              <div className="min-w-0 flex-1">
                <div className="font-extrabold text-xs leading-tight truncate">
                  {problemSearchResult.issueLabel} — {problemSearchResult.primaryCategory.name}
                </div>
                <div className="text-[10px] leading-tight opacity-70 truncate mt-0.5 group-hover:text-white/80">
                  Recommended: {problemSearchResult.suggestedService} ({problemSearchResult.matchedProviders.length} provider{problemSearchResult.matchedProviders.length === 1 ? "" : "s"} available)
                </div>
              </div>
              <ArrowRight size={14} className="shrink-0 self-center opacity-60 group-hover:opacity-100" />
            </button>
          </div>
        )}

        {/* Problem Search Guidance Alert */}
        {locationSearchError && (
          <div className="w-full mt-2 px-4 py-2.5 bg-amber-50/95 backdrop-blur-xl border border-amber-200 rounded-2xl shadow-lg flex items-center justify-between gap-2 text-left">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-950 min-w-0">
              <AlertCircle size={14} className="text-amber-700 shrink-0" />
              <span className="line-clamp-2">{locationSearchError}</span>
            </div>
            <button
              type="button"
              onClick={() => setLocationSearchError(null)}
              className="p-1 rounded-lg hover:bg-amber-100 text-amber-800 border-none bg-transparent cursor-pointer shrink-0"
              title="Dismiss message"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Draggable Pin Refinement Confirmation Pill */}
        {(isResolvingPin || pendingPinLocation) && (
          <div className="w-full mt-2 px-4 py-2.5 liquid-glass-dropdown rounded-2xl flex flex-wrap items-center justify-between gap-2 text-left">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-7 h-7 rounded-full bg-[#7C3AED]/10 text-[#7C3AED] flex items-center justify-center shrink-0">
                <MapPin size={14} />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-wider text-black/45">
                  {isResolvingPin ? "Resolving Pinned Address..." : "Confirm Dropped Pin Location"}
                </div>
                {pendingPinLocation && (
                  <div className="text-xs font-bold text-[#1A1830] truncate">
                    {pendingPinLocation.address}{" "}
                    <span className="text-[10px] font-mono text-black/45">
                      ({pendingPinLocation.lat.toFixed(5)}, {pendingPinLocation.lng.toFixed(5)})
                    </span>
                  </div>
                )}
              </div>
            </div>
            {pendingPinLocation && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPendingPinLocation(null)}
                  className="px-3 py-1.5 rounded-xl liquid-glass-btn text-[#1A1830] text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPendingPin}
                  className="px-3 py-1.5 rounded-xl liquid-glass-btn-dark text-[10px] font-bold uppercase tracking-wider cursor-pointer flex items-center gap-1"
                >
                  <Check size={12} /> Confirm Location
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. SEAMLESS FLOATING ACTION DRAWERS (Service category selection, provider choice & flow) */}
      <div className="absolute md:top-[106px] md:left-6 md:bottom-6 md:right-auto bottom-24 left-4 right-4 top-auto z-30 pointer-events-none flex flex-col justify-end items-start">
        <AnimatePresence mode="wait">
          {activeTab === "explore" && (
            <motion.div
              initial={{ x: -100, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -100, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto w-full md:w-96 max-h-[72vh] md:max-h-[calc(100vh-140px)] rounded-[2rem] md:rounded-[2.5rem] flex flex-col p-5 md:p-6 overflow-hidden liquid-glass-premium shadow-2xl md:shadow-none"
            >
              {/* Header with clear filter option */}
              <div className="flex items-center justify-between mb-3 shrink-0">
                <span className="text-xs font-semibold text-black/50">
                  Browse Services
                </span>
                {activeSearchQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="text-[10px] font-extrabold text-black/60 hover:text-black flex items-center gap-1 cursor-pointer border-none bg-transparent"
                    title="Clear active filter"
                  >
                    <span>Clear: "{activeSearchQuery}"</span>
                    <X size={12} />
                  </button>
                )}
              </div>

              {!selectedCategory ? (
                // Step A: Browse Categories
                <div className="flex flex-col h-full overflow-hidden">
                  <div className="mb-4">
                    <h2 className="text-2xl font-black tracking-tight text-black font-heading leading-tight">
                      {activeSearchQuery ? `Matches for "${activeSearchQuery}"` : "What do you need help with?"}
                    </h2>
                    <p className="text-xs text-black/45 font-medium mt-1">
                      {activeSearchQuery 
                        ? "Pick a matching category below or describe your household problem in search."
                        : "Pick a category below or use search to describe your household problem."}
                    </p>
                  </div>

                  <div className="flex-1 overflow-y-auto pr-1 space-y-3.5 scrollbar-thin">
                    {CATEGORIES.map((cat) => {
                      const IconComponent = cat.id === "plumbing" ? Wrench : cat.id === "electrical" ? Zap : cat.id === "cleaning" ? Droplets : cat.id === "gardening" ? Sprout : Hammer;
                      return (
                        <motion.div
                          key={cat.id}
                          onClick={() => setSelectedCategory(cat)}
                          whileHover={{ scale: 1.015, y: -2 }}
                          whileTap={{ scale: 0.98 }}
                          transition={{ type: "spring", stiffness: 450, damping: 28 }}
                          className="flex items-start gap-4 p-4 rounded-3xl liquid-glass-surface hover:bg-[#1A1830]/85 hover:text-white hover:border-white/25 hover:shadow-lg transition-all duration-150 cursor-pointer group"
                        >
                          <div className="w-10 h-10 rounded-2xl liquid-glass-btn-dark flex items-center justify-center transition-transform group-hover:scale-110 group-hover:bg-white/95 group-hover:text-[#1A1830] shrink-0">
                            <IconComponent size={18} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="text-base font-bold tracking-tight mb-0.5">
                              {cat.name}
                            </h3>
                            <p className="text-xs text-black/40 font-normal group-hover:text-white/60 leading-normal line-clamp-2">
                              {cat.description}
                            </p>
                          </div>
                          <ArrowRight size={16} className="text-black/20 group-hover:text-white/80 self-center shrink-0 translate-x-0 group-hover:translate-x-1 transition-all" />
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              ) : !selectedService ? (
                // Step B: Pick Specific Service under Category
                <div className="flex flex-col h-full overflow-hidden">
                  <div className="mb-4">
                    <motion.button 
                      onClick={() => setSelectedCategory(null)}
                      whileHover={{ x: -2 }}
                      whileTap={{ scale: 0.97 }}
                      transition={{ type: "spring", stiffness: 450, damping: 28 }}
                      className="text-xs font-bold tracking-wider text-black/40 hover:text-black flex items-center gap-1.5 mb-2 cursor-pointer border-none bg-transparent outline-none p-0"
                    >
                      <ArrowLeft size={13} /> Back to categories
                    </motion.button>
                    <h2 className="text-2xl font-black tracking-tight text-black font-heading leading-tight">
                      {selectedCategory.name} Services
                    </h2>
                  </div>

                  <div className="flex-1 overflow-y-auto pr-1 space-y-2.5">
                    {selectedCategory.services.map((srv) => (
                      <motion.button
                        key={srv}
                        onClick={() => setSelectedService(srv)}
                        whileHover={{ scale: 1.015, y: -1 }}
                        whileTap={{ scale: 0.98 }}
                        transition={{ type: "spring", stiffness: 450, damping: 28 }}
                        className="w-full text-left p-4 rounded-2xl liquid-glass-surface hover:bg-[#1A1830]/85 hover:text-white hover:border-white/25 transition-all duration-150 font-bold text-sm tracking-tight flex items-center justify-between cursor-pointer text-[#1A1830]"
                      >
                        {srv}
                        <ArrowRight size={14} className="opacity-40" />
                      </motion.button>
                    ))}
                  </div>
                </div>
              ) : !selectedProvider ? (
                // Step C: Choose Best Local Provider Match
                <div className="flex flex-col h-full overflow-hidden">
                  <div className="mb-4">
                    <motion.button 
                      onClick={() => setSelectedService(null)}
                      whileHover={{ x: -2 }}
                      whileTap={{ scale: 0.97 }}
                      transition={{ type: "spring", stiffness: 450, damping: 28 }}
                      className="text-xs font-bold tracking-wider text-black/40 hover:text-black flex items-center gap-1.5 mb-2 cursor-pointer border-none bg-transparent outline-none p-0"
                    >
                      <ArrowLeft size={13} /> Back to {selectedCategory.name}
                    </motion.button>
                    <h2 className="text-2xl font-black tracking-tight text-black font-heading leading-tight">
                      {selectedService}
                    </h2>
                    <p className="text-xs text-black/40 font-medium mt-1">
                      Available professionals near you in {userLocation.suburb || userLocation.city || userLocation.name}.
                    </p>
                    {problemSearchResult?.recognized && activeSearchQuery && (
                      <div className="mt-2 px-3 py-1.5 rounded-xl bg-black/5 border border-black/10 text-[11px] font-semibold text-black/75">
                        {problemSearchResult.summaryText}
                      </div>
                    )}
                    {routesError && (
                      <p className="text-[11px] text-amber-700 font-semibold mt-1">
                        {routesError}
                      </p>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto pr-1 space-y-3.5 scrollbar-thin">
                    {filteredProviders.length === 0 && (
                      <div className="p-5 rounded-3xl liquid-glass-surface text-center space-y-2">
                        <MapPin size={22} className="mx-auto text-black/30" />
                        <p className="text-xs font-bold text-black/75">
                          No registered {selectedCategory.name.toLowerCase()} providers within service range of {userLocation.suburb || userLocation.city || userLocation.name}.
                        </p>
                        <p className="text-[11px] text-black/45 leading-relaxed">
                          Try moving your pin or searching another nearby South African suburb.
                        </p>
                      </div>
                    )}
                    {filteredProviders.map((p) => (
                      <motion.div
                        key={p.id}
                        onClick={() => {
                          setSelectedProvider(p);
                          centerOnCoord(p.lat, p.lng);
                        }}
                        whileHover={{ scale: 1.015, y: -2 }}
                        whileTap={{ scale: 0.985 }}
                        transition={{ type: "spring", stiffness: 450, damping: 28 }}
                        className={`p-4 rounded-3xl transition-all duration-150 cursor-pointer flex flex-col gap-3 group relative ${
                          p.isOffline 
                            ? "liquid-glass-surface border border-stone-200/70 opacity-70 hover:opacity-100" 
                            : p.isBusy 
                              ? "liquid-glass-surface border border-amber-300/60 hover:border-amber-400/80" 
                              : "liquid-glass-surface hover:bg-white/75 hover:border-white/95 hover:shadow-md"
                        }`}
                      >
                        <div className="flex gap-3.5 items-start justify-between">
                          <div className="flex gap-3.5 items-start min-w-0">
                            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden ${p.isOffline ? "bg-stone-200 text-stone-500" : "bg-black/5 text-black"}`}>
                              {p.logoUrl || p.profileImageUrl ? (
                                <img
                                  src={p.logoUrl || p.profileImageUrl}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                p.name.split(" ").map(n => n[0]).join("").slice(0, 2)
                              )}
                            </div>
                            <div className="min-w-0">
                              <h3 className={`text-sm font-black leading-tight ${p.isOffline ? "text-stone-500 line-through" : "text-black"}`}>
                                {p.name}
                              </h3>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-black/55 font-medium mt-1 tabular-nums">
                                <StarRatingDisplay rating={p.rating} count={p.reviewsCount} size="sm" />
                                <span aria-hidden="true">/</span>
                                <span className="text-black font-semibold">
                                  {typeof p.distanceKm === "number"
                                    ? `${p.distanceKm.toFixed(1)} km`
                                    : isCalculatingRoutes
                                    ? "Calculating..."
                                    : "Driving distance unavailable"}
                                </span>
                                <span aria-hidden="true">/</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setReviewsModalProvider(p);
                                  }}
                                  className="text-black/65 hover:text-black underline underline-offset-2 font-semibold cursor-pointer border-none bg-transparent p-0 text-[11px]"
                                >
                                  Reviews
                                </button>
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0 text-[11px] font-semibold">
                            {p.isOffline ? (
                              <span className="text-stone-500">Offline</span>
                            ) : p.isBusy ? (
                              <span className="text-amber-700">On a Job</span>
                            ) : p.featured ? (
                              <span className="text-black/60">Featured</span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-black/5 pt-3 mt-1 text-xs font-medium text-black/60">
                          <div className="flex items-center gap-1.5">
                            <Clock size={12} className="text-black/40" />
                            <span className="font-bold text-black">
                              {p.isOffline
                                ? "Unavailable"
                                : p.isBusy
                                ? "Busy Now"
                                : p.etaLabel
                                ? p.etaLabel
                                : isCalculatingRoutes
                                ? "Calculating ETA..."
                                : "Driving ETA unavailable"}
                            </span>
                          </div>
                          <div className="text-right tabular-nums">
                            {p.priceHour > 0 ? (
                              <>
                                <span className="text-base font-black text-black">R{p.priceHour}</span>/hr
                              </>
                            ) : (
                              <span className="text-xs font-bold text-black/75">Set on completion</span>
                            )}
                          </div>
                        </div>

                        {p.isBusy && !p.isOffline && (() => {
                          const nearest = getNearestAvailableProvider(p);
                          return nearest ? (
                            <div className="mt-1 text-[11px] text-amber-800 bg-amber-50/70 p-2.5 rounded-xl border border-amber-200/45 font-medium leading-normal">
                              Currently on another job. Nearest available: <strong className="font-bold text-black underline cursor-pointer hover:text-black/70" onClick={(e) => {
                                e.stopPropagation();
                                setSelectedProvider(nearest.provider);
                                centerOnCoord(nearest.provider.lat, nearest.provider.lng);
                              }}>{nearest.provider.name}</strong> ({typeof nearest.distanceKm === "number" ? `${nearest.distanceKm.toFixed(1)} km away` : "Driving distance unavailable"}).
                            </div>
                          ) : (
                            <div className="mt-1 text-[11px] text-amber-800 bg-amber-50/70 p-2.5 rounded-xl border border-amber-200/45 font-medium leading-normal">
                              Currently on another job. No other available specialists nearby.
                            </div>
                          );
                        })()}
                      </motion.div>
                    ))}
                  </div>
                </div>
              ) : !newBookingSuccess ? (
                // Step D: Booking Schedule & Confirmation details
                <div className="flex flex-col h-full overflow-hidden">
                  <div className="mb-4 shrink-0">
                    <button 
                      onClick={() => setSelectedProvider(null)}
                      className="text-xs font-bold tracking-wider text-black/40 hover:text-black flex items-center gap-1.5 mb-2 cursor-pointer"
                    >
                      <ArrowLeft size={13} /> Back to provider listings
                    </button>
                    <h2 className="text-2xl font-black tracking-tight text-black font-heading leading-tight">
                      Confirm Booking
                    </h2>
                    <p className="text-xs text-black/40 font-medium mt-1">
                      Set details to sync booking with <span className="font-extrabold text-black">{selectedProvider.name}</span>.
                    </p>
                  </div>

                  <form onSubmit={processBooking} className="flex-1 overflow-y-auto pr-1 space-y-4 pb-2">
                    <div className="p-3 liquid-glass-surface rounded-2xl space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-[10px] font-black uppercase text-black/40 tracking-wider">Service Selected</div>
                          <div className="text-sm font-black text-black leading-tight mt-0.5">{selectedService}</div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="text-[10px] font-black uppercase text-black/40 tracking-wider">Pricing</div>
                          <div className="text-sm font-black text-black leading-tight mt-0.5">
                            {selectedProvider.priceHour > 0 ? `${formatZar(selectedProvider.priceHour, 0)}/hr` : "Set on completion"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-black/5">
                        <StarRatingDisplay
                          rating={selectedProvider.rating}
                          count={selectedProvider.reviewsCount}
                          size="sm"
                          showCountLabel
                        />
                        <button
                          type="button"
                          onClick={() => setReviewsModalProvider(selectedProvider)}
                          className="text-[11px] font-semibold text-black hover:text-black/70 underline underline-offset-2 cursor-pointer border-none bg-transparent p-0"
                        >
                          Read customer reviews
                        </button>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-black/5 text-[11px] font-semibold text-emerald-700 tabular-nums">
                        <span className="flex items-center gap-1"><Clock size={11} /> Auto-calculated ETA</span>
                        <span>
                          {(() => {
                            const route = routeDistancesByProviderId[selectedProvider.id];
                            if (route?.available && typeof route.distanceKm === "number" && route.etaLabel) {
                              return `${route.distanceKm.toFixed(1)} km • ${route.etaLabel}`;
                            }
                            if (isCalculatingRoutes && !route) {
                              return "Calculating driving distance...";
                            }
                            return "Driving distance unavailable";
                          })()}
                        </span>
                      </div>
                    </div>

                    {selectedProvider.isBusy && (() => {
                      const nearest = getNearestAvailableProvider(selectedProvider);
                      return (
                        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col gap-3">
                          <div className="flex gap-2.5 items-start text-amber-950">
                            <span className="p-1.5 rounded bg-amber-100 text-amber-700 shrink-0 select-none flex items-center justify-center">
                              <Info size={14} />
                            </span>
                            <div>
                              <div className="text-xs font-black leading-tight uppercase tracking-wider">Currently Busy & Unavailable</div>
                              <p className="text-[10.5px] font-medium leading-relaxed mt-1 text-amber-800">
                                {selectedProvider.name} is currently busy on an active job. You cannot book them for immediate/today service.
                              </p>
                            </div>
                          </div>

                          {nearest ? (
                            <div className="border-t border-amber-200/50 pt-3 flex flex-col gap-2.5">
                              <p className="text-[10px] text-amber-700/85 font-semibold uppercase tracking-wider">Nearest Available Provider</p>
                              <div className="p-3 liquid-glass-surface rounded-xl flex items-center justify-between">
                                <div>
                                  <div className="text-xs font-bold text-black">{nearest.provider.name}</div>
                                  <div className="text-[10px] text-black/55 font-medium mt-0.5 flex items-center gap-1.5 tabular-nums">
                                    <span className="text-yellow-500 font-bold flex items-center gap-0.5">
                                      <Star size={10} className="fill-yellow-400 text-yellow-500" /> {nearest.provider.rating}
                                    </span>
                                    <span>/</span>
                                    <span>
                                      {typeof nearest.distanceKm === "number"
                                        ? `${nearest.distanceKm.toFixed(1)} km away`
                                        : "Driving distance unavailable"}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-sm font-bold text-black tabular-nums">
                                    {nearest.provider.priceHour > 0 ? `${formatZar(nearest.provider.priceHour, 0)}/hr` : "Set on completion"}
                                  </div>
                                  <div className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                                    {nearest.etaLabel || (isCalculatingRoutes ? "Calculating ETA..." : "Driving ETA unavailable")}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedProvider(nearest.provider);
                                  centerOnCoord(nearest.provider.lat, nearest.provider.lng);
                                }}
                                className="w-full py-2.5 rounded-xl liquid-glass-btn-dark font-extrabold text-[10px] uppercase tracking-widest cursor-pointer"
                              >
                                Switch to {nearest.provider.name} & Confirm Book
                              </button>
                            </div>
                          ) : (
                            <p className="text-[10px] text-amber-700/80 font-semibold italic border-t border-amber-200/50 pt-2.5">
                              No alternative available professionals are currently found in this category. You might select a future day (e.g., Tomorrow/Friday) to request them in advance.
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {selectedProvider.isOffline && (() => {
                      const nearest = getNearestAvailableProvider(selectedProvider);
                      return (
                        <div className="p-4 bg-stone-50 border border-stone-250 rounded-2xl flex flex-col gap-3">
                          <div className="flex gap-2.5 items-start text-stone-950">
                            <span className="p-1.5 rounded bg-stone-100 text-stone-600 shrink-0 select-none flex items-center justify-center">
                              <Info size={14} />
                            </span>
                            <div>
                              <div className="text-xs font-black leading-tight uppercase tracking-wider">Currently Offline</div>
                              <p className="text-[10.5px] font-medium leading-relaxed mt-1 text-stone-600">
                                {selectedProvider.name} is currently offline and unavailable for instant service. You cannot book them while they are offline.
                              </p>
                            </div>
                          </div>

                          {nearest ? (
                            <div className="border-t border-stone-200/50 pt-3 flex flex-col gap-2.5">
                              <p className="text-[10px] text-stone-600/85 font-semibold uppercase tracking-wider">Nearest Available Provider</p>
                              <div className="p-3 liquid-glass-surface rounded-xl flex items-center justify-between">
                                <div>
                                  <div className="text-xs font-bold text-black">{nearest.provider.name}</div>
                                  <div className="text-[10px] text-black/55 font-medium mt-0.5 flex items-center gap-1.5 tabular-nums">
                                    <span className="text-yellow-500 font-bold flex items-center gap-0.5">
                                      <Star size={10} className="fill-yellow-400 text-yellow-500" /> {nearest.provider.rating}
                                    </span>
                                    <span>/</span>
                                    <span>
                                      {typeof nearest.distanceKm === "number"
                                        ? `${nearest.distanceKm.toFixed(1)} km away`
                                        : "Driving distance unavailable"}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-sm font-bold text-black tabular-nums">
                                    {nearest.provider.priceHour > 0 ? `${formatZar(nearest.provider.priceHour, 0)}/hr` : "Set on completion"}
                                  </div>
                                  <div className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                                    {nearest.etaLabel || (isCalculatingRoutes ? "Calculating ETA..." : "Driving ETA unavailable")}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedProvider(nearest.provider);
                                  centerOnCoord(nearest.provider.lat, nearest.provider.lng);
                                }}
                                className="w-full py-2.5 rounded-xl liquid-glass-btn-dark font-extrabold text-[10px] uppercase tracking-widest cursor-pointer"
                              >
                                Switch to {nearest.provider.name} & Confirm Book
                              </button>
                            </div>
                          ) : (
                            <p className="text-[10px] text-stone-600/80 font-semibold italic border-t border-stone-200/50 pt-2.5">
                              No alternative available professionals are currently found in this category. You might select a future day (e.g., Tomorrow/Friday) to request them in advance.
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase tracking-wider text-black/40">Select Day</label>
                      <div className="grid grid-cols-3 gap-2">
                        {upcomingBookingDates.map((dateOpt, idx) => {
                          const isDisabledDay = idx === 0 && todayEnded;
                          return (
                            <button
                              key={dateOpt}
                              type="button"
                              disabled={isDisabledDay}
                              title={isDisabledDay ? "No remaining time slots available today" : undefined}
                              onClick={() => {
                                setBookingDate(dateOpt);
                                if (useCustomBookingTime) {
                                  if (idx === 0 && isBookingSlotPast(dateOpt, formatTime24To12(customBookingTime24), currentNowMs)) {
                                    const nextCustom = getNextUpcomingTime24(currentNowMs);
                                    if (nextCustom) {
                                      setCustomBookingTime24(nextCustom);
                                      setBookingTime(formatTime24To12(nextCustom));
                                    }
                                  }
                                  return;
                                }
                                const firstOpen = BOOKING_TIME_SLOTS.find(
                                  (slot) => !isBookingSlotPast(dateOpt, slot, currentNowMs)
                                );
                                if (firstOpen) {
                                  setBookingTime(firstOpen);
                                } else {
                                  const nextCustom = getNextUpcomingTime24(currentNowMs) || "18:00";
                                  setUseCustomBookingTime(true);
                                  setCustomBookingTime24(nextCustom);
                                  setBookingTime(formatTime24To12(nextCustom));
                                }
                              }}
                              className={`py-2 rounded-xl text-center text-[11px] font-black transition-all ${
                                isDisabledDay
                                  ? "border border-black/5 bg-white/30 text-black/30 cursor-not-allowed line-through"
                                  : bookingDate === dateOpt
                                    ? "liquid-glass-btn-dark cursor-pointer"
                                    : "liquid-glass-btn text-[#1A1830] cursor-pointer"
                              }`}
                            >
                              {dateOpt.split(",")[0]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-wider text-black/40 flex items-center justify-between">
                        <span>Arrival Time</span>
                        <span className="font-semibold normal-case tracking-normal text-black/40 tabular-nums">
                          Now {new Date(currentNowMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {BOOKING_TIME_SLOTS.map((timeOpt) => {
                          const slotPassed = isBookingSlotPast(bookingDate, timeOpt, currentNowMs);
                          const isSelected = !useCustomBookingTime && bookingTime === timeOpt;
                          return (
                            <button
                              key={timeOpt}
                              type="button"
                              disabled={slotPassed}
                              title={slotPassed ? "This time slot has already passed" : undefined}
                              onClick={() => {
                                setUseCustomBookingTime(false);
                                setBookingTime(timeOpt);
                                setBookingError("");
                              }}
                              className={`py-2 rounded-xl text-center text-[11px] font-black transition-all ${
                                slotPassed
                                  ? "border border-black/5 bg-white/30 text-black/30 cursor-not-allowed line-through"
                                  : isSelected
                                    ? "liquid-glass-btn-dark cursor-pointer"
                                    : "liquid-glass-btn text-[#1A1830] cursor-pointer"
                              }`}
                            >
                              {timeOpt}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            setUseCustomBookingTime(true);
                            setBookingError("");
                            const initialCustom =
                              bookingDate === upcomingBookingDates[0] &&
                              isBookingSlotPast(bookingDate, formatTime24To12(customBookingTime24), currentNowMs)
                                ? getNextUpcomingTime24(currentNowMs) || getCurrentTime24(currentNowMs)
                                : customBookingTime24 || "09:00";
                            setCustomBookingTime24(initialCustom);
                            setBookingTime(formatTime24To12(initialCustom));
                          }}
                          className={`py-2 rounded-xl text-center text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                            useCustomBookingTime
                              ? "liquid-glass-btn-dark"
                              : "liquid-glass-btn text-[#1A1830]"
                          }`}
                        >
                          <Clock size={11} />
                          <span>Custom</span>
                        </button>
                      </div>

                      {useCustomBookingTime && (
                        <div className="p-2.5 rounded-2xl liquid-glass-surface space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-black/65">Pick custom time</span>
                            <input
                              type="time"
                              aria-label="Custom arrival time"
                              min={bookingDate === upcomingBookingDates[0] ? getCurrentTime24(currentNowMs) : undefined}
                              value={customBookingTime24}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCustomBookingTime24(val);
                                if (val) {
                                  setBookingTime(formatTime24To12(val));
                                }
                                setBookingError("");
                              }}
                              className="px-3 py-1.5 rounded-xl liquid-glass-input text-xs font-black text-[#1A1830] tabular-nums"
                            />
                          </div>
                          {customBookingTime24 &&
                            isBookingSlotPast(bookingDate, formatTime24To12(customBookingTime24), currentNowMs) && (
                              <p className="text-[10px] font-bold text-red-600">
                                Selected time has already passed today. Choose an upcoming time.
                              </p>
                            )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 relative">
                      <label className="text-[10px] font-black uppercase tracking-wider text-black/40">Address Location</label>
                      <div className="relative">
                        <input
                          type="text"
                          required
                          value={bookingAddress}
                          onFocus={handleAddressInputFocus}
                          onChange={(e) => handleAddressInputChange(e.target.value)}
                          onBlur={() => {
                            // Delay slightly to let clicks register on suggestions
                            setTimeout(() => setShowSuggestions(false), 200);
                          }}
                          className="w-full text-xs font-semibold liquid-glass-input p-3 rounded-xl text-[#1A1830] placeholder:text-black/30"
                          placeholder="Type or select address..."
                        />
                        {showSuggestions && addressSuggestions.length > 0 && (
                          <div className="absolute left-0 right-0 top-full mt-1.5 z-50 liquid-glass-dropdown rounded-2xl overflow-y-auto max-h-44 p-1.5 flex flex-col gap-1 transition-all duration-200">
                            <div className="px-2 py-1 text-[9px] font-black text-black/40 uppercase tracking-wider border-b border-black/5 pb-1">Suggested Locations</div>
                            {addressSuggestions.map((option, idx) => {
                              const title = option.kind === "place" ? option.suggestion.mainText : option.place.name;
                              const sub = option.kind === "place" ? option.suggestion.secondaryText : option.place.address;
                              const key = option.kind === "place" ? option.suggestion.placeId : `${option.place.address}-${idx}`;
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  onMouseDown={() => void handleSelectSuggestion(option)}
                                  className="w-full text-left p-2 rounded-xl flex items-start gap-2 h-auto text-xs hover:bg-[#1A1830]/85 hover:text-white transition-colors duration-200 group border-none bg-transparent cursor-pointer text-[#1A1830]"
                                >
                                  <MapPin size={14} className="text-black shrink-0 mt-0.5 group-hover:text-white transition-colors" />
                                  <div className="min-w-0">
                                    <div className="font-extrabold text-[11px] leading-tight truncate">{title}</div>
                                    <div className="text-[9.5px] leading-tight opacity-70 truncate mt-0.5">{sub}</div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase tracking-wider text-black/40">Mobile Contact</label>
                      <input
                        type="text"
                        required
                        value={bookingPhone}
                        onChange={(e) => {
                          setBookingPhone(e.target.value);
                          if (bookingError) setBookingError("");
                        }}
                        placeholder="+27 82 555 1234"
                        className="w-full text-xs font-semibold liquid-glass-input p-3 rounded-xl text-[#1A1830]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase tracking-wider text-black/40">Optional Notes for Professional</label>
                      <textarea
                        value={bookingNotes}
                        onChange={(e) => {
                          setBookingNotes(e.target.value);
                          if (bookingError) setBookingError("");
                        }}
                        placeholder="e.g. Please bring extra 10mm pipe extension"
                        className="w-full text-xs font-semibold liquid-glass-input p-3 rounded-xl text-[#1A1830] h-16 resize-none"
                      />
                    </div>

                    {bookingEligibility && !bookingEligibility.allowed && (
                      <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex flex-col gap-3">
                        <div className="flex gap-2.5 items-start text-red-950">
                          <span className="p-1.5 rounded bg-red-100 text-red-700 shrink-0 flex items-center justify-center">
                            <ShieldAlert size={14} />
                          </span>
                          <div>
                            <div className="text-xs font-black leading-tight uppercase tracking-wider">
                              Booking Temporarily Restricted
                            </div>
                            <p className="text-[11px] font-medium leading-relaxed mt-1 text-red-800">
                              {bookingEligibility.reason ||
                                `You have an overdue unpaid invoice with ${selectedProvider.name}. Please resolve it to continue booking with this business.`}
                            </p>
                            {bookingEligibility.restrictingInvoice && (
                              <p className="text-[10.5px] font-bold text-red-900 mt-1.5 tabular-nums">
                                Invoice #{bookingEligibility.restrictingInvoice.invoiceNumber} • $
                                {Number(bookingEligibility.restrictingInvoice.total || 0).toFixed(2)}
                                {bookingEligibility.restrictingInvoice.dueDate
                                  ? ` • Due ${new Date(bookingEligibility.restrictingInvoice.dueDate).toLocaleDateString()}`
                                  : ""}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1 border-t border-red-200/60">
                          {bookingEligibility.restrictingInvoice && (() => {
                            const rInv = bookingEligibility.restrictingInvoice!;
                            const matchedBooking =
                              customerBookings.find((b) => b.id === rInv.bookingId) ||
                              bookings.find((b) => b.id === rInv.bookingId) ||
                              ({
                                id: rInv.bookingId,
                                serviceName: selectedService || "Service",
                                providerName: selectedProvider.name,
                                providerPhone: selectedProvider.phone,
                                priceHour: selectedProvider.priceHour || 0,
                                status: "completed",
                                scheduledTime: "",
                                address: bookingAddress,
                                notes: "",
                                providerId: selectedProvider.id,
                                invoice: {
                                  id: rInv.id,
                                  bookingId: rInv.bookingId,
                                  invoiceNumber: rInv.invoiceNumber,
                                  createdAt: new Date().toISOString(),
                                  pricingMode: "flat",
                                  hoursWorked: 0,
                                  hourlyRate: 0,
                                  laborTotal: rInv.total,
                                  items: [],
                                  subtotal: rInv.total,
                                  tax: 0,
                                  total: rInv.total,
                                  dueDate: rInv.dueDate,
                                  paymentReference: rInv.paymentReference,
                                  status: rInv.status as BookingInvoice["status"]
                                }
                              });
                            return (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void openClientInvoiceModal(matchedBooking)}
                                  className="px-3 py-2 rounded-xl liquid-glass-btn-danger text-[10px] font-black uppercase tracking-wider cursor-pointer flex items-center gap-1.5"
                                >
                                  <Receipt size={12} /> View Invoice
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void openClientInvoiceModal(matchedBooking, "proof")}
                                  className="px-3 py-2 rounded-xl liquid-glass-btn-dark text-[10px] font-black uppercase tracking-wider cursor-pointer flex items-center gap-1.5"
                                >
                                  <Upload size={12} /> Upload Proof of Payment
                                </button>
                              </>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={() => {
                              openBusinessConversation(
                                selectedProvider.id,
                                selectedProvider.name,
                                bookingEligibility.restrictingInvoice?.bookingId ||
                                  customerBookings.find((b) => b.providerId === selectedProvider.id)?.id
                              );
                            }}
                            className="px-3 py-2 rounded-xl liquid-glass-btn text-[#1A1830] text-[10px] font-black uppercase tracking-wider cursor-pointer flex items-center gap-1.5"
                          >
                            <MessageSquare size={12} /> Contact Business
                          </button>
                        </div>
                      </div>
                    )}

                    {bookingError && (
                      <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs font-bold text-red-700">
                        <AlertCircle size={14} className="shrink-0" /> {bookingError}
                      </div>
                    )}

                    <Button
                      type="submit"
                      disabled={
                        selectedProvider.isOffline ||
                        (selectedProvider.isBusy && bookingDate === upcomingBookingDates[0]) ||
                        isCheckingEligibility ||
                        Boolean(bookingEligibility && !bookingEligibility.allowed)
                      }
                      className={`w-full py-5 rounded-full text-xs font-bold uppercase tracking-widest transition-all mt-2 cursor-pointer ${
                        selectedProvider.isOffline ||
                        (selectedProvider.isBusy && bookingDate === upcomingBookingDates[0]) ||
                        Boolean(bookingEligibility && !bookingEligibility.allowed)
                          ? "bg-white/40 backdrop-blur-md text-black/35 cursor-not-allowed border border-black/10 hover:bg-white/40"
                          : "liquid-glass-btn-dark"
                      }`}
                    >
                      {selectedProvider.isOffline
                        ? "Provider Offline/Unavailable"
                        : selectedProvider.isBusy && bookingDate === upcomingBookingDates[0]
                          ? "Provider Unavailable Today"
                          : bookingEligibility && !bookingEligibility.allowed
                            ? "Resolve Overdue Invoice to Book"
                            : isCheckingEligibility
                              ? "Checking Eligibility..."
                              : "Confirm Booking"}
                    </Button>
                  </form>
                </div>
              ) : (
                // Step E: Core Booking Complete Confirmation Message
                <div className="flex flex-col h-full items-center justify-center text-center py-6">
                  <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mb-6">
                    <CheckCircle2 size={32} />
                  </div>
                  <h2 className="text-2xl font-black tracking-tight text-black mb-2 leading-tight">
                    Booking Request Sent
                  </h2>
                  <p className="text-sm font-medium text-black/50 px-4 leading-relaxed max-w-sm">
                    Your request has been sent to <span className="font-bold text-black">{selectedProvider.name}</span>. They will review and accept shortly.
                  </p>

                  <div className="w-full liquid-glass-surface rounded-2xl p-4 my-6 text-left space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-black/50 font-bold">Service:</span>
                      <span className="font-extrabold">{selectedService}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-black/50 font-bold">Professional:</span>
                      <span className="font-extrabold">{selectedProvider.name}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-black/50 font-bold">Scheduled:</span>
                      <span className="font-extrabold">{bookingDate} at {bookingTime}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-medium text-emerald-800 bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200/50 mt-1.5">
                      <span className="text-emerald-700 font-black">Distance & ETA:</span>
                      <span className="font-extrabold text-emerald-700 tabular-nums">
                        {(() => {
                          const route = routeDistancesByProviderId[selectedProvider.id];
                          if (route?.available && typeof route.distanceKm === "number" && route.etaLabel) {
                            return `${route.distanceKm.toFixed(1)} km • ${route.etaLabel}`;
                          }
                          if (isCalculatingRoutes && !route) {
                            return "Calculating driving distance...";
                          }
                          return "Driving distance unavailable";
                        })()}
                      </span>
                    </div>
                  </div>

                  <div className="w-full space-y-2">
                    <button
                      onClick={() => {
                        setActiveTab("bookings");
                        setNewBookingSuccess(false);
                      }}
                      className="w-full py-4 text-xs font-black uppercase tracking-widest rounded-full liquid-glass-btn-dark cursor-pointer"
                    >
                      Track Live Status
                    </button>
                    <button
                      onClick={() => {
                        setNewBookingSuccess(false);
                        setSelectedProvider(null);
                        setSelectedService(null);
                        setSelectedCategory(null);
                      }}
                      className="w-full text-xs font-bold uppercase tracking-wider text-black/40 hover:text-black transition-all cursor-pointer py-2"
                    >
                      Book Another Service
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === "bookings" && currentUser && (
            <motion.div
              initial={{ x: -100, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -100, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto w-full md:w-96 max-h-[72vh] md:max-h-[calc(100vh-140px)] rounded-[2rem] md:rounded-[2.5rem] flex flex-col p-5 md:p-6 overflow-hidden liquid-glass-premium shadow-2xl md:shadow-none"
            >
              <div className="mb-4 shrink-0 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-2xl font-black tracking-tight text-black font-heading leading-tight">
                    My Bookings
                  </h2>
                  <p className="text-xs text-black/40 font-medium mt-1">
                    Live status and history of your service requests.
                  </p>
                </div>
                {removableHistoryBookings.length > 0 && (
                  <div className="shrink-0 pt-1">
                    {!confirmClearHistory ? (
                      <button
                        type="button"
                        onClick={() => setConfirmClearHistory(true)}
                        className="px-2.5 py-1.5 rounded-xl liquid-glass-btn hover:border-red-200 hover:text-red-700 text-[10px] font-bold uppercase tracking-wider text-[#1A1830]/65 cursor-pointer"
                      >
                        Clear History
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleClearBookingHistory}
                          className="px-2.5 py-1.5 rounded-xl liquid-glass-btn-danger-solid text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearHistory(false)}
                          className="px-2 py-1.5 rounded-xl liquid-glass-btn text-[10px] font-bold text-[#1A1830]/65 hover:text-[#1A1830] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>



              <div className="flex-1 overflow-y-auto pr-1 space-y-4">
                {visibleCustomerBookings.map((b) => (
                  <div
                    key={b.id}
                    className="p-4 rounded-3xl liquid-glass-surface flex flex-col gap-3"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-black text-black leading-tight text-base mb-0.5">
                          {b.serviceName}
                        </h3>
                        <p className="text-xs text-black/50 font-bold">{b.providerName}</p>
                      </div>
                      <span className={`text-xs font-semibold capitalize shrink-0 ${
                        b.status === "pending" ? "text-amber-700" :
                        b.status === "accepted" ? "text-blue-700" :
                        b.status === "en_route" ? "text-blue-700" :
                        b.status === "in_progress" ? "text-emerald-700" :
                        b.status === "cancelled" || b.status === "declined" ? "text-red-600" :
                        "text-black/55"
                      }`}>
                        {b.status.replace("_", " ")}
                      </span>
                    </div>

                    <div className="text-xs border-t border-black/5 pt-3 space-y-1.5 font-medium text-black/60">
                      <div className="flex items-center justify-between">
                        <span>Schedule:</span>
                        <span className="font-bold text-black tabular-nums">{b.scheduledTime}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Provider Contact:</span>
                        <span className="font-bold text-black tabular-nums">{b.providerPhone}</span>
                      </div>
                      {(() => {
                        const prov = allProviders.find((p) => p.id === b.providerId || p.name === b.providerName);
                        const pLat = prov && isValidCoordinate(prov.lat, prov.lng) ? prov.lat : b.providerLat;
                        const pLng = prov && isValidCoordinate(prov.lat, prov.lng) ? prov.lng : b.providerLng;
                        if (!isValidCoordinate(pLat, pLng)) {
                          return (
                            <div className="flex items-center justify-between text-emerald-800 bg-emerald-50/50 p-2 rounded-xl border border-emerald-500/15 mt-1">
                              <span className="font-semibold">Distance:</span>
                              <span className="font-bold text-emerald-700 tabular-nums">Driving distance unavailable</span>
                            </div>
                          );
                        }
                        const route = bookingRoutesById[b.id];
                        const shownEta =
                          b.etaMinutes !== undefined
                            ? b.etaMinutes
                            : route?.available
                            ? route.durationMinutes
                            : undefined;
                        return (
                          <>
                            <div className="flex items-center justify-between text-emerald-800 bg-emerald-50/50 p-2 rounded-xl border border-emerald-500/15 mt-1">
                              <span className="font-semibold">Distance:</span>
                              <span className="font-bold text-emerald-700 tabular-nums">
                                {route?.available && typeof route.distanceKm === "number"
                                  ? `${route.distanceKm.toFixed(2)} km`
                                  : isCalculatingBookingRoutes && !route
                                  ? "Calculating..."
                                  : "Driving distance unavailable"}
                              </span>
                            </div>
                            {b.status !== "completed" && (
                              <div className="flex items-center justify-between text-blue-700 font-bold bg-blue-50 p-2 rounded-xl border border-blue-200 mt-2.5 tabular-nums">
                                <span className="flex items-center gap-1.5">
                                  <Clock size={13} /> {b.status === "en_route" ? "Arriving in:" : "Estimated ETA:"}
                                </span>
                                <span>
                                  {shownEta !== undefined
                                    ? `${shownEta} mins`
                                    : isCalculatingBookingRoutes && !route
                                    ? "Calculating..."
                                    : "Driving ETA unavailable"}
                                </span>
                              </div>
                            )}
                          </>
                        );
                      })()}

                      {/* Job Completion Alert */}
                      {b.clientNotifiedOfCompletion && (
                        <div className="bg-emerald-50 border border-emerald-200/80 rounded-2xl p-2.5 flex items-center gap-2 text-xs text-emerald-800 font-semibold mt-2">
                          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                          <span>Service completed by {b.providerName}</span>
                        </div>
                      )}

                      {/* Invoice & Direct Payment Management Section */}
                      {(() => {
                        const inv = getEffectiveInvoice(b);
                        if (!inv) {
                          return b.status === "completed" ? (
                            <div className="liquid-glass-surface rounded-xl p-2.5 text-[11px] font-medium text-black/50 text-center mt-2">
                              Awaiting finalized invoice from {b.providerName}.
                            </div>
                          ) : null;
                        }
                        const statusInfo = getInvoiceStatusDisplay(inv);
                        return (
                          <div className="liquid-glass-surface rounded-2xl p-3.5 space-y-2.5 mt-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-black tabular-nums">
                                <Receipt size={14} />
                                <span>Invoice #{inv.invoiceNumber}</span>
                              </div>
                              <span className={`text-[10.5px] font-semibold flex items-center gap-1 text-right ${statusInfo.textClass}`}>
                                {inv.status === "paid" || inv.status === "arrangement_approved" ? (
                                  <CheckCircle2 size={12} />
                                ) : inv.status === "payment_submitted" ? (
                                  <FileCheck size={12} />
                                ) : (
                                  <AlertCircle size={12} />
                                )}
                                {statusInfo.label}
                              </span>
                            </div>

                            <div className="flex justify-between items-center text-xs text-black/70">
                              <span>Amount Billed:</span>
                              <span className="font-black text-sm text-black tabular-nums">
                                {formatZar(inv.total)}
                              </span>
                            </div>

                            {inv.dueDate && (
                              <div className="flex justify-between items-center text-[11px] text-black/55">
                                <span>Due Date:</span>
                                <span className="font-semibold text-black tabular-nums">
                                  {new Date(inv.dueDate).toLocaleDateString()}
                                </span>
                              </div>
                            )}

                            <p className="text-[11px] text-black/50">
                              {inv.pricingMode === "flat"
                                ? `${inv.serviceChargeLabel || b.serviceName || "Service Charge"} (${formatZar(inv.laborTotal)})`
                                : `${inv.hoursWorked} hrs labor`}
                              {inv.items && inv.items.length > 0 ? ` + ${inv.items.length} line item(s)` : ""}
                            </p>

                            <div className="flex items-center gap-2 pt-1">
                              {inv.status === "paid" || inv.status === "void" || inv.status === "payment_submitted" ? (
                                <button
                                  type="button"
                                  onClick={() => void openClientInvoiceModal(b)}
                                  className="flex-1 py-2 px-3 rounded-xl text-center text-[11px] font-bold uppercase tracking-wider text-[#1A1830] liquid-glass-btn cursor-pointer flex items-center justify-center gap-1.5"
                                >
                                  <Receipt size={13} />
                                  {inv.status === "payment_submitted" ? "View Proof" : "View Invoice"}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void openClientInvoiceModal(b, "proof")}
                                  className="flex-1 py-2.5 px-3 rounded-xl text-center text-[11px] font-black uppercase tracking-wider liquid-glass-btn-dark cursor-pointer flex items-center justify-center gap-1.5"
                                >
                                  <Upload size={13} /> I&apos;ve Made Payment
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDownloadCustomerInvoicePdf(inv, b)}
                                title="Download PDF Invoice"
                                className="py-2 px-2.5 rounded-xl liquid-glass-btn text-[#1A1830] cursor-pointer flex items-center justify-center"
                              >
                                <Download size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                      {b.status === "completed" && (() => {
                        const existingReview = reviews.find((r) => r.bookingId === b.id);
                        const isReviewed = b.reviewSubmitted || Boolean(existingReview);
                        const submittedRating = existingReview?.rating ?? b.reviewRating ?? 5;
                        const matchedProv = localizedProviders.find(
                          (p) => p.name.toLowerCase() === b.providerName.toLowerCase()
                        );

                        return isReviewed ? (
                          <div className="liquid-glass-surface rounded-xl p-2.5 flex items-center justify-between mt-2">
                            <span className="text-[11px] font-semibold text-black/65">
                              Your review
                            </span>
                            <div className="flex items-center gap-2">
                              <StarRatingDisplay rating={submittedRating} size="sm" showAllStars />
                              {matchedProv && (
                                <button
                                  type="button"
                                  onClick={() => setReviewsModalProvider(matchedProv)}
                                  className="text-[11px] font-semibold text-black/60 hover:text-black underline underline-offset-2 border-none bg-transparent p-0 cursor-pointer"
                                >
                                  View all
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setReviewBookingTarget(b)}
                            className="w-full mt-2 py-2.5 px-4 rounded-xl text-center text-xs font-bold text-[#1A1830] bg-yellow-50/70 hover:bg-yellow-100/80 backdrop-blur-md border border-yellow-300/60 transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                          >
                            <Star size={13} className="fill-yellow-400 text-yellow-500" /> Leave a Review
                          </button>
                        );
                      })()}

                      <button
                        onClick={() => {
                          openBusinessConversation(b.providerId, b.providerName, b.id);
                        }}
                        className="w-full mt-3 py-2 px-4 rounded-xl text-center text-[10px] font-black uppercase tracking-widest text-[#1A1830] liquid-glass-btn cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <MessageSquare size={12} className="stroke-[3]" /> Message
                      </button>

                      {b.status !== "completed" && b.status !== "cancelled" && b.status !== "declined" && (
                        <button
                          onClick={() => handleCancelBooking(b.id)}
                          className="w-full mt-2 py-2 px-4 rounded-xl text-center text-[10px] font-black uppercase tracking-widest liquid-glass-btn-danger cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <X size={12} className="stroke-[3]" /> Cancel Booking
                        </button>
                      )}

                      {isPastBooking(b, currentNowMs) && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBookingFromHistory(b.id)}
                          className="w-full mt-2 py-2 px-4 rounded-xl text-center text-[10px] font-black uppercase tracking-widest text-[#1A1830]/60 liquid-glass-btn hover:text-red-700 hover:border-red-200 cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <X size={12} className="stroke-[3]" /> Remove from History
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {visibleCustomerBookings.length === 0 && (
                  <div className="text-center py-12 flex flex-col items-center">
                    <List size={40} className="text-black/15 mb-3" />
                    <p className="text-xs font-bold text-black/40">No active bookings found.</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {activeTab === "mapInfo" && (
            <motion.div
              initial={{ x: -100, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -100, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto w-full md:w-96 max-h-[72vh] md:max-h-[calc(100vh-140px)] rounded-[2rem] md:rounded-[2.5rem] flex flex-col p-5 md:p-6 overflow-hidden liquid-glass-premium shadow-2xl md:shadow-none"
            >
              <div className="mb-4 shrink-0">
                <h2 className="text-2xl font-black tracking-tight text-black font-heading">
                  Location Settings
                </h2>
                <p className="text-xs text-black/40 font-medium mt-1">
                  Customize your service location, add custom addresses, and manage saved places.
                </p>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-5 text-sm text-black/70 scrollbar-thin">
                {/* CUSTOM LOCATION MANAGER */}
                <div className="p-4 liquid-glass-surface rounded-2xl flex flex-col gap-3">
                  <h3 className="font-extrabold text-black/60 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                    <MapPin size={13} className="text-black" /> Saved Locations
                  </h3>
                  
                  {/* List of locations */}
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1 scrollbar-thin">
                    {userLocations.map((loc) => (
                      <div 
                        key={loc.id} 
                        className={`p-2.5 rounded-xl flex items-center justify-between gap-2 transition-all cursor-pointer ${
                          loc.id === activeLocationId
                            ? "liquid-glass-btn-dark"
                            : "liquid-glass-btn text-[#1A1830]"
                        }`}
                        onClick={() => {
                          setActiveLocationId(loc.id);
                          centerOnCoord(loc.lat, loc.lng, 16);
                        }}
                      >
                        <div className="flex-1 min-w-0">
                          <p className="font-black text-xs truncate">{loc.name}</p>
                          <p className={`text-[10px] truncate leading-relaxed ${loc.id === activeLocationId ? "text-white/70" : "text-black/40"}`}>
                            {loc.address}
                          </p>
                        </div>
                        
                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {loc.id !== "default" && (
                            <button 
                              onClick={() => {
                                if (activeLocationId === loc.id) {
                                  setActiveLocationId("default");
                                }
                                setUserLocations(prev => prev.filter(x => x.id !== loc.id));
                              }}
                              className={`p-1 rounded-md hover:bg-red-50 hover:text-red-600 transition-colors ${loc.id === activeLocationId ? "text-white/60 hover:text-white" : "text-black/35"}`}
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleUseCurrentGpsLocation}
                    disabled={isLocatingGps}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl liquid-glass-btn hover:bg-[#1A1830]/85 hover:text-white text-[#1A1830] font-bold text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    <Navigation size={12} className={isLocatingGps ? "animate-pulse" : ""} />
                    <span>{isLocatingGps ? "Pinpointing GPS..." : "Pinpoint My Current GPS Location"}</span>
                  </button>
                  {locationSearchError && (
                    <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-1.5 text-[11px] font-semibold text-amber-950">
                      <AlertCircle size={13} className="text-amber-700 shrink-0 mt-0.5" />
                      <span>{locationSearchError}</span>
                    </div>
                  )}

                  {/* Add Location Form */}
                  <div className="border-t border-black/5 pt-3 mt-1 space-y-2">
                    <p className="text-[10px] font-black uppercase text-black/40 tracking-wider">Add Custom Location</p>
                    
                    {/* Suburb Quick presets */}
                    <div className="flex flex-wrap gap-1">
                      {[
                        { name: "Scottsville Mall", lat: -29.6152, lng: 30.4024, address: "Scottsville Mall, Pietermaritzburg, 3201" },
                        { name: "Hayfields Mall", lat: -29.6165, lng: 30.4225, address: "Hayfields Mall, Pietermaritzburg, 3201" },
                        { name: "Pelham Center", lat: -29.6250, lng: 30.3950, address: "Pelham Wood Rd, Pelham, PMB, 3201" },
                        { name: "Chase Valley", lat: -29.5750, lng: 30.3860, address: "Chase Valley Mall, PMB, 3201" },
                        { name: "Edendale", lat: -29.6350, lng: 30.3420, address: "Greater Edendale Mall, Pietermaritzburg" }
                      ].map(sub => (
                        <button
                          key={sub.name}
                          type="button"
                          onClick={() => {
                            setNewLocationName(sub.name);
                            setNewLocationAddress(sub.address);
                            setNewLocationLat(sub.lat.toString());
                            setNewLocationLng(sub.lng.toString());
                          }}
                          className="px-2 py-0.5 rounded-full liquid-glass-btn hover:bg-[#1A1830]/85 hover:text-white text-[9px] font-semibold text-[#1A1830]/70 cursor-pointer"
                        >
                          +{sub.name}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-2 mt-1">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Label (e.g. Work)"
                          value={newLocationName}
                          onChange={(e) => setNewLocationName(e.target.value)}
                          className="w-full text-xs px-2.5 py-1.5 liquid-glass-input rounded-xl text-[#1A1830] font-semibold"
                        />
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="Street Address"
                            value={newLocationAddress}
                            onFocus={handleCustomAddressInputFocus}
                            onChange={(e) => handleCustomAddressInputChange(e.target.value)}
                            onBlur={() => {
                              // Delay slightly to let clicks register
                              setTimeout(() => setShowCustomSuggestions(false), 200);
                            }}
                            className="w-full text-xs px-2.5 py-1.5 liquid-glass-input rounded-xl text-[#1A1830] font-medium"
                          />
                          {showCustomSuggestions && customLocationSuggestions.length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1 z-50 liquid-glass-dropdown rounded-xl overflow-y-auto max-h-36 p-1 flex flex-col gap-1 transition-all duration-200">
                              {customLocationSuggestions.map((option, idx) => {
                                const title = option.kind === "place" ? option.suggestion.mainText : option.place.name;
                                const sub = option.kind === "place" ? option.suggestion.secondaryText : option.place.address;
                                const key = option.kind === "place" ? option.suggestion.placeId : `${option.place.address}-${idx}`;
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    onMouseDown={() => void handleSelectCustomSuggestion(option)}
                                    className="w-full text-left p-1.5 rounded-lg flex items-start gap-1.5 h-auto text-[10px] hover:bg-[#1A1830]/85 hover:text-white transition-colors border-none bg-transparent cursor-pointer text-[#1A1830]"
                                  >
                                    <MapPin size={10} className="text-black shrink-0 mt-0.5" />
                                    <div className="min-w-0">
                                      <div className="font-extrabold truncate">{title}</div>
                                      <div className="opacity-70 truncate text-[9px]">{sub}</div>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Latitude"
                          value={newLocationLat}
                          onChange={(e) => setNewLocationLat(e.target.value)}
                          className="w-full text-xs px-2.5 py-1.5 liquid-glass-input rounded-xl font-mono text-[#1A1830]/70"
                        />
                        <input
                          type="text"
                          placeholder="Longitude"
                          value={newLocationLng}
                          onChange={(e) => setNewLocationLng(e.target.value)}
                          className="w-full text-xs px-2.5 py-1.5 liquid-glass-input rounded-xl font-mono text-[#1A1830]/70"
                        />
                      </div>
                      
                      <button
                        type="button"
                        onClick={handleAddLocationSubmit}
                        className="w-full flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl liquid-glass-btn-dark font-extrabold text-xs tracking-wider uppercase cursor-pointer"
                      >
                        <Plus size={12} /> Add & Set Location
                      </button>
                    </div>
                  </div>
                </div>


              </div>
            </motion.div>
          )}

          {activeTab === "profile" && (
            <motion.div
              initial={{ x: -100, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -100, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto w-full md:w-96 max-h-[72vh] md:max-h-[calc(100vh-140px)] rounded-[2rem] md:rounded-[2.5rem] flex flex-col p-5 md:p-6 overflow-hidden text-left liquid-glass-premium shadow-2xl md:shadow-none"
            >
              <div className="mb-4 shrink-0">
                <h2 className="text-2xl font-black tracking-tight text-black font-heading leading-tight">
                  User Account
                </h2>
                <p className="text-xs text-black/40 font-medium mt-1">
                  Manage your personal billing and verification profile.
                </p>
              </div>

              {currentUser ? (
                isEditingProfile ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setAuthError("");
                      const err = await updateCurrentUserProfile(
                        editProfileName,
                        editProfileEmail,
                        editProfilePhone,
                        editProfileAddress
                      );
                      if (err) {
                        setAuthError(err);
                      } else {
                        setIsEditingProfile(false);
                      }
                    }}
                    className="flex-1 space-y-4 scrollbar-thin overflow-y-auto pr-1 pb-2 text-left"
                  >
                    {authError && (
                      <div className="p-3 bg-red-50 border border-red-100 rounded-xl text-red-900 font-semibold text-xs leading-normal">
                        {authError}
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase tracking-wider text-black/40">Full Name</label>
                      <input
                        type="text"
                        required
                        value={editProfileName}
                        onChange={(e) => setEditProfileName(e.target.value)}
                        className="w-full text-xs font-semibold liquid-glass-input p-3 rounded-xl text-[#1A1830]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase tracking-wider text-black/40">Email Address</label>
                      <input
                        type="email"
                        required
                        value={editProfileEmail}
                        disabled={currentUser.authProvider === "google"}
                        onChange={(e) => setEditProfileEmail(e.target.value)}
                        className="w-full text-xs font-semibold liquid-glass-input p-3 rounded-xl text-[#1A1830] disabled:opacity-60"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase tracking-wider text-black/40">Mobile Contact (Optional)</label>
                      <input
                        type="text"
                        value={editProfilePhone}
                        onChange={(e) => setEditProfilePhone(e.target.value)}
                        placeholder="+27 82 555 1234"
                        className="w-full text-xs font-semibold liquid-glass-input p-3 rounded-xl text-[#1A1830]"
                      />
                    </div>

                    <div className="space-y-1 relative">
                      <label className="text-[9px] font-black uppercase tracking-wider text-black/40">Home Address (Optional)</label>
                      <div className="relative">
                        <input
                          type="text"
                          value={editProfileAddress}
                          onFocus={handleProfileAddressInputFocus}
                          onChange={(e) => handleProfileAddressInputChange(e.target.value)}
                          onBlur={() => {
                            setTimeout(() => setShowProfileSuggestions(false), 200);
                          }}
                          className="w-full text-xs font-semibold liquid-glass-input p-3 rounded-xl text-[#1A1830] placeholder:text-black/30"
                          placeholder="Type or select home address..."
                        />
                        {showProfileSuggestions && profileLocationSuggestions.length > 0 && (
                          <div className="absolute left-0 right-0 top-full mt-1 z-50 liquid-glass-dropdown rounded-xl overflow-y-auto max-h-36 p-1 flex flex-col gap-1 transition-all duration-200">
                            {profileLocationSuggestions.map((option, idx) => {
                              const title = option.kind === "place" ? option.suggestion.mainText : option.place.name;
                              const sub = option.kind === "place" ? option.suggestion.secondaryText : option.place.address;
                              const key = option.kind === "place" ? option.suggestion.placeId : `${option.place.address}-${idx}`;
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  onMouseDown={() => void handleSelectProfileSuggestion(option)}
                                  className="w-full text-left p-1.5 rounded-lg flex items-start gap-1.5 h-auto text-[10px] hover:bg-[#1A1830]/85 hover:text-white transition-colors border-none bg-transparent cursor-pointer text-[#1A1830]"
                                >
                                  <MapPin size={10} className="text-black shrink-0 mt-0.5" />
                                  <div className="min-w-0">
                                    <div className="font-extrabold truncate">{title}</div>
                                    <div className="opacity-70 truncate text-[9px]">{sub}</div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingProfile(false);
                          setAuthError("");
                        }}
                        className="flex-1 py-3 text-xs font-black uppercase tracking-widest rounded-full liquid-glass-btn text-[#1A1830] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="flex-1 py-3 text-xs font-black uppercase tracking-widest rounded-full liquid-glass-btn-dark cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex-1 space-y-5 scrollbar-thin overflow-y-auto pr-1">
                    <div className="flex items-center gap-4 p-3 liquid-glass-surface rounded-2xl">
                      {currentUser.photoURL ? (
                        <img
                          src={currentUser.photoURL}
                          alt={currentUser.name || "User"}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-full object-cover shrink-0 border border-white/80"
                        />
                      ) : (
                        <div className="w-12 h-12 liquid-glass-btn-dark font-extrabold rounded-full flex items-center justify-center text-sm shrink-0">
                          {currentUser.name ? currentUser.name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2) : "U"}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-black text-sm truncate">{currentUser.name}</h3>
                        <p className="text-xs font-semibold text-black/45 mt-0.5 truncate">{currentUser.email}</p>
                        {currentUser.authProvider === "google" && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-black/60 mt-1">
                            <GoogleIcon className="w-3 h-3" /> Signed in with Google
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <h4 className="text-[10px] font-black uppercase tracking-wider text-black/40 font-bold">Verified Status</h4>
                      <div className="flex items-center gap-3 p-3 border border-emerald-500/10 bg-emerald-50/50 rounded-2xl text-emerald-900 font-semibold text-xs leading-normal">
                        <Shield size={16} className="text-emerald-600 shrink-0" />
                        <span>Your account is verified. Book instantly with no upfront deposit.</span>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs font-medium text-black/60 leading-relaxed">
                      <h4 className="text-[10px] font-black uppercase tracking-wider text-black/40 font-bold">Registered Location</h4>
                      <p className="p-3 liquid-glass-surface rounded-xl text-[#1A1830] font-semibold">
                        {currentUser.address || "No address saved yet"}
                      </p>
                    </div>

                    {currentUser.phone && (
                      <div className="space-y-2 text-xs font-medium text-black/60 leading-relaxed">
                        <h4 className="text-[10px] font-black uppercase tracking-wider text-black/40 font-bold">Mobile Contact</h4>
                        <p className="p-3 liquid-glass-surface rounded-xl text-[#1A1830] font-semibold">
                          {currentUser.phone}
                        </p>
                      </div>
                    )}

                    <div className="p-3.5 liquid-glass-surface rounded-2xl flex items-center justify-between text-xs font-bold">
                      <span className="text-black/40">Services Booked</span>
                      <span className="text-[#1A1830] font-extrabold">{customerBookings.length} Services</span>
                    </div>

                    <div className="flex flex-col gap-2 pt-2">
                      <button
                        onClick={() => {
                          setEditProfileName(currentUser.name || "");
                          setEditProfileEmail(currentUser.email || "");
                          setEditProfilePhone(currentUser.phone || "");
                          setEditProfileAddress(currentUser.address || "");
                          setAuthError("");
                          setIsEditingProfile(true);
                        }}
                        className="w-full py-3.5 rounded-full liquid-glass-btn-dark font-extrabold uppercase tracking-widest cursor-pointer text-center text-[10px]"
                      >
                        Edit Profile Details
                      </button>

                      <button
                        onClick={async () => {
                          await signOutFirebase();
                          setCustomerSessionToken(null);
                          localStorage.removeItem("service_map_current_user");
                          setCurrentUser(null);
                          setIsEditingProfile(false);
                          setActiveTab("explore");
                          onBackToHome();
                        }}
                        className="w-full py-3.5 rounded-full liquid-glass-btn-danger font-extrabold uppercase tracking-widest cursor-pointer text-center text-[10px]"
                      >
                        Sign Out Account
                      </button>
                    </div>
                  </div>
                )
              ) : pendingGoogleUser && !showBookingAuthModal ? (
                <form onSubmit={handleCompletePendingGoogleSignup} className="flex-1 flex flex-col justify-between overflow-y-auto pr-1 pb-2 space-y-4">
                  <div className="space-y-4">
                    <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {pendingGoogleUser.user.photoURL ? (
                          <img
                            src={pendingGoogleUser.user.photoURL}
                            alt={pendingGoogleUser.user.displayName || "User"}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover shrink-0 border border-black/10"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full liquid-glass-btn-dark font-bold flex items-center justify-center text-sm shrink-0">
                            {(pendingGoogleUser.user.displayName || pendingGoogleUser.user.email || "U")[0].toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-black truncate">
                            {pendingGoogleUser.user.displayName || "Google User"}
                          </div>
                          <div className="text-[11px] text-black/60 truncate">
                            {pendingGoogleUser.user.email}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingGoogleUser(null);
                          setPendingGooglePassword("");
                          setAuthError("");
                        }}
                        className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 underline cursor-pointer border-none bg-transparent shrink-0"
                      >
                        Change
                      </button>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-black">
                        Create a password to finish Google sign-up
                      </h3>
                      <p className="text-xs text-black/55 mt-1 leading-relaxed">
                        A password is required for new accounts so you can sign in with Google or email anytime.
                      </p>
                    </div>

                    {authError && (
                      <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-900 font-semibold text-xs leading-normal">
                        {authError}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-[9px] font-black uppercase tracking-wider text-black/45">Account Password</label>
                        <span className="text-[10px] text-black/45">Min 6 chars</span>
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type={showPendingGooglePassword ? "text" : "password"}
                          value={pendingGooglePassword}
                          onChange={(e) => setPendingGooglePassword(e.target.value)}
                          placeholder="Create a secure password"
                          className="w-full text-xs font-semibold liquid-glass-input pl-10 pr-10 py-3 rounded-xl text-[#1A1830]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPendingGooglePassword(!showPendingGooglePassword)}
                          className="absolute right-3.5 top-3.5 text-black/35 hover:text-black border-none bg-transparent cursor-pointer p-0"
                        >
                          {showPendingGooglePassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      {pendingGooglePassword && (
                        <div className="flex items-center gap-1.5 pt-1">
                          {[1, 2, 3, 4].map((bar) => {
                            const strength = getPasswordStrength(pendingGooglePassword);
                            return (
                              <div
                                key={bar}
                                className={`h-1 flex-1 rounded-full ${bar <= strength.score ? strength.color : "bg-black/10"}`}
                              />
                            );
                          })}
                          <span className="text-[10px] font-semibold text-black/55 ml-1">
                            {getPasswordStrength(pendingGooglePassword).label}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase tracking-wider text-black/45">Mobile Number (Optional)</label>
                      <input
                        type="text"
                        value={pendingGooglePhone}
                        onChange={(e) => setPendingGooglePhone(e.target.value)}
                        placeholder="+27 82 555 1234"
                        className="w-full text-xs font-semibold liquid-glass-input p-3 rounded-xl text-[#1A1830]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSigningUp}
                    className="w-full py-3.5 px-5 text-xs font-bold uppercase tracking-wider rounded-full liquid-glass-btn-dark cursor-pointer disabled:opacity-60"
                  >
                    {isSigningUp ? "Saving Account..." : "Complete Google Sign-Up"}
                  </button>
                </form>
              ) : (
                <div className="flex-1 flex flex-col overflow-y-auto pr-1 pb-2 space-y-4">
                  <div className="space-y-3">
                    <div>
                      <h3 className="text-sm font-bold text-black">
                        Sign up or log in
                      </h3>
                      <p className="text-xs text-black/55 mt-0.5 leading-relaxed">
                        Use your Google account or sign up manually with your email and password.
                      </p>
                    </div>

                    {authError && (
                      <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-900 font-semibold text-xs leading-normal">
                        {authError}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => handleGoogleSignIn(false)}
                      disabled={isSigningUp}
                      className="w-full py-3 px-4 text-xs font-bold rounded-full liquid-glass-btn-dark cursor-pointer flex items-center justify-center gap-3 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isSigningUp ? (
                        <>
                          <span className="w-4 h-4 border-2 border-white/25 border-t-white rounded-full animate-spin" />
                          <span>Connecting to Google...</span>
                        </>
                      ) : (
                        <>
                          <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                            <GoogleIcon className="w-3.5 h-3.5" />
                          </span>
                          <span>Continue with Google</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="relative flex items-center justify-center">
                    <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-black/10" /></div>
                    <span className="relative bg-white/75 backdrop-blur-md px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest text-black/45">
                      Or use email & password
                    </span>
                  </div>

                  {/* Manual Register / Login Toggle */}
                  <div className="flex liquid-glass-surface p-1 rounded-xl shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTabMode("register");
                        setAuthError("");
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        authTabMode === "register"
                          ? "liquid-glass-btn-dark"
                          : "bg-transparent border-transparent text-[#1A1830]/60 hover:text-[#1A1830]"
                      }`}
                    >
                      Sign Up
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTabMode("login");
                        setAuthError("");
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        authTabMode === "login"
                          ? "liquid-glass-btn-dark"
                          : "bg-transparent border-transparent text-[#1A1830]/60 hover:text-[#1A1830]"
                      }`}
                    >
                      Log In
                    </button>
                  </div>

                  {authTabMode === "register" ? (
                    <form onSubmit={(e) => handleManualRegister(e, false)} className="space-y-3">
                      <div className="relative">
                        <User className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type="text"
                          value={manualName}
                          onChange={(e) => setManualName(e.target.value)}
                          placeholder="Full Name"
                          className="w-full text-xs font-semibold liquid-glass-input pl-10 pr-4 py-3 rounded-xl text-[#1A1830]"
                        />
                      </div>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type="email"
                          value={manualEmail}
                          onChange={(e) => setManualEmail(e.target.value)}
                          placeholder="Email Address"
                          className="w-full text-xs font-semibold liquid-glass-input pl-10 pr-4 py-3 rounded-xl text-[#1A1830]"
                        />
                      </div>
                      <div>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                          <input
                            required
                            type={showManualPassword ? "text" : "password"}
                            value={manualPassword}
                            onChange={(e) => setManualPassword(e.target.value)}
                            placeholder="Password (min 6 chars)"
                            className="w-full text-xs font-semibold liquid-glass-input pl-10 pr-10 py-3 rounded-xl text-[#1A1830]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowManualPassword(!showManualPassword)}
                            className="absolute right-3.5 top-3.5 text-black/35 hover:text-black border-none bg-transparent cursor-pointer p-0"
                          >
                            {showManualPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                        </div>
                        {manualPassword && (
                          <div className="flex items-center gap-1.5 pt-1.5">
                            {[1, 2, 3, 4].map((bar) => {
                              const strength = getPasswordStrength(manualPassword);
                              return (
                                <div
                                  key={bar}
                                  className={`h-1 flex-1 rounded-full ${bar <= strength.score ? strength.color : "bg-black/10"}`}
                                />
                              );
                            })}
                            <span className="text-[10px] font-semibold text-black/55 ml-1">
                              {getPasswordStrength(manualPassword).label}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="relative">
                        <Phone className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          type="text"
                          value={manualPhone}
                          onChange={(e) => setManualPhone(e.target.value)}
                          placeholder="Mobile Number (Optional)"
                          className="w-full text-xs font-semibold liquid-glass-input pl-10 pr-4 py-3 rounded-xl text-[#1A1830]"
                        />
                      </div>
                      <div className="relative">
                        <MapPin className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          type="text"
                          value={manualAddress}
                          onChange={(e) => setManualAddress(e.target.value)}
                          placeholder="Home Address (Optional)"
                          className="w-full text-xs font-semibold liquid-glass-input pl-10 pr-4 py-3 rounded-xl text-[#1A1830]"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-3.5 rounded-full liquid-glass-btn-dark font-bold text-xs uppercase tracking-wider cursor-pointer"
                      >
                        Create Account
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={(e) => handleManualLogin(e, false)} className="space-y-3">
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type="email"
                          value={manualEmail}
                          onChange={(e) => setManualEmail(e.target.value)}
                          placeholder="Email Address"
                          className="w-full text-xs font-semibold liquid-glass-input pl-10 pr-4 py-3 rounded-xl text-[#1A1830]"
                        />
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type={showManualPassword ? "text" : "password"}
                          value={manualPassword}
                          onChange={(e) => setManualPassword(e.target.value)}
                          placeholder="Password"
                          className="w-full text-xs font-semibold liquid-glass-input pl-10 pr-10 py-3 rounded-xl text-[#1A1830]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowManualPassword(!showManualPassword)}
                          className="absolute right-3.5 top-3.5 text-black/35 hover:text-black border-none bg-transparent cursor-pointer p-0"
                        >
                          {showManualPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          className="text-[11px] font-semibold text-black/55 hover:text-black underline cursor-pointer border-none bg-transparent p-0"
                        >
                          Forgot password?
                        </button>
                      </div>
                      {forgotPasswordNotice && (
                        <div className="p-2.5 liquid-glass-surface rounded-xl text-[11px] font-semibold text-[#1A1830]/80 leading-normal">
                          {forgotPasswordNotice}
                        </div>
                      )}
                      <button
                        type="submit"
                        className="w-full py-3.5 rounded-full liquid-glass-btn-dark font-bold text-xs uppercase tracking-wider cursor-pointer"
                      >
                        Log In to Account
                      </button>
                    </form>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Real-time Customer Live Chat Slide-over (Separated by Business) */}
      <div className="absolute md:top-[106px] md:right-6 md:bottom-6 md:left-auto bottom-24 left-4 right-4 top-auto z-40 pointer-events-none flex flex-col justify-end items-end">
        <AnimatePresence>
          {chatModelOpen && currentUser && (() => {
            const activeConversation =
              visibleBusinessConversations.find((c) => c.providerKey === activeChatProviderKey) ||
              (chatBookingId
                ? visibleBusinessConversations.find((c) => c.bookings.some((b) => b.id === chatBookingId))
                : undefined) ||
              visibleBusinessConversations[0];

            const activeBookingForChat =
              (chatBookingId && activeConversation?.bookings.find((b) => b.id === chatBookingId)) ||
              activeConversation?.latestBooking ||
              bookings.find((b) => b.id === chatBookingId);

            const customerDisplayName = sanitizeClientString(
              currentUser?.name || activeBookingForChat?.clientName || "Customer"
            );

            return (
              <motion.div
                initial={{ x: 150, opacity: 0, scale: 0.95 }}
                animate={{ x: 0, opacity: 1, scale: 1 }}
                exit={{ x: 150, opacity: 0, scale: 0.95 }}
                transition={{ type: "spring", stiffness: 300, damping: 28 }}
                className="pointer-events-auto w-full md:w-96 max-h-[72vh] md:max-h-[calc(100vh-140px)] rounded-[2rem] md:rounded-[2.5rem] flex flex-col p-5 md:p-6 overflow-hidden liquid-glass-premium"
              >
                {/* Header */}
                <div className="flex justify-between items-start gap-2 mb-3 pb-2.5 border-b border-black/5 shrink-0">
                  <div className="min-w-0 flex-1 flex items-center gap-2.5">
                    {activeConversation?.providerAvatarUrl && (
                      <div className="w-9 h-9 rounded-2xl overflow-hidden border border-black/10 shrink-0 bg-black/5">
                        <img
                          src={activeConversation.providerAvatarUrl}
                          alt={activeConversation.providerName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-black/50 block mb-0.5">
                        Messages{customerDisplayName ? ` • ${customerDisplayName}` : ""}
                      </span>
                      <h2 className="text-lg font-black tracking-tight text-black font-heading leading-tight truncate">
                        {activeConversation?.providerName || activeBookingForChat?.providerName || selectedProvider?.name || "Service Provider"}
                      </h2>
                      {activeBookingForChat && (
                        <p className="text-[10px] text-black/45 font-medium truncate">
                          {activeBookingForChat.serviceName} • {activeBookingForChat.status.replace("_", " ")}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {activeConversation && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteProviderKey((prev) =>
                            prev === activeConversation.providerKey ? null : activeConversation.providerKey
                          )
                        }
                        title={`Delete conversation with ${activeConversation.providerName}`}
                        className="p-2 rounded-full hover:bg-red-50 text-black/35 hover:text-red-600 transition-colors cursor-pointer border-none bg-transparent"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setChatModelOpen(false);
                        setConfirmDeleteProviderKey(null);
                        setShowClientChatArrangement(false);
                      }}
                      className="p-2 rounded-full hover:bg-white/60 transition-colors text-[#1A1830]/50 hover:text-[#1A1830] cursor-pointer border border-transparent hover:border-white/75 bg-transparent"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>

                {/* Per-Business Conversation Switcher */}
                {visibleBusinessConversations.length > 0 && (
                  <div className="mb-3 shrink-0">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                      {visibleBusinessConversations.map((conv) => {
                        const isActive = conv.providerKey === activeConversation?.providerKey;
                        return (
                          <button
                            key={conv.providerKey}
                            type="button"
                            onClick={() => {
                              setActiveChatProviderKey(conv.providerKey);
                              setChatBookingId(conv.latestBooking.id);
                              setConfirmDeleteProviderKey(null);
                              setShowClientChatArrangement(false);
                            }}
                            className={`px-3 py-1.5 rounded-2xl text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                              isActive
                                ? "liquid-glass-btn-dark"
                                : "liquid-glass-btn text-[#1A1830]/75"
                            }`}
                          >
                            <span className="truncate max-w-[130px]">{conv.providerName}</span>
                            {conv.visibleMessages.length > 0 && (
                              <span
                                className={`text-[9px] px-1.5 py-0.5 rounded-full tabular-nums ${
                                  isActive ? "bg-white/20 text-white" : "bg-black/10 text-black/60"
                                }`}
                              >
                                {conv.visibleMessages.length}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Confirm Delete Current Business Conversation */}
                {confirmDeleteProviderKey && activeConversation?.providerKey === confirmDeleteProviderKey && (
                  <div className="mb-3 p-3 rounded-2xl bg-red-50/75 backdrop-blur-md border border-red-200/80 text-left space-y-2 shrink-0">
                    <p className="text-[11px] font-bold text-red-900 leading-snug">
                      Permanently delete this conversation and its messages with {activeConversation.providerName}? Other business conversations and your booking history will not be affected.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDeleteBusinessConversation(activeConversation.providerKey)}
                        className="px-3 py-1.5 rounded-xl liquid-glass-btn-danger-solid text-[10px] font-black uppercase tracking-wider cursor-pointer"
                      >
                        Delete Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProviderKey(null)}
                        className="px-3 py-1.5 rounded-xl liquid-glass-btn text-[#1A1830] text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Pending Invoice Notification Banner inside Messages */}
                {(() => {
                  const isPendingInvoiceBooking = (b: Booking) => {
                    const inv = getEffectiveInvoice(b);
                    return (
                      inv &&
                      (inv.status === "unpaid" ||
                        inv.status === "overdue" ||
                        inv.status === "additional_proof_requested") &&
                      !dismissedInvoiceBanners[b.id]
                    );
                  };
                  const pendingInvoiceBooking =
                    activeConversation?.bookings.find(isPendingInvoiceBooking) ||
                    customerBookings.find(isPendingInvoiceBooking);
                  const pendingInv = getEffectiveInvoice(pendingInvoiceBooking);
                  if (!pendingInvoiceBooking || !pendingInv) return null;

                  return (
                    <div className="mb-3 liquid-glass-header-dark text-white p-3.5 rounded-2xl flex flex-col gap-2.5 shrink-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center text-white shrink-0">
                            <Receipt size={15} />
                          </div>
                          <div className="min-w-0 text-left">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                                {pendingInv.status === "additional_proof_requested"
                                  ? "Proof Requested"
                                  : isClientInvoiceOverdue(pendingInv)
                                    ? "Invoice Overdue"
                                    : "Invoice Ready"}
                              </span>
                              <span className="text-[10px] text-white/50">#{pendingInv.invoiceNumber}</span>
                            </div>
                            <p className="text-xs font-bold truncate">
                              {pendingInvoiceBooking.providerName} billed {formatZar(pendingInv.total)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedInvoiceBanners((prev) => ({ ...prev, [pendingInvoiceBooking.id]: true }))
                          }
                          className="w-7 h-7 rounded-lg text-white/50 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer shrink-0 border-none bg-transparent"
                          title="Dismiss banner"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openClientInvoiceModal(pendingInvoiceBooking, "proof")}
                        className="w-full py-2 px-3 bg-white/90 hover:bg-white backdrop-blur-md text-[#1A1830] rounded-xl font-black text-[11px] uppercase tracking-wider cursor-pointer transition-all shadow-sm flex items-center justify-center gap-1.5 border border-white/80"
                      >
                        <Upload size={12} /> View &amp; Upload Proof
                      </button>
                    </div>
                  );
                })()}

                {/* Chat Messages Body list */}
                <div className="flex-1 overflow-y-auto pr-1 space-y-4 py-2 scrollbar-thin text-left">
                  {!activeConversation || activeConversation.visibleMessages.length === 0 ? (
                    <div className="text-center py-14 text-black/30 space-y-2">
                      <MessageSquare size={36} className="mx-auto text-black/10 stroke-[1.5]" />
                      <p className="text-xs font-medium leading-relaxed max-w-[220px] mx-auto">
                        {activeConversation
                          ? `No messages with ${activeConversation.providerName} yet. Send a message below to get started.`
                          : "Select or book a business to view or start a conversation."}
                      </p>
                    </div>
                  ) : (
                    activeConversation.visibleMessages.map((msg) => {
                      const isMe = msg.sender === "client";
                      const rawMsgSender = String(msg.senderName || "").trim();
                      const senderLabel = isMe
                        ? customerDisplayName
                        : rawMsgSender &&
                          rawMsgSender.toLowerCase() !== "technician" &&
                          rawMsgSender.toLowerCase() !== "business" &&
                          rawMsgSender.toLowerCase() !== "client"
                        ? rawMsgSender
                        : activeConversation.providerName;
                      const isArrangementOrInvoice =
                        msg.messageType === "arrangement_request" ||
                        msg.messageType === "arrangement_decision" ||
                        msg.messageType === "payment_proof" ||
                        msg.messageType === "payment_verification" ||
                        msg.messageType === "invoice";
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col max-w-[85%] ${isMe ? "ml-auto items-end text-right" : "mr-auto items-start text-left"}`}
                        >
                          <div
                            className={`p-3 rounded-2xl text-xs font-semibold leading-relaxed ${
                              isArrangementOrInvoice
                                ? "liquid-glass-surface border border-[#1A1830]/12 text-[#1A1830]"
                                : isMe
                                  ? "liquid-glass-btn-dark rounded-tr-none"
                                  : "liquid-glass-surface text-[#1A1830] rounded-tl-none"
                            }`}
                          >
                            {msg.messageType && msg.messageType !== "text" && (
                              <div className="text-[9px] font-black uppercase tracking-wider opacity-60 mb-1 flex items-center gap-1">
                                <CalendarClock size={10} />
                                {msg.messageType.replace(/_/g, " ")}
                              </div>
                            )}
                            {msg.text}
                          </div>
                          <span className="text-[9px] font-bold text-black/45 font-sans mt-1 p-0.5">
                            {senderLabel} • {msg.timestamp}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Inline Payment Arrangement Request Bar for active unsettled invoice */}
                {(() => {
                  const chatBooking = activeBookingForChat;
                  const chatInv = getEffectiveInvoice(chatBooking);
                  if (!chatBooking || !chatInv || chatInv.status === "paid" || chatInv.status === "void") {
                    return null;
                  }
                  return (
                    <div className="mt-2 pt-2 border-t border-black/5 shrink-0">
                      {!showClientChatArrangement ? (
                        <button
                          type="button"
                          onClick={() => {
                            setShowClientChatArrangement(true);
                            setChatArrangementError("");
                            setChatArrangementDate(chatInv.dueDate?.slice(0, 10) || "");
                            setChatArrangementAmount(String(chatInv.total.toFixed(2)));
                          }}
                          className="w-full py-2 px-3 rounded-xl liquid-glass-btn text-[#1A1830] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CalendarClock size={13} /> Request Payment Arrangement (#{chatInv.invoiceNumber})
                        </button>
                      ) : (
                        <form
                          onSubmit={(e) => void handleRequestPaymentArrangement(e, "chat", chatBooking)}
                          className="p-3 liquid-glass-surface rounded-2xl space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase tracking-wider text-black">
                              Request Arrangement (#{chatInv.invoiceNumber})
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowClientChatArrangement(false)}
                              className="text-black/40 hover:text-black cursor-pointer"
                            >
                              <X size={13} />
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="date"
                              required
                              value={chatArrangementDate}
                              onChange={(e) => setChatArrangementDate(e.target.value)}
                              className="text-[11px] font-semibold liquid-glass-input rounded-xl px-2.5 py-1.5 text-[#1A1830]"
                            />
                            <input
                              type="number"
                              step="0.01"
                              min="1"
                              placeholder={formatZar(chatInv.total)}
                              value={chatArrangementAmount}
                              onChange={(e) => setChatArrangementAmount(e.target.value)}
                              className="text-[11px] font-semibold liquid-glass-input rounded-xl px-2.5 py-1.5 text-[#1A1830]"
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Reason or repayment notes (optional)..."
                            value={chatArrangementNotes}
                            onChange={(e) => setChatArrangementNotes(e.target.value)}
                            className="w-full text-[11px] font-semibold liquid-glass-input rounded-xl px-2.5 py-1.5 text-[#1A1830]"
                          />
                          {chatArrangementError && (
                            <div className="text-[10px] font-bold text-red-700">{chatArrangementError}</div>
                          )}
                          <button
                            type="submit"
                            disabled={isSubmittingChatArrangement}
                            className="w-full py-2 liquid-glass-btn-dark rounded-xl text-[10px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                          >
                            {isSubmittingChatArrangement ? "Submitting..." : "Send Arrangement Request"}
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })()}

                {/* Chat Input form Footer */}
                {clientChatError && (
                  <div className="mt-2 px-3 py-1.5 bg-red-50/80 backdrop-blur-md border border-red-200 rounded-xl text-[11px] font-bold text-red-700 flex items-center gap-1.5 shrink-0">
                    <AlertCircle size={12} className="shrink-0" /> {clientChatError}
                  </div>
                )}
                <form onSubmit={handleSendClientMessage} className="mt-3 pt-3 border-t border-black/5 shrink-0 flex gap-2">
                  <input
                    type="text"
                    placeholder={
                      activeConversation
                        ? `Message ${activeConversation.providerName}...`
                        : "Type message to provider..."
                    }
                    value={clientChatInput}
                    onChange={(e) => {
                      setClientChatInput(e.target.value);
                      if (clientChatError) setClientChatError("");
                    }}
                    disabled={!activeConversation}
                    className="flex-1 text-xs px-4 py-2 liquid-glass-input rounded-xl font-semibold text-[#1A1830] animate-none disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={!activeConversation}
                    className="p-2.5 liquid-glass-btn-dark rounded-xl cursor-pointer flex items-center justify-center text-xs disabled:opacity-50"
                  >
                    <Send size={14} className="stroke-[2.5px]" />
                  </button>
                </form>
              </motion.div>
            );
          })()}
        </AnimatePresence>
      </div>

      {/* 5. GORGEOUS CAPSULE MENU BAR horizontally at the bottom central (Opposite the search bar) */}
      <div className="absolute md:bottom-8 bottom-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none w-[92%] sm:w-auto">
        <div className="pointer-events-auto h-16 md:h-20 w-full md:w-auto rounded-[2rem] md:rounded-[2.5rem] px-4 md:px-6 flex flex-row items-center justify-evenly md:justify-between gap-1 md:gap-8 liquid-glass-premium">
          
          {/* Logo brand home button in white/transparent disk - Returns to home landing */}
          <div 
            onClick={onBackToHome}
            className="w-9 h-9 md:w-12 md:h-12 rounded-full liquid-glass-surface flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 transition-all group relative flex-shrink-0 overflow-hidden"
          >
            <img 
              src="https://lh3.googleusercontent.com/d/1n1ZeKIMw-hAv5Fp_PhqPFt4begFn3kTH" 
              alt="Urban Dash Logo" 
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover rounded-full"
            />
            {/* Tooltip */}
            <span className="absolute bottom-16 left-1/2 -translate-x-1/2 scale-0 group-hover:scale-100 transition-all duration-200 liquid-glass-btn-dark text-[10px] font-bold px-3 py-1.5 rounded-xl whitespace-nowrap z-50">
              Home Page
            </span>
          </div>

          {/* Tab Navigation items */}
          <div className="contents md:flex md:flex-row md:gap-6 md:items-center">
            
            {/* Compass (Explore / Browse Services) */}
            <button
              onClick={() => {
                setActiveTab(prev => prev === "explore" ? null : "explore");
                setChatModelOpen(false);
              }}
              className={`w-9 h-9 md:w-11 md:h-11 rounded-xl md:rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer flex-shrink-0 ${activeTab === "explore" ? "liquid-glass-btn-dark" : "text-[#1A1830]/45 hover:text-[#1A1830] hover:bg-white/50"}`}
            >
              <Compass size={16} className="md:w-[18px] md:h-[18px]" />
              <span className="absolute bottom-16 left-1/2 -translate-x-1/2 scale-0 group-hover:scale-100 transition-all duration-200 liquid-glass-btn-dark text-[10px] font-bold px-3 py-1.5 rounded-xl whitespace-nowrap z-50">
                Explore Services
              </span>
            </button>

            {/* List Icon (My Bookings) */}
            {currentUser && (
              <button
                onClick={() => {
                  setActiveTab(prev => prev === "bookings" ? null : "bookings");
                  setChatModelOpen(false);
                }}
                className={`w-9 h-9 md:w-11 md:h-11 rounded-xl md:rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer flex-shrink-0 ${activeTab === "bookings" ? "liquid-glass-btn-dark" : "text-[#1A1830]/45 hover:text-[#1A1830] hover:bg-white/50"}`}
              >
                <List size={16} className="md:w-[18px] md:h-[18px]" />
                {customerBookings.length > 0 && (
                  <div className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-600" />
                )}
                <span className="absolute bottom-16 left-1/2 -translate-x-1/2 scale-0 group-hover:scale-100 transition-all duration-200 liquid-glass-btn-dark text-[10px] font-bold px-3 py-1.5 rounded-xl whitespace-nowrap z-50">
                  My Bookings ({customerBookings.length})
                </span>
              </button>
            )}

            {/* Messaging System Icon */}
            {currentUser && (
              <button
                onClick={() => {
                  if (customerBookings.length > 0) {
                    const pendingInvoiceBooking = customerBookings.find((b) => {
                      const inv = getEffectiveInvoice(b);
                      return (
                        inv &&
                        (inv.status === "unpaid" ||
                          inv.status === "overdue" ||
                          inv.status === "additional_proof_requested") &&
                        !dismissedInvoiceBanners[b.id]
                      );
                    });
                    if (chatModelOpen) {
                      setChatModelOpen(false);
                      setConfirmDeleteProviderKey(null);
                    } else {
                      const targetConv =
                        visibleBusinessConversations.find((c) => c.providerKey === activeChatProviderKey) ||
                        (pendingInvoiceBooking
                          ? businessConversations.find(
                              (c) =>
                                c.providerKey ===
                                getProviderConversationKey(
                                  pendingInvoiceBooking.providerId,
                                  pendingInvoiceBooking.providerName
                                )
                            )
                          : undefined) ||
                        visibleBusinessConversations[0] ||
                        businessConversations[0];
                      const targetBooking = pendingInvoiceBooking || targetConv?.latestBooking || customerBookings[0];
                      if (targetConv) {
                        setActiveChatProviderKey(targetConv.providerKey);
                      } else if (targetBooking) {
                        setActiveChatProviderKey(
                          getProviderConversationKey(targetBooking.providerId, targetBooking.providerName)
                        );
                      }
                      if (targetBooking) {
                        setChatBookingId(targetBooking.id);
                      }
                      setChatModelOpen(true);
                    }
                  } else {
                    setActiveTab("bookings");
                    setChatModelOpen(false);
                  }
                }}
                className={`w-9 h-9 md:w-11 md:h-11 rounded-xl md:rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer flex-shrink-0 ${
                  chatModelOpen ? "liquid-glass-btn-dark scale-105" : "text-[#1A1830]/45 hover:text-[#1A1830] hover:bg-white/50"
                }`}
              >
                <MessageSquare size={16} className="md:w-[18px] md:h-[18px]" />
                {visibleBusinessConversations.length > 0 && (
                  <div className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-600" />
                )}
                <span className="absolute bottom-16 left-1/2 -translate-x-1/2 scale-0 group-hover:scale-100 transition-all duration-200 liquid-glass-btn-dark text-[10px] font-bold px-3 py-1.5 rounded-xl whitespace-nowrap z-50">
                  {visibleBusinessConversations.length > 0
                    ? `Messages (${visibleBusinessConversations.length})`
                    : "Messages"}
                </span>
              </button>
            )}

            {/* Location (Location Settings) */}
            <button
              onClick={() => {
                setActiveTab(prev => prev === "mapInfo" ? null : "mapInfo");
                setChatModelOpen(false);
              }}
              className={`w-9 h-9 md:w-11 md:h-11 rounded-xl md:rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer flex-shrink-0 ${activeTab === "mapInfo" ? "liquid-glass-btn-dark" : "text-[#1A1830]/45 hover:text-[#1A1830] hover:bg-white/50"}`}
            >
              <MapPin size={16} className="md:w-[18px] md:h-[18px]" />
              <span className="absolute bottom-16 left-1/2 -translate-x-1/2 scale-0 group-hover:scale-100 transition-all duration-200 liquid-glass-btn-dark text-[10px] font-bold px-3 py-1.5 rounded-xl whitespace-nowrap z-50">
                Location Settings
              </span>
            </button>
          </div>

          {/* User profile capsule bottom icon */}
          <button
            onClick={() => {
              setActiveTab(prev => prev === "profile" ? null : "profile");
              setChatModelOpen(false);
            }}
            className={`w-9 h-9 md:w-11 md:h-11 rounded-xl md:rounded-2xl flex items-center justify-center transition-all duration-300 relative group cursor-pointer flex-shrink-0 ${activeTab === "profile" ? "liquid-glass-btn-dark" : "text-[#1A1830]/45 hover:text-[#1A1830] hover:bg-white/50"}`}
          >
            <User size={16} className="md:w-[18px] md:h-[18px]" />
            <span className="absolute bottom-16 left-1/2 -translate-x-1/2 scale-0 group-hover:scale-100 transition-all duration-200 liquid-glass-btn-dark text-[10px] font-bold px-3 py-1.5 rounded-xl whitespace-nowrap z-50">
              My Profile
            </span>
          </button>
        </div>
      </div>

      {/* 6. FLOATING RIGHT CIRCULAR BUTTONS (Removed) */}

      {/* Subtle offline map fallback credits (hidden on live Google Maps so native Google attribution displays cleanly) */}
      {!hasValidKey && (
        <div className="hidden sm:flex absolute bottom-4 right-6 z-40 items-center gap-3 liquid-glass-surface py-1 px-3 rounded-full text-[9px] font-bold text-[#1A1830]/55">
          <span>Map data © Scottsville OpenSource</span>
          <div className="w-1 h-3 border-l border-black/10" />
          <span className="font-sans font-black flex items-center gap-1 text-black/70">
            Offline Map Preview
          </span>
        </div>
      )}

      {/* Google / Manual Sign In / Guest Checkout modal overlay */}
      <AnimatePresence>
        {showBookingAuthModal && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 pointer-events-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 30 }}
              transition={{ type: "spring", stiffness: 350, damping: 26 }}
              className="w-full max-w-md liquid-glass-modal rounded-[2.5rem] p-6 flex flex-col relative text-left max-h-[88vh] overflow-y-auto scrollbar-thin"
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={() => {
                  setShowBookingAuthModal(false);
                  setPendingGoogleUser(null);
                  setPendingGooglePassword("");
                }}
                className="absolute top-6 right-6 p-1.5 rounded-full hover:bg-white/60 transition-colors text-[#1A1830]/45 hover:text-[#1A1830] cursor-pointer border-none bg-transparent"
              >
                <X size={15} />
              </button>

              {pendingGoogleUser ? (
                <form onSubmit={handleCompletePendingGoogleSignup} className="space-y-4">
                  <div className="pr-6">
                    <span className="text-[11px] font-semibold text-black/50 block mb-1">
                      Complete Google Sign-Up
                    </span>
                    <h2 className="text-xl font-bold tracking-tight text-black font-heading leading-tight">
                      Set a password to confirm booking
                    </h2>
                    <p className="text-xs text-black/55 font-medium mt-1 leading-relaxed">
                      Your Google account is connected. Create a password to finish registration and dispatch your booking.
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                    <div className="flex items-center gap-3 min-w-0">
                      {pendingGoogleUser.user.photoURL ? (
                        <img
                          src={pendingGoogleUser.user.photoURL}
                          alt={pendingGoogleUser.user.displayName || "User"}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover shrink-0 border border-black/10"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full liquid-glass-btn-dark font-bold flex items-center justify-center text-sm shrink-0">
                          {(pendingGoogleUser.user.displayName || pendingGoogleUser.user.email || "U")[0].toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-black truncate">
                          {pendingGoogleUser.user.displayName || "Google User"}
                        </div>
                        <div className="text-[11px] text-black/60 truncate">
                          {pendingGoogleUser.user.email}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingGoogleUser(null);
                        setPendingGooglePassword("");
                        setAuthError("");
                      }}
                      className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 underline cursor-pointer border-none bg-transparent shrink-0"
                    >
                      Change
                    </button>
                  </div>

                  {authError && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-900 font-semibold text-xs leading-normal">
                      {authError}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="text-[9px] font-black uppercase tracking-wider text-black/45">Account Password</label>
                      <span className="text-[10px] text-black/45">Min 6 chars</span>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                      <input
                        required
                        type={showPendingGooglePassword ? "text" : "password"}
                        value={pendingGooglePassword}
                        onChange={(e) => setPendingGooglePassword(e.target.value)}
                        placeholder="Create a secure password"
                        className="w-full text-xs font-semibold liquid-glass-input pl-10 pr-10 py-3 rounded-xl text-[#1A1830]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPendingGooglePassword(!showPendingGooglePassword)}
                        className="absolute right-3.5 top-3.5 text-black/35 hover:text-black border-none bg-transparent cursor-pointer p-0"
                      >
                        {showPendingGooglePassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase tracking-wider text-black/45">Mobile Number (Optional)</label>
                    <input
                      type="text"
                      value={pendingGooglePhone}
                      onChange={(e) => setPendingGooglePhone(e.target.value)}
                      placeholder="+27 82 555 1234"
                      className="w-full text-xs font-semibold liquid-glass-input p-3 rounded-xl text-[#1A1830]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSigningUp}
                    className="w-full py-3.5 px-4 text-xs font-bold uppercase tracking-wider rounded-2xl liquid-glass-btn-dark cursor-pointer disabled:opacity-60"
                  >
                    {isSigningUp ? "Completing..." : "Complete Sign-Up & Book"}
                  </button>
                </form>
              ) : (
                <>
                  <div className="mb-4 pr-6">
                    <span className="text-[11px] font-semibold text-black/50 block mb-1">
                      Booking Confirmation
                    </span>
                    <h2 className="text-xl font-bold tracking-tight text-black font-heading leading-tight">
                      Sign in or Book as Guest
                    </h2>
                    <p className="text-xs text-black/55 font-medium mt-1 leading-relaxed">
                      Sign up or log in with Google or email & password, or continue directly as a guest.
                    </p>
                  </div>

                  {authError && (
                    <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-xl text-red-900 font-semibold text-xs leading-normal">
                      {authError}
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => handleGoogleSignIn(true)}
                      disabled={isSigningUp}
                      className="w-full py-3 px-4 text-xs font-bold rounded-2xl liquid-glass-btn-dark flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isSigningUp ? (
                        <>
                          <span className="w-4 h-4 border-2 border-white/25 border-t-white rounded-full animate-spin" />
                          <span>Connecting Google...</span>
                        </>
                      ) : (
                        <>
                          <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                            <GoogleIcon className="w-3.5 h-3.5" />
                          </span>
                          <span>Continue with Google & Book</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleContinueAsGuest}
                      className="w-full py-2.5 px-4 text-xs font-bold rounded-2xl liquid-glass-btn text-[#1A1830] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <User size={14} className="text-black/70" />
                      <span>Continue & Book as Guest</span>
                    </button>
                  </div>

                  <div className="relative flex items-center justify-center py-3">
                    <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-black/10" /></div>
                    <span className="relative bg-white/75 backdrop-blur-md px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest text-black/45">
                      Or use email & password
                    </span>
                  </div>

                  <div className="flex liquid-glass-surface p-1 rounded-xl mb-3">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTabMode("register");
                        setAuthError("");
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        authTabMode === "register"
                          ? "liquid-glass-btn-dark"
                          : "bg-transparent border-transparent text-[#1A1830]/60 hover:text-[#1A1830]"
                      }`}
                    >
                      Sign Up
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTabMode("login");
                        setAuthError("");
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        authTabMode === "login"
                          ? "liquid-glass-btn-dark"
                          : "bg-transparent border-transparent text-[#1A1830]/60 hover:text-[#1A1830]"
                      }`}
                    >
                      Log In
                    </button>
                  </div>

                  {authTabMode === "register" ? (
                    <form onSubmit={(e) => handleManualRegister(e, true)} className="space-y-2.5">
                      <input
                        required
                        type="text"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Full Name"
                        className="w-full text-xs font-semibold liquid-glass-input px-3.5 py-2.5 rounded-xl text-[#1A1830]"
                      />
                      <input
                        required
                        type="email"
                        value={manualEmail}
                        onChange={(e) => setManualEmail(e.target.value)}
                        placeholder="Email Address"
                        className="w-full text-xs font-semibold liquid-glass-input px-3.5 py-2.5 rounded-xl text-[#1A1830]"
                      />
                      <div className="relative">
                        <input
                          required
                          type={showManualPassword ? "text" : "password"}
                          value={manualPassword}
                          onChange={(e) => setManualPassword(e.target.value)}
                          placeholder="Password (min 6 chars)"
                          className="w-full text-xs font-semibold liquid-glass-input px-3.5 pr-10 py-2.5 rounded-xl text-[#1A1830]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowManualPassword(!showManualPassword)}
                          className="absolute right-3 top-2.5 text-black/35 hover:text-black border-none bg-transparent cursor-pointer p-0"
                        >
                          {showManualPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      <button
                        type="submit"
                        className="w-full py-3 text-xs font-bold uppercase tracking-wider rounded-2xl liquid-glass-btn-dark cursor-pointer"
                      >
                        Create Account & Book
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={(e) => handleManualLogin(e, true)} className="space-y-2.5">
                      <input
                        required
                        type="email"
                        value={manualEmail}
                        onChange={(e) => setManualEmail(e.target.value)}
                        placeholder="Email Address"
                        className="w-full text-xs font-semibold liquid-glass-input px-3.5 py-2.5 rounded-xl text-[#1A1830]"
                      />
                      <div className="relative">
                        <input
                          required
                          type={showManualPassword ? "text" : "password"}
                          value={manualPassword}
                          onChange={(e) => setManualPassword(e.target.value)}
                          placeholder="Password"
                          className="w-full text-xs font-semibold liquid-glass-input px-3.5 pr-10 py-2.5 rounded-xl text-[#1A1830]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowManualPassword(!showManualPassword)}
                          className="absolute right-3 top-2.5 text-black/35 hover:text-black border-none bg-transparent cursor-pointer p-0"
                        >
                          {showManualPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          className="text-[11px] font-semibold text-black/55 hover:text-black underline cursor-pointer border-none bg-transparent p-0"
                        >
                          Forgot password?
                        </button>
                      </div>
                      {forgotPasswordNotice && (
                        <div className="p-2.5 liquid-glass-surface rounded-xl text-[11px] font-semibold text-[#1A1830]/80 leading-normal">
                          {forgotPasswordNotice}
                        </div>
                      )}
                      <button
                        type="submit"
                        className="w-full py-3 text-xs font-bold uppercase tracking-wider rounded-2xl liquid-glass-btn-dark cursor-pointer"
                      >
                        Log In & Book
                      </button>
                    </form>
                  )}
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Payment Success Toast */}
      <AnimatePresence>
        {paymentSuccessNotification && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-50 liquid-glass-header-dark text-white px-5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold"
          >
            <div className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center text-white shrink-0">
              <Check size={14} className="stroke-[3]" />
            </div>
            <span>{paymentSuccessNotification}</span>
            <button
              onClick={() => setPaymentSuccessNotification(null)}
              className="text-white/60 hover:text-white ml-2 cursor-pointer"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>


      {/* Client Direct Invoice, EFT Banking Details & Proof-of-Payment Modal */}
      <AnimatePresence>
        {clientInvoiceBooking && (() => {
          const liveBookingMatch =
            bookings.find((b) => b.id === clientInvoiceBooking.id) || clientInvoiceBooking;
          const effectiveBookingInv = getEffectiveInvoice(liveBookingMatch);
          const activeInv = mergeInvoiceRecords(
            effectiveBookingInv,
            fullModalInvoice &&
              effectiveBookingInv &&
              fullModalInvoice.id === effectiveBookingInv.id
              ? fullModalInvoice
              : fullModalInvoice || liveBookingMatch.invoice
          );
          if (!activeInv) return null;

          const statusInfo = getInvoiceStatusDisplay(activeInv);
          const banking = activeInv.bankingSnapshot;
          const accountDisplay = banking?.accountNumber || banking?.accountNumberMasked || "";
          const paymentRef = activeInv.paymentReference || activeInv.invoiceNumber;

          return (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
              <motion.div
                initial={{ scale: 0.95, opacity: 0, y: 15 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 15 }}
                className="liquid-glass-modal rounded-[2rem] w-full max-w-xl overflow-hidden my-6"
              >
                {/* Header */}
                <div className="p-6 pb-4 liquid-glass-header-dark text-white flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center text-white">
                      <Receipt size={20} />
                    </div>
                    <div>
                      <h3 className="font-black text-lg tracking-tight text-white leading-tight">
                        {activeInv.status === "paid"
                          ? "Paid Invoice Receipt"
                          : activeInv.status === "void"
                            ? "Voided Invoice"
                            : "Invoice & Direct EFT Payment"}
                      </h3>
                      <p className="text-xs text-white/60 font-medium">
                        {clientInvoiceBooking.providerName} • Invoice #{activeInv.invoiceNumber}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setClientInvoiceBooking(null);
                      setFullModalInvoice(null);
                    }}
                    className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition-all cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Service Details Bar */}
                <div className="bg-white/40 backdrop-blur-md px-6 py-3 border-b border-black/5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-black/40 uppercase tracking-wider block">Service</span>
                    <span className="font-bold text-black">{clientInvoiceBooking.serviceName}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-black/40 uppercase tracking-wider block">Due Date</span>
                    <span className="font-bold text-black tabular-nums">
                      {activeInv.dueDate
                        ? new Date(activeInv.dueDate).toLocaleDateString()
                        : clientInvoiceBooking.scheduledTime || "On Receipt"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-black/45 block">Status</span>
                    <span className={`inline-flex items-center gap-1 font-semibold text-xs ${statusInfo.textClass}`}>
                      {activeInv.status === "paid" || activeInv.status === "arrangement_approved" ? (
                        <CheckCircle2 size={12} />
                      ) : activeInv.status === "payment_submitted" ? (
                        <FileCheck size={12} />
                      ) : (
                        <AlertCircle size={12} />
                      )}
                      {statusInfo.label}
                    </span>
                  </div>
                </div>

                {/* Content Body */}
                <div className="p-6 max-h-[64vh] overflow-y-auto space-y-5">
                  {/* Itemized Line Items */}
                  <div className="space-y-2">
                    <h4 className="text-[10px] font-bold text-black/40 uppercase tracking-widest">
                      Itemized Cost Breakdown
                    </h4>
                    <div className="liquid-glass-surface rounded-2xl overflow-hidden divide-y divide-black/5 text-xs">
                      <div className="p-3 bg-white/35 flex justify-between items-center">
                        <div>
                          <p className="font-bold text-[#1A1830]">
                            {activeInv.pricingMode === "flat"
                              ? (activeInv.serviceChargeLabel || clientInvoiceBooking.serviceName || "Service Charge")
                              : "Trade Labor & Execution"}
                          </p>
                          <p className="text-[11px] text-black/40">
                            {activeInv.pricingMode === "flat"
                              ? activeInv.serviceDescription || "Custom service price set by provider"
                              : `${activeInv.hoursWorked} hrs @ ${formatZar(activeInv.hourlyRate)}/hr`}
                          </p>
                        </div>
                        <span className="font-bold text-[#1A1830] tabular-nums">
                          {formatZar(activeInv.laborTotal)}
                        </span>
                      </div>

                      {activeInv.items?.map((it) => (
                        <div key={it.id} className="p-3 bg-white/20 flex justify-between items-center">
                          <div>
                            <p className="font-bold text-[#1A1830]">{it.description}</p>
                            <p className="text-[11px] text-black/40">
                              {it.quantity} × {formatZar(it.unitPrice)}
                            </p>
                          </div>
                          <span className="font-bold text-[#1A1830] tabular-nums">{formatZar(it.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Subtotals & Taxes */}
                  <div className="liquid-glass-surface rounded-2xl p-4 space-y-1.5 text-xs">
                    <div className="flex justify-between text-black/60">
                      <span>Subtotal:</span>
                      <span className="font-bold text-black tabular-nums">
                        {formatZar(activeInv.subtotal)}
                      </span>
                    </div>
                    <div className="flex justify-between text-black/60">
                      <span>
                        Tax / VAT
                        {typeof activeInv.taxRate === "number" && activeInv.taxRate > 0
                          ? ` (${activeInv.taxRate <= 1 ? (activeInv.taxRate * 100).toFixed(0) : activeInv.taxRate}%)`
                          : ""}
                        :
                      </span>
                      <span className="font-bold text-black tabular-nums">
                        {formatZar(activeInv.tax)}
                      </span>
                    </div>
                    <div className="border-t border-black/10 pt-2.5 flex justify-between items-center text-sm">
                      <span className="font-black text-black uppercase tracking-wider">Total Due to Business:</span>
                      <span className="font-black text-2xl text-black tabular-nums">
                        {formatZar(activeInv.total)}
                      </span>
                    </div>
                  </div>

                  {activeInv.notes && (
                    <div className="p-3 liquid-glass-surface rounded-xl text-xs text-[#1A1830]/70">
                      <span className="font-bold text-[#1A1830] block mb-0.5">Provider Notes:</span>
                      {activeInv.notes}
                    </div>
                  )}

                  {/* Void Notice */}
                  {activeInv.status === "void" && (
                    <div className="p-4 liquid-glass-surface rounded-2xl text-xs space-y-1">
                      <div className="font-bold text-[#1A1830]">This invoice has been voided</div>
                      {activeInv.voidReason && (
                        <p className="text-[#1A1830]/70">Reason: {activeInv.voidReason}</p>
                      )}
                    </div>
                  )}

                  {/* Business Registered Banking Details (EFT Direct Pay) */}
                  {activeInv.status !== "void" && (
                    <div className="liquid-glass-surface rounded-2xl p-4 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-black uppercase tracking-widest text-black flex items-center gap-1.5">
                          <Landmark size={14} /> Pay Directly via EFT / Bank Transfer
                        </h4>
                        {isLoadingModalInvoice && (
                          <span className="text-[10px] text-black/45 font-semibold">Loading details...</span>
                        )}
                      </div>

                      {banking ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 liquid-glass-surface p-3.5 rounded-xl">
                          <div>
                            <span className="text-[10px] font-bold text-black/40 uppercase block">Account Holder</span>
                            <span className="font-bold text-black">{banking.accountHolderName}</span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-black/40 uppercase block">Bank Name</span>
                            <span className="font-bold text-black">{banking.bankName}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 sm:col-span-2 border-t border-black/5 pt-2">
                            <div>
                              <span className="text-[10px] font-bold text-black/40 uppercase block">Account Number</span>
                              <span className="font-mono font-black text-sm text-black">{accountDisplay}</span>
                            </div>
                            {banking.accountNumber && (
                              <button
                                type="button"
                                onClick={() => void handleCopyEftValue("account", banking.accountNumber!)}
                                className="px-2.5 py-1.5 rounded-lg liquid-glass-btn text-[#1A1830] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Copy size={11} />
                                {copiedField === "account" ? "Copied" : "Copy"}
                              </button>
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-black/40 uppercase block">Account Type</span>
                            <span className="font-bold text-black capitalize">{banking.accountType}</span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-black/40 uppercase block">Branch Code</span>
                            <span className="font-mono font-bold text-black">{banking.branchCode}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 sm:col-span-2 border-t border-black/5 pt-2">
                            <div>
                              <span className="text-[10px] font-bold text-black/40 uppercase block">Payment Reference</span>
                              <span className="font-mono font-black text-black">{paymentRef}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopyEftValue("reference", paymentRef)}
                              className="px-2.5 py-1.5 rounded-lg liquid-glass-btn text-[#1A1830] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Copy size={11} />
                              {copiedField === "reference" ? "Copied" : "Copy"}
                            </button>
                          </div>
                          {banking.paymentInstructions && (
                            <div className="sm:col-span-2 border-t border-black/5 pt-2 text-[11px] text-black/65">
                              <span className="font-bold text-black block mb-0.5">Payment Instructions:</span>
                              {banking.paymentInstructions}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="p-3 liquid-glass-surface rounded-xl text-[#1A1830]/65 text-[11px]">
                          Banking details were not attached to this invoice yet. Contact {clientInvoiceBooking.providerName} via messages if needed.
                        </div>
                      )}

                      <p className="text-[11px] text-black/55 leading-relaxed">
                        UrbanDash does not process customer payments. Transfer the exact total directly to the business account above, then upload your proof of payment below.
                      </p>
                    </div>
                  )}

                  {/* Paid Stamp */}
                  {activeInv.status === "paid" && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-emerald-800 font-bold">
                          <CheckCircle2 size={16} className="text-emerald-600" />
                          <span>Payment Verified by Business</span>
                        </div>
                        <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-100/60 px-2 py-0.5 rounded-md">
                          {paymentRef}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2 text-[11px] text-emerald-700 pt-1">
                        <span>Method: {activeInv.paymentMethod || "Direct EFT / Bank Transfer"}</span>
                        <span>
                          Verified:{" "}
                          {activeInv.paidAt
                            ? new Date(activeInv.paidAt).toLocaleString()
                            : "Confirmed"}
                        </span>
                      </div>
                      {activeInv.paymentVerification?.verifiedByName && (
                        <div className="text-[11px] text-emerald-800/80 border-t border-emerald-200/60 pt-1.5">
                          Confirmed by {activeInv.paymentVerification.verifiedByName}
                          {activeInv.paymentVerification.note ? ` — "${activeInv.paymentVerification.note}"` : ""}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Proof Status Alerts & Submission Form for Unsettled Invoices */}
                  {activeInv.status !== "paid" && activeInv.status !== "void" && (
                    <div id="client-proof-upload-section" className="space-y-4 pt-1">
                      {activeInv.status === "payment_submitted" && activeInv.proofOfPayment && (
                        <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-2xl space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2 text-blue-900 font-bold">
                            <span className="flex items-center gap-1.5">
                              <FileCheck size={14} /> Payment Submitted – Awaiting Verification
                            </span>
                            <span className="text-[10px] font-medium">
                              {new Date(activeInv.proofOfPayment.submittedAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-[11px] text-blue-800">
                            File submitted: <span className="font-bold">{activeInv.proofOfPayment.fileName}</span>
                            {activeInv.proofOfPayment.message ? ` — "${activeInv.proofOfPayment.message}"` : ""}
                          </p>
                          {activeInv.proofOfPayment.fileDataUrl &&
                            activeInv.proofOfPayment.fileType?.startsWith("image/") && (
                              <img
                                src={activeInv.proofOfPayment.fileDataUrl}
                                alt="Submitted proof of payment"
                                className="max-h-40 rounded-xl border border-blue-200 object-contain bg-white"
                              />
                            )}
                        </div>
                      )}

                      {activeInv.status === "additional_proof_requested" && (
                        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-1">
                          <div className="font-bold flex items-center gap-1.5">
                            <AlertCircle size={14} /> Business Requested Additional Proof
                          </div>
                          <p className="text-[11px]">
                            {activeInv.paymentVerification?.note ||
                              "Please upload a clearer receipt or bank confirmation showing the payment reference."}
                          </p>
                        </div>
                      )}

                      {activeInv.paymentVerification?.status === "not_received" && (
                        <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 space-y-1">
                          <div className="font-bold flex items-center gap-1.5">
                            <AlertCircle size={14} /> Previous Submission Not Verified
                          </div>
                          <p className="text-[11px]">
                            {activeInv.paymentVerification.note ||
                              "The business indicated payment was not yet received in their bank account. Please double-check the transfer and submit updated proof."}
                          </p>
                        </div>
                      )}

                      <form onSubmit={(e) => void handleSubmitProofOfPayment(e)} className="space-y-3 liquid-glass-surface rounded-2xl p-4">
                        <h4 className="text-xs font-black uppercase tracking-widest text-black flex items-center gap-1.5">
                          <Upload size={14} />
                          {activeInv.status === "payment_submitted"
                            ? "Update Proof of Payment"
                            : "I've Made the Payment"}
                        </h4>

                        <div>
                          <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1.5">
                            Upload Proof of Payment (PNG, JPG, WEBP, or PDF)
                          </label>
                          <label className="w-full flex flex-col items-center justify-center p-4 rounded-xl border border-dashed border-[#1A1830]/20 bg-white/40 hover:bg-white/65 backdrop-blur-md transition-colors cursor-pointer text-center">
                            <Upload size={18} className="text-black/60 mb-1" />
                            <span className="text-xs font-bold text-black">
                              {proofFileName ? proofFileName : "Choose receipt image or PDF"}
                            </span>
                            <span className="text-[10px] text-black/45 mt-0.5">
                              Attach bank transfer confirmation or screenshot
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,application/pdf"
                              onChange={(e) => handleProofFileSelect(e.target.files?.[0] || null)}
                              className="hidden"
                            />
                          </label>
                        </div>

                        {proofFileDataUrl && proofFileType.startsWith("image/") && (
                          <div className="p-2 liquid-glass-surface rounded-xl">
                            <img
                              src={proofFileDataUrl}
                              alt="Proof preview"
                              className="max-h-36 mx-auto rounded-lg object-contain"
                            />
                          </div>
                        )}

                        <div>
                          <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                            Optional Note for Business
                          </label>
                          <textarea
                            value={proofMessage}
                            onChange={(e) => setProofMessage(e.target.value)}
                            placeholder="e.g. Immediate EFT sent from FNB with reference above"
                            className="w-full text-xs font-semibold px-3 py-2 liquid-glass-input rounded-xl h-16 resize-none text-[#1A1830]"
                          />
                        </div>

                        {proofError && (
                          <div className="p-3 bg-red-50/80 backdrop-blur-md border border-red-200 rounded-xl text-red-900 font-semibold text-xs">
                            {proofError}
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={isSubmittingProof}
                          className="w-full py-3.5 liquid-glass-btn-dark font-bold text-xs uppercase tracking-wider rounded-xl cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40"
                        >
                          {isSubmittingProof ? (
                            <>
                              <div className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                              Uploading Proof...
                            </>
                          ) : (
                            <>
                              <FileCheck size={14} /> I&apos;ve Made the Payment – Submit Proof
                            </>
                          )}
                        </button>
                      </form>

                      {/* Payment Arrangement Section */}
                      <div id="client-arrangement-section" className="liquid-glass-surface rounded-2xl p-4 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-xs font-black uppercase tracking-widest text-black flex items-center gap-1.5">
                            <CalendarClock size={14} /> Payment Arrangement
                          </h4>
                          <button
                            type="button"
                            onClick={() => setShowArrangementForm((prev) => !prev)}
                            className="text-[11px] font-bold text-black hover:underline cursor-pointer"
                          >
                            {showArrangementForm ? "Hide Form" : "Request Arrangement"}
                          </button>
                        </div>

                        {activeInv.paymentArrangement && (
                          <div className="p-3 liquid-glass-surface rounded-xl space-y-1 text-[11px]">
                            <div className="flex justify-between font-bold text-black">
                              <span>Current Status:</span>
                              <span className="capitalize">{activeInv.paymentArrangement.status}</span>
                            </div>
                            {activeInv.paymentArrangement.agreedDate && (
                              <p className="text-emerald-700 font-semibold">
                                Agreed Payment Date: {new Date(activeInv.paymentArrangement.agreedDate).toLocaleDateString()}
                                {activeInv.paymentArrangement.agreedAmount !== undefined
                                  ? ` • ${formatZar(activeInv.paymentArrangement.agreedAmount)}`
                                  : ""}
                              </p>
                            )}
                            {activeInv.paymentArrangement.requestedDate && !activeInv.paymentArrangement.agreedDate && (
                              <p className="text-black/70">
                                Proposed Date: {new Date(activeInv.paymentArrangement.requestedDate).toLocaleDateString()}
                                {activeInv.paymentArrangement.requestedAmount !== undefined
                                  ? ` • ${formatZar(activeInv.paymentArrangement.requestedAmount)}`
                                  : ""}
                              </p>
                            )}
                            {activeInv.paymentArrangement.terms && (
                              <p className="text-black/60">Business Terms: {activeInv.paymentArrangement.terms}</p>
                            )}
                          </div>
                        )}

                        {showArrangementForm && (
                          <form onSubmit={(e) => void handleRequestPaymentArrangement(e, "modal")} className="space-y-2.5 pt-1">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                                  Proposed Payment Date
                                </label>
                                <input
                                  type="date"
                                  required
                                  value={arrangementDate}
                                  onChange={(e) => setArrangementDate(e.target.value)}
                                  className="w-full text-xs font-semibold px-3 py-2 liquid-glass-input rounded-xl text-[#1A1830]"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                                  Proposed Amount (Optional)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="1"
                                  value={arrangementAmount}
                                  onChange={(e) => setArrangementAmount(e.target.value)}
                                  placeholder={activeInv.total.toFixed(2)}
                                  className="w-full text-xs font-semibold px-3 py-2 liquid-glass-input rounded-xl text-[#1A1830]"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-black/50 uppercase tracking-wider mb-1">
                                Repayment Plan / Notes
                              </label>
                              <textarea
                                value={arrangementNotes}
                                onChange={(e) => setArrangementNotes(e.target.value)}
                                placeholder="Explain when you will settle the balance..."
                                className="w-full text-xs font-semibold px-3 py-2 liquid-glass-input rounded-xl h-14 resize-none text-[#1A1830]"
                              />
                            </div>
                            {arrangementError && (
                              <div className="p-2.5 bg-red-50/80 backdrop-blur-md border border-red-200 rounded-xl text-xs font-bold text-red-700">
                                {arrangementError}
                              </div>
                            )}
                            <button
                              type="submit"
                              disabled={isSubmittingArrangement}
                              className="w-full py-2.5 liquid-glass-btn-dark text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer disabled:opacity-40"
                            >
                              {isSubmittingArrangement ? "Sending Request..." : "Send Payment Arrangement Request"}
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Modal Footer */}
                <div className="p-4 border-t border-black/5 bg-white/40 backdrop-blur-md flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setClientInvoiceBooking(null);
                      setFullModalInvoice(null);
                    }}
                    className="px-4 py-2 rounded-xl liquid-glass-btn text-xs font-bold text-[#1A1830]/80 cursor-pointer"
                  >
                    Close
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDownloadCustomerInvoicePdf(activeInv, clientInvoiceBooking)}
                      className="px-4 py-2 rounded-xl liquid-glass-btn-dark font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download size={13} /> Download PDF
                    </button>
                    {activeInv.status === "paid" && (
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="px-4 py-2 rounded-xl liquid-glass-btn text-[#1A1830] font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer size={13} /> Print
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Provider Customer Reviews & Trust Modal */}
      {reviewsModalProvider && (
        <ProviderReviewsModal
          provider={reviewsModalProvider}
          reviews={reviews}
          defaultServiceName={selectedService || undefined}
          defaultClientName={currentUser?.name}
          defaultClientId={currentUser?.email || undefined}
          onSubmitReview={handleSubmitReview}
          onClose={() => setReviewsModalProvider(null)}
        />
      )}

      {/* Post-Job Verified Booking Review Modal */}
      {reviewBookingTarget && (
        <LeaveBookingReviewModal
          booking={reviewBookingTarget}
          provider={localizedProviders.find(
            (p) => p.name.toLowerCase() === reviewBookingTarget.providerName.toLowerCase()
          )}
          clientName={currentUser?.name}
          clientId={currentUser?.email || undefined}
          onSubmitReview={handleSubmitReview}
          onClose={() => setReviewBookingTarget(null)}
        />
      )}

    </div>
  );
}

// Custom dashed route line drawn natively on real Google Maps via low-level maps object instantiation
function GoogleMapTrackingPath({
  providerLat,
  providerLng,
  userLat,
  userLng
}: {
  providerLat: number;
  providerLng: number;
  userLat: number;
  userLng: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    const googleObj = (window as any).google;
    if (!googleObj || !googleObj.maps) return;

    // Line drawing configuration
    const lineSymbol = {
      path: "M 0,-1 0,1",
      strokeOpacity: 1,
      scale: 3,
    };

    const polyline = new googleObj.maps.Polyline({
      path: [
        { lat: providerLat, lng: providerLng },
        { lat: userLat, lng: userLng }
      ],
      strokeColor: "#8B5CF6",
      strokeOpacity: 0,
      strokeWeight: 4,
      icons: [
        {
          icon: lineSymbol,
          offset: "0",
          repeat: "20px",
        }
      ],
      map: map
    });

    return () => {
      polyline.setMap(null);
    };
  }, [map, providerLat, providerLng, userLat, userLng]);

  return null;
}
