import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, ArrowRight, MapPin, Search, Star, Shield, Menu, X, Wrench, Zap, Droplets, AlertCircle, Hammer, Plus, Check, Lock, User, Mail, Power, MessageSquare, Building2, Battery, Wifi, Signal, ChevronRight, Phone, Bell, Compass, List, ChevronDown, CheckCircle2, Sprout, Twitter, Instagram, Facebook, Linkedin, Eye, EyeOff, CreditCard, ExternalLink, Navigation, Landmark } from "lucide-react";
import { useState, useRef, FormEvent, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { GlassButton } from "@/components/ui/apple-tahoe-liquid-glass-button";
import PhoneMockupBasic from "@/components/ui/phone-mockups-1";
import { BusinessProvider } from "../types";
import {
  sanitizeClientString,
  validateClientEmail,
  validateClientPhone,
  reportSecurityEvent,
  hashPasswordClient,
  verifyPasswordClient
} from "../lib/security";
import {
  SUGGESTABLE_PLACES,
  SuggestablePlace,
  PlaceSuggestion,
  createPlacesSessionToken,
  autocompletePlaces,
  getPlaceDetails,
  geocodeAddress,
  reverseGeocodeCoords,
  detectSuburbFromAddress,
  isValidCoordinate,
  detectCurrentBrowserLocation
} from "../lib/location";
import { GoogleIcon } from "./GoogleIcon";
import {
  signInWithGoogleAccount,
  signOutFirebase,
  subscribeToAuthState,
  saveClientProfile,
  getClientProfile,
  saveProviderToFirestore,
  findProviderByEmailInFirestore,
  saveContactInquiryToFirestore,
  resetPasswordWithFirebase,
  getProvidersFromFirestore,
  updateProviderApprovalInFirestore,
  setBusinessSessionToken,
  saveProviderBankingApi,
  establishBusinessSessionFromFirebase,
  establishCustomerSession,
  verifyWhopSubscriptionApi,
  isBusinessSubscriptionActive
} from "../firebaseService";
import type { User as FirebaseUser } from "firebase/auth";
import { auth } from "../firebaseClient";

const BUSINESS_CHECKOUT_URL = "https://whop.com/checkout/plan_ciPWdvzXBOLnY";

interface LandingPageProps {
  onNavigateToBooking: (query?: string) => void;
  onBusinessLoginSuccess: (business: BusinessProvider) => void;
}

export default function LandingPage({ onNavigateToBooking, onBusinessLoginSuccess }: LandingPageProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [email, setEmail] = useState("");
  const [isWaitlistSuccess, setIsWaitlistSuccess] = useState(false);
  const [waitlistError, setWaitlistError] = useState("");

  // Interactive user/customer dashboard mockup states
  const [mockUserTab, setMockUserTab] = useState<"explore" | "bookings" | "location" | "profile">("explore");
  const [mockActiveLocation, setMockActiveLocation] = useState("Scottsville House (Default)");
  const [mockSelectedCategory, setMockSelectedCategory] = useState<"plumbing" | "electrical" | "cleaning" | null>(null);
  const [mockSelectedProvider, setMockSelectedProvider] = useState<{ id: string; name: string; rating: number; fee: number; eta: string; reviews: number } | null>(null);
  const [mockBookingSuccess, setMockBookingSuccess] = useState(false);
  const [mockBookingDate, setMockBookingDate] = useState("Today");
  const [mockBookingTime, setMockBookingTime] = useState("14:30 PM");
  const [mockChatOpenId, setMockChatOpenId] = useState<string | null>(null);

  const [mockUserBookings, setMockUserBookings] = useState([
    { id: "ub1", provider: "Scottsville Plumbing", category: "plumbing", service: "Emergency Leak Repair", date: "Today", time: "14:15", status: "accepted" },
    { id: "ub2", provider: "VoltSafe Repairs", category: "electrical", service: "Power Short Circuit Check", date: "Tomorrow", time: "10:00", status: "pending" }
  ]);
  const [mockUserMessages, setMockUserMessages] = useState([
    { id: "um1", sender: "provider", text: "Hello! I am loading diagnostic tools into my service truck now.", time: "14:10 PM" },
    { id: "um2", sender: "user", text: "Excellent, thank you! Please check the main grid next to the garage gate.", time: "14:11 PM" }
  ]);
  const [mockUserInputText, setMockUserInputText] = useState("");
  
  // Register My Business States
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"register" | "login">("register");
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [isContactOpen, setIsContactOpen] = useState(false);

  // Contact Us Modal States
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [isContactSubmitting, setIsContactSubmitting] = useState(false);
  const [contactSuccess, setContactSuccess] = useState(false);
  const [contactError, setContactError] = useState("");
  
  // 4-Step Wizard Navigation & Validation (Credentials -> Parameters -> Service Area -> Payment)
  const [registerStep, setRegisterStep] = useState<number>(1);
  const [registrationError, setRegistrationError] = useState("");
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);

  const [isRegisterSuccess, setIsRegisterSuccess] = useState(false);
  const [isRegisterSubmitting, setIsRegisterSubmitting] = useState(false);
  const [registeredBizResult, setRegisteredBizResult] = useState<any>(null);
  const checkoutRedirectLinkRef = useRef<HTMLAnchorElement>(null);


  
  // Registration Inputs
  const [newBizName, setNewBizName] = useState("");
  const [newBizCategory, setNewBizCategory] = useState("plumbing");
  const [newBizOwnerName, setNewBizOwnerName] = useState("");
  const [newBizEmail, setNewBizEmail] = useState("");
  const [newBizPhone, setNewBizPhone] = useState("");
  const [newBizPassword, setNewBizPassword] = useState("");
  const [newBizSuburb, setNewBizSuburb] = useState("Scottsville Central");
  const [newBizAddress, setNewBizAddress] = useState("");
  const [newBizPlaceId, setNewBizPlaceId] = useState("");
  const [newBizCity, setNewBizCity] = useState("");
  const [newBizPostalCode, setNewBizPostalCode] = useState("");
  const [newBizLat, setNewBizLat] = useState<number | null>(null);
  const [newBizLng, setNewBizLng] = useState<number | null>(null);
  const [newBizAccHolder, setNewBizAccHolder] = useState("");
  const [newBizBankName, setNewBizBankName] = useState("");
  const [newBizAccNumber, setNewBizAccNumber] = useState("");
  const [newBizAccType, setNewBizAccType] = useState("Cheque / Current");
  const [newBizBranchCode, setNewBizBranchCode] = useState("");
  const [newBizPayInstructions, setNewBizPayInstructions] = useState("");
  const [isLocatingBizGps, setIsLocatingBizGps] = useState(false);
  type BizAddressOption =
    | { kind: "place"; suggestion: PlaceSuggestion }
    | { kind: "preset"; place: SuggestablePlace };
  const [registerAddressSuggestions, setRegisterAddressSuggestions] = useState<BizAddressOption[]>([]);
  const [showRegisterAddressSuggestions, setShowRegisterAddressSuggestions] = useState(false);
  const bizGeocodeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bizSessionTokenRef = useRef<string>(createPlacesSessionToken());

  // Login Inputs
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [partnerResetStatus, setPartnerResetStatus] = useState<string | null>(null);

  // Customer Google & Manual Sign-Up / Sign-In state
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [isGoogleAuthOpen, setIsGoogleAuthOpen] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState("");
  const [isGoogleBizLinked, setIsGoogleBizLinked] = useState(false);

  const [customerAuthMode, setCustomerAuthMode] = useState<"register" | "login">("register");
  const [customerManualName, setCustomerManualName] = useState("");
  const [customerManualEmail, setCustomerManualEmail] = useState("");
  const [customerManualPassword, setCustomerManualPassword] = useState("");
  const [customerManualPhone, setCustomerManualPhone] = useState("");
  const [showCustomerPassword, setShowCustomerPassword] = useState(false);
  const [customerResetStatus, setCustomerResetStatus] = useState<string | null>(null);

  // Admin Provider Approval state (visible only to verified admin zachmiles413@gmail.com)
  const [isAdminReviewOpen, setIsAdminReviewOpen] = useState(false);
  const [adminProviders, setAdminProviders] = useState<BusinessProvider[]>([]);
  const [isAdminLoading, setIsAdminLoading] = useState(false);
  const [adminActionNotice, setAdminActionNotice] = useState<string | null>(null);

  // Pending Google customer sign-up waiting for mandatory password setup
  const [pendingGoogleCustomer, setPendingGoogleCustomer] = useState<FirebaseUser | null>(null);
  const [pendingGooglePassword, setPendingGooglePassword] = useState("");
  const [pendingGooglePhone, setPendingGooglePhone] = useState("");
  const [showPendingGooglePassword, setShowPendingGooglePassword] = useState(false);

  const isAdminUser = (googleUser?.email || "").trim().toLowerCase() === "zachmiles413@gmail.com";

  const loadAdminProviders = async () => {
    setIsAdminLoading(true);
    setAdminActionNotice(null);
    let localList: BusinessProvider[] = [];
    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) localList = JSON.parse(saved);
    } catch {
      localList = [];
    }
    const remoteList = await getProvidersFromFirestore().catch(() => []);
    const map = new Map<string, BusinessProvider>();
    [...localList, ...remoteList].forEach((p) => {
      if (!p || !p.id) return;
      const existing = map.get(p.id);
      map.set(p.id, existing ? { ...existing, ...p } : p);
    });
    setAdminProviders(Array.from(map.values()));
    setIsAdminLoading(false);
  };

  const handleAdminApproval = async (providerId: string, status: "approved" | "rejected") => {
    setAdminActionNotice(null);
    const approvedAt = status === "approved" ? new Date().toISOString() : undefined;
    setAdminProviders((prev) =>
      prev.map((p) => (p.id === providerId ? { ...p, approvalStatus: status, approvedAt } : p))
    );
    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) {
        const list: BusinessProvider[] = JSON.parse(saved);
        const updated = list.map((p) =>
          p.id === providerId ? { ...p, approvalStatus: status, approvedAt } : p
        );
        localStorage.setItem("service_map_registered_businesses", JSON.stringify(updated));
        window.dispatchEvent(new Event("businesses-updated"));
      }
    } catch {
      // ignore storage failure
    }
    const ok = await updateProviderApprovalInFirestore(providerId, status);
    setAdminActionNotice(
      ok
        ? `Provider status updated to ${status}.`
        : `Updated locally (${status}); Firestore sync could not complete.`
    );
  };

  const handleForgotCustomerPassword = async () => {
    setCustomerResetStatus(null);
    setGoogleAuthError("");
    const emailTarget = customerManualEmail.trim().toLowerCase();
    if (!emailTarget || !validateClientEmail(emailTarget)) {
      setGoogleAuthError("Enter your account email above to receive a password reset link.");
      return;
    }
    const res = await resetPasswordWithFirebase(emailTarget);
    if (res.sent) {
      setCustomerResetStatus(`Password reset instructions sent to ${emailTarget}.`);
    } else {
      setCustomerResetStatus(
        "Email recovery requires Firebase Email/Password auth or signing in with Google for this account."
      );
    }
  };

  const handleForgotPartnerPassword = async () => {
    setPartnerResetStatus(null);
    setLoginError("");
    const emailTarget = loginEmail.trim().toLowerCase();
    if (!emailTarget || !validateClientEmail(emailTarget)) {
      setLoginError("Enter your business email above first to send a password reset.");
      return;
    }
    const res = await resetPasswordWithFirebase(emailTarget);
    if (res.sent) {
      setPartnerResetStatus(`Password reset email sent to ${emailTarget}.`);
    } else {
      setPartnerResetStatus(
        "Use 'Continue with Google' if your partner account is linked to Google, or contact urbandashapp@gmail.com."
      );
    }
  };

  const getStoredClientAccounts = (): any[] => {
    try {
      const saved = localStorage.getItem("service_map_client_accounts");
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  };

  useEffect(() => {
    const unsubscribe = subscribeToAuthState(async (fbUser) => {
      if (fbUser && !fbUser.isAnonymous) {
        const emailAddr = (fbUser.email || "").trim().toLowerCase();
        const accounts = getStoredClientAccounts();
        const hasLocal = accounts.some((a) => String(a.email || "").trim().toLowerCase() === emailAddr && Boolean(a.password));
        let hasCurrent = false;
        try {
          const cur = localStorage.getItem("service_map_current_user");
          if (cur) {
            const parsed = JSON.parse(cur);
            if (String(parsed.email || "").trim().toLowerCase() === emailAddr && parsed.authProvider !== "guest") {
              hasCurrent = true;
            }
          }
        } catch (e) {
          console.error(e);
        }
        if (hasLocal || hasCurrent) {
          setGoogleUser(fbUser);
          return;
        }
        const existingProfile = await getClientProfile(fbUser.uid).catch(() => null);
        if (existingProfile?.hasPassword) {
          setGoogleUser(fbUser);
        } else {
          setGoogleUser(null);
        }
      } else {
        setGoogleUser(null);
      }
    });
    return () => unsubscribe();
  }, []);

  const syncGoogleClientSession = async (fbUser: FirebaseUser, markPasswordSet: boolean = false) => {
    const existingProfile = await getClientProfile(fbUser.uid).catch(() => null);
    const displayName = existingProfile?.name || fbUser.displayName || fbUser.email?.split("@")[0] || "Urban Dash User";
    const emailAddr = (existingProfile?.email || fbUser.email || "").toLowerCase();
    const clientRecord = {
      uid: fbUser.uid,
      name: displayName,
      email: emailAddr,
      phone: existingProfile?.phone || "",
      address: existingProfile?.address || "",
      photoURL: fbUser.photoURL || "",
      authProvider: "google"
    };

    try {
      localStorage.setItem("service_map_current_user", JSON.stringify(clientRecord));
    } catch (e) {
      console.error(e);
    }

    if (emailAddr) {
      saveClientProfile(fbUser.uid, {
        name: displayName,
        email: emailAddr,
        phone: clientRecord.phone,
        address: clientRecord.address,
        ...(markPasswordSet ? { hasPassword: true } : {})
      }).catch(() => {});
    }
  };

  const handleCustomerGoogleAuth = async () => {
    setGoogleAuthError("");
    setIsGoogleLoading(true);
    const { user, error } = await signInWithGoogleAccount();
    if (!user) {
      setIsGoogleLoading(false);
      if (error) setGoogleAuthError(error);
      return;
    }

    const emailAddr = (user.email || "").trim().toLowerCase();
    const accounts = getStoredClientAccounts();
    const localAcc = accounts.find((a) => String(a.email || "").trim().toLowerCase() === emailAddr);
    const existingProfile = await getClientProfile(user.uid).catch(() => null);
    setIsGoogleLoading(false);

    if ((localAcc && localAcc.password) || existingProfile?.hasPassword) {
      // Returning Google user who already set a password -> log straight in
      setGoogleUser(user);
      await syncGoogleClientSession(user, true);
      setPendingGoogleCustomer(null);
      setIsGoogleAuthOpen(false);
      onNavigateToBooking();
      return;
    }

    // First-time Google sign-up -> require password before completing registration
    setPendingGoogleCustomer(user);
    setPendingGooglePassword("");
    setPendingGooglePhone(existingProfile?.phone || "");
    setGoogleAuthError("");
  };

  const handleCompletePendingGoogleCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingGoogleCustomer) return;
    setGoogleAuthError("");

    const pw = pendingGooglePassword;
    const phone = pendingGooglePhone.trim();
    if (!pw || pw.length < 6) {
      setGoogleAuthError("Please create a password of at least 6 characters.");
      return;
    }
    if (pw.length > 100) {
      setGoogleAuthError("Password exceeds maximum length.");
      return;
    }
    if (phone && !validateClientPhone(phone)) {
      setGoogleAuthError("Please enter a valid phone number.");
      return;
    }

    const fbUser = pendingGoogleCustomer;
    const displayName = sanitizeClientString(fbUser.displayName || fbUser.email?.split("@")[0] || "Urban Dash User").slice(0, 80);
    const emailAddr = sanitizeClientString((fbUser.email || "").trim().toLowerCase()).slice(0, 128);
    const cleanPhone = sanitizeClientString(phone).slice(0, 20);

    const hashedPassword = await hashPasswordClient(pw);
    const newAccount = {
      uid: fbUser.uid,
      name: displayName,
      email: emailAddr,
      password: hashedPassword,
      phone: cleanPhone,
      address: "",
      photoURL: fbUser.photoURL || "",
      authProvider: "google"
    };

    try {
      const accounts = getStoredClientAccounts().filter((a) => String(a.email || "").trim().toLowerCase() !== emailAddr);
      accounts.push(newAccount);
      localStorage.setItem("service_map_client_accounts", JSON.stringify(accounts));

      const sessionUser = {
        uid: fbUser.uid,
        name: displayName,
        email: emailAddr,
        phone: cleanPhone,
        address: "",
        photoURL: fbUser.photoURL || "",
        authProvider: "google"
      };
      localStorage.setItem("service_map_current_user", JSON.stringify(sessionUser));
    } catch (err) {
      console.error(err);
    }

    if (emailAddr) {
      await saveClientProfile(fbUser.uid, {
        name: displayName,
        email: emailAddr,
        phone: cleanPhone,
        address: "",
        hasPassword: true
      }).catch(() => {});
    }

    await establishCustomerSession({
      email: emailAddr,
      name: displayName,
      clientId: fbUser.uid
    });

    setGoogleUser(fbUser);
    setPendingGoogleCustomer(null);
    setPendingGooglePassword("");
    setPendingGooglePhone("");
    setIsGoogleAuthOpen(false);
    onNavigateToBooking();
  };

  const handleCustomerManualRegister = async (e: FormEvent) => {
    e.preventDefault();
    setGoogleAuthError("");
    setCustomerResetStatus(null);

    const name = sanitizeClientString(customerManualName.trim());
    const emailStr = sanitizeClientString(customerManualEmail.trim().toLowerCase());
    const pw = customerManualPassword;
    const phone = sanitizeClientString(customerManualPhone.trim());

    if (!name || name.length < 2) {
      setGoogleAuthError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!emailStr || !validateClientEmail(emailStr)) {
      setGoogleAuthError("Please enter a valid email address.");
      return;
    }
    if (!pw || pw.length < 6) {
      setGoogleAuthError("Password must be at least 6 characters.");
      return;
    }
    if (pw.length > 100) {
      setGoogleAuthError("Password exceeds maximum length.");
      return;
    }
    if (phone && !validateClientPhone(phone)) {
      setGoogleAuthError("Please enter a valid phone number.");
      return;
    }

    const accounts = getStoredClientAccounts();
    if (emailStr === "client@urbandash.io" || accounts.some((a) => String(a.email || "").trim().toLowerCase() === emailStr)) {
      setGoogleAuthError("An account with this email already exists. Please log in instead.");
      return;
    }

    const hashedPassword = await hashPasswordClient(pw);
    const newAcc = {
      name,
      email: emailStr,
      password: hashedPassword,
      phone,
      address: "",
      authProvider: "email"
    };

    try {
      accounts.push(newAcc);
      localStorage.setItem("service_map_client_accounts", JSON.stringify(accounts));
      const sessionUser = {
        name,
        email: emailStr,
        phone,
        address: "",
        authProvider: "email"
      };
      localStorage.setItem("service_map_current_user", JSON.stringify(sessionUser));
    } catch (err) {
      console.error(err);
    }
    void establishCustomerSession({ email: emailStr, name });

    setCustomerManualPassword("");
    setIsGoogleAuthOpen(false);
    onNavigateToBooking();
  };

  const handleCustomerManualLogin = async (e: FormEvent) => {
    e.preventDefault();
    setGoogleAuthError("");
    setCustomerResetStatus(null);

    const emailStr = sanitizeClientString(customerManualEmail.trim().toLowerCase());
    const pw = customerManualPassword;

    if (!emailStr || !pw) {
      setGoogleAuthError("Please enter your email and password.");
      return;
    }
    if (!validateClientEmail(emailStr)) {
      setGoogleAuthError("Please enter a valid email address.");
      return;
    }

    if (emailStr === "client@urbandash.io" && pw === "password") {
      const demoUser = {
        name: "Alex Morgan",
        email: "client@urbandash.io",
        phone: "+27 82 555 0199",
        address: "32 Epworth School Rd, Scottsville, PMB",
        authProvider: "email"
      };
      try {
        localStorage.setItem("service_map_current_user", JSON.stringify(demoUser));
      } catch (err) {
        console.error(err);
      }
      void establishCustomerSession({ email: demoUser.email, name: demoUser.name });
      setCustomerManualPassword("");
      setIsGoogleAuthOpen(false);
      onNavigateToBooking();
      return;
    }

    const accounts = getStoredClientAccounts();
    const matched = accounts.find((a) => String(a.email || "").trim().toLowerCase() === emailStr);
    if (!matched) {
      setGoogleAuthError("No customer account found with this email.");
      return;
    }
    const isPasswordValid = await verifyPasswordClient(pw, matched.password);
    if (!isPasswordValid) {
      setGoogleAuthError("Incorrect password. Please try again.");
      return;
    }

    const sessionUser = {
      uid: matched.uid,
      name: matched.name,
      email: matched.email,
      phone: matched.phone || "",
      address: matched.address || "",
      photoURL: matched.photoURL || "",
      authProvider: matched.authProvider || "email"
    };
    try {
      localStorage.setItem("service_map_current_user", JSON.stringify(sessionUser));
    } catch (err) {
      console.error(err);
    }
    void establishCustomerSession({
      email: sessionUser.email,
      name: sessionUser.name,
      clientId: sessionUser.uid
    });

    setCustomerManualPassword("");
    setIsGoogleAuthOpen(false);
    onNavigateToBooking();
  };

  const handlePartnerGoogleLogin = async () => {
    setLoginError("");
    setRegistrationError("");
    setIsGoogleLoading(true);
    const { user, error } = await signInWithGoogleAccount();
    setIsGoogleLoading(false);
    if (!user) {
      if (error) setLoginError(error);
      return;
    }

    const emailKey = (user.email || "").trim().toLowerCase();
    const displayName = user.displayName || emailKey.split("@")[0] || "Owner";

    // 1. Check localStorage registered businesses
    let matched: BusinessProvider | undefined;
    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) {
        const list: BusinessProvider[] = JSON.parse(saved);
        matched = list.find((b) => String(b.email || "").trim().toLowerCase() === emailKey);
      }
    } catch (e) {
      console.error(e);
    }

    // 2. Check Firestore providers directory
    if (!matched && emailKey) {
      const remoteMatch = await findProviderByEmailInFirestore(emailKey);
      if (remoteMatch) {
        matched = remoteMatch;
        try {
          const saved = localStorage.getItem("service_map_registered_businesses");
          const list: BusinessProvider[] = saved ? JSON.parse(saved) : [];
          if (!list.some((b) => b.id === remoteMatch.id)) {
            list.push(remoteMatch);
            localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
          }
        } catch (e) {
          console.error(e);
        }
      }
    }

    if (matched) {
      if (!matched.firebaseUid && user.uid) {
        matched = { ...matched, firebaseUid: user.uid };
        await saveProviderToFirestore(matched).catch(() => false);
      }
      await establishBusinessSessionFromFirebase(emailKey, matched.id);
      const synced = await verifyWhopSubscriptionApi().catch(() => null);
      if (synced?.verified) {
        matched = {
          ...matched,
          ...(synced.provider || {}),
          subscriptionStatus: "active",
          paymentStatus: "paid",
          ...(synced.planName ? { planName: synced.planName } : {}),
          ...(typeof synced.monthlyPrice === "number" ? { monthlyPrice: synced.monthlyPrice } : {}),
          ...(synced.subscriptionCurrency ? { subscriptionCurrency: synced.subscriptionCurrency } : {}),
          ...(synced.nextBillingDate ? { nextBillingDate: synced.nextBillingDate } : {}),
          ...(synced.subscriptionEndDate ? { subscriptionEndDate: synced.subscriptionEndDate } : {}),
          ...(typeof synced.cancelAtPeriodEnd === "boolean" ? { cancelAtPeriodEnd: synced.cancelAtPeriodEnd } : {}),
          ...(synced.whopMembershipId ? { whopMembershipId: synced.whopMembershipId } : {}),
          ...(synced.whopPaymentId ? { whopPaymentId: synced.whopPaymentId } : {}),
          ...(synced.paidAt ? { paidAt: synced.paidAt } : {}),
        };
      }
      setIsRegisterOpen(false);
      onBusinessLoginSuccess(matched);
      return;
    }

    // Not yet registered as a business -> switch cleanly to Step 1 pre-filled with Google identity and require password
    resetRegistrationForm();
    setNewBizOwnerName(displayName);
    setNewBizEmail(emailKey);
    setIsGoogleBizLinked(true);
    setModalMode("register");
    setRegistrationError("Google account connected. Complete your business details and set a password below.");
  };

  const handleLinkGoogleForBusinessRegister = async () => {
    setRegistrationError("");
    setIsGoogleLoading(true);
    const { user, error } = await signInWithGoogleAccount();
    setIsGoogleLoading(false);
    if (!user) {
      if (error) setRegistrationError(error);
      return;
    }
    const emailKey = (user.email || "").trim().toLowerCase();
    const displayName = user.displayName || emailKey.split("@")[0] || "";
    if (displayName) setNewBizOwnerName(displayName);
    if (emailKey) setNewBizEmail(emailKey);
    setNewBizPassword("");
    setIsGoogleBizLinked(true);
  };
  
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSearchSubmit = (e?: FormEvent) => {
    if (e) e.preventDefault();
    onNavigateToBooking(searchQuery.trim());
  };

  const handleWaitlistSubmit = (e: FormEvent) => {
    e.preventDefault();
    setWaitlistError("");
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return;
    if (!validateClientEmail(cleanEmail)) {
      reportSecurityEvent("LandingPage::Waitlist", `Rejected waitlist subscription attempt with invalid format: "${cleanEmail.slice(0, 50)}"`);
      setWaitlistError("Please enter a valid email address.");
      return;
    }
    setEmail(cleanEmail);
    setIsWaitlistSuccess(true);
  };

  const resetRegistrationForm = () => {
    setNewBizName("");
    setNewBizOwnerName("");
    setNewBizEmail("");
    setNewBizPhone("");
    setNewBizPassword("");
    setNewBizCategory("plumbing");
    setNewBizSuburb("Scottsville Central");
    setNewBizAddress("");
    setNewBizPlaceId("");
    setNewBizCity("");
    setNewBizPostalCode("");
    setNewBizLat(null);
    setNewBizLng(null);
    setNewBizAccHolder("");
    setNewBizBankName("");
    setNewBizAccNumber("");
    setNewBizAccType("Cheque / Current");
    setNewBizBranchCode("");
    setNewBizPayInstructions("");
    setIsLocatingBizGps(false);
    setRegisterAddressSuggestions([]);
    setShowRegisterAddressSuggestions(false);
    bizSessionTokenRef.current = createPlacesSessionToken();
    setRegisterStep(1);
    setRegistrationError("");
    setIsRegisterSuccess(false);
    setIsRegisterSubmitting(false);
    setIsGoogleBizLinked(false);
  };

  const handleUseCurrentGpsForBusiness = () => {
    setRegistrationError("");
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      setRegistrationError("Location detection requires a secure HTTPS connection.");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setRegistrationError("GPS location is not supported on this device/browser.");
      return;
    }
    setIsLocatingBizGps(true);
    detectCurrentBrowserLocation()
      .then(async ({ lat, lng }) => {
        setNewBizLat(lat);
        setNewBizLng(lng);
        setShowRegisterAddressSuggestions(false);
        const rev = await reverseGeocodeCoords(lat, lng).catch(() => null);
        if (rev && rev.status === "OK") {
          setNewBizAddress(rev.formattedAddress);
          setNewBizPlaceId(rev.placeId || "");
          setNewBizCity(rev.city || "");
          setNewBizPostalCode(rev.postalCode || "");
          const detected = detectSuburbFromAddress(rev.formattedAddress, {
            suburb: rev.suburb,
            city: rev.city
          });
          if (detected) setNewBizSuburb(detected);
        } else {
          setNewBizAddress(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        }
      })
      .catch((err: unknown) => {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Unable to read your device GPS location. Please allow location access or enter your address below.";
        setRegistrationError(msg);
      })
      .finally(() => {
        setIsLocatingBizGps(false);
      });
  };

  const handleNextToStep2 = () => {
    setRegistrationError("");
    const name = newBizName.trim();
    const owner = newBizOwnerName.trim();
    const emailStr = newBizEmail.trim().toLowerCase();
    const phone = newBizPhone.trim();
    const password = newBizPassword;

    if (!name) {
      setRegistrationError("Business Name is required.");
      return;
    }
    if (name.length < 3) {
      setRegistrationError("Business Name must be at least 3 characters.");
      return;
    }
    if (!owner) {
      setRegistrationError("Owner / Contact Name is required.");
      return;
    }
    if (!emailStr) {
      setRegistrationError("Business Email is required.");
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailStr)) {
      setRegistrationError("Please enter a valid email address.");
      return;
    }

    // Check prebuilt emails
    const prebuiltEmails = [
      "plumbing@urbandash.io",
      "electrical@urbandash.io",
      "cleaning@urbandash.io"
    ];
    if (prebuiltEmails.includes(emailStr)) {
      setRegistrationError("This email address is reserved as a master demo account.");
      return;
    }

    // Check localStorage duplicate emails
    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      if (saved) {
        const list: BusinessProvider[] = JSON.parse(saved);
        const duplicate = list.find((b: BusinessProvider) => String(b.email || "").trim().toLowerCase() === emailStr);
        if (duplicate) {
          setRegistrationError("An account with this email is already registered.");
          return;
        }
      }
    } catch (e) {
      console.error(e);
    }

    if (!phone) {
      setRegistrationError("Contact Phone number is required.");
      return;
    }
    if (phone.length < 6) {
      setRegistrationError("Please enter a valid phone number (at least 6 digits).");
      return;
    }
    if (!password) {
      setRegistrationError("A secure account password is required.");
      return;
    }
    if (password.length < 6) {
      setRegistrationError("Password must be at least 6 characters.");
      return;
    }

    setRegisterStep(2);
  };

  const handleNextToStep3 = () => {
    setRegistrationError("");
    if (!newBizCategory) {
      setRegistrationError("Please select your primary service category.");
      return;
    }
    setRegisterStep(3);
  };

  const validateFullRegistrationSync = (): { valid: boolean; step?: number; message?: string } => {
    const name = newBizName.trim();
    const owner = newBizOwnerName.trim();
    const emailStr = newBizEmail.trim().toLowerCase();
    const phone = newBizPhone.trim();
    const password = newBizPassword;

    if (name.length > 80 || owner.length > 80 || emailStr.length > 128 || phone.length > 20 || password.length > 100) {
      return { valid: false, step: 1, message: "Inputs exceed allowed length limits." };
    }
    if (!name || !owner || !emailStr || !phone || !password) {
      return { valid: false, step: 1, message: "Please fill out all onboarding fields completely." };
    }
    if (password.length < 6) {
      return { valid: false, step: 1, message: "Password must be at least 6 characters." };
    }
    if (!validateClientEmail(emailStr)) {
      return { valid: false, step: 1, message: "Invalid Email format address provided." };
    }
    if (!validateClientPhone(phone)) {
      return {
        valid: false,
        step: 1,
        message: "Phone number format is improper (must contain between 7 to 20 digits, symbols allowed: + - ( ) spaces)."
      };
    }

    if (!newBizCategory) {
      return { valid: false, step: 2, message: "Please select your primary service category." };
    }

    if (!newBizAddress.trim()) {
      return { valid: false, step: 3, message: "Please enter or pinpoint your business service address." };
    }

    const holder = newBizAccHolder.trim();
    const bank = newBizBankName.trim();
    const accNum = newBizAccNumber.replace(/\s+/g, "").trim();
    const branch = newBizBranchCode.trim();
    if (!holder || holder.length < 2) {
      return { valid: false, step: 4, message: "Account holder name is required for Business Banking Details." };
    }
    if (!bank || bank.length < 2) {
      return { valid: false, step: 4, message: "Bank name is required for Business Banking Details." };
    }
    if (!/^[a-zA-Z0-9\-]{5,40}$/.test(accNum)) {
      return { valid: false, step: 4, message: "Please enter a valid bank account number (5–40 digits/characters)." };
    }
    if (!newBizAccType.trim()) {
      return { valid: false, step: 4, message: "Please select an account type." };
    }
    if (!/^[a-zA-Z0-9\-]{3,20}$/.test(branch)) {
      return { valid: false, step: 4, message: "Please enter a valid bank branch code (3–20 characters)." };
    }

    return { valid: true };
  };

  const handleNextToStep4 = async () => {
    setRegistrationError("");
    if (!newBizAddress.trim()) {
      setRegistrationError("Please enter or pinpoint your business service address.");
      return;
    }

    // Resolve precise coordinates for the typed address before advancing
    if (!isValidCoordinate(newBizLat, newBizLng) && newBizAddress.trim()) {
      const geo = await geocodeAddress(newBizAddress.trim());
      if (geo.best && isValidCoordinate(geo.best.lat, geo.best.lng)) {
        setNewBizLat(geo.best.lat);
        setNewBizLng(geo.best.lng);
        setNewBizAddress(geo.best.formattedAddress);
        setNewBizPlaceId(geo.best.placeId || "");
        setNewBizCity(geo.best.city || "");
        setNewBizPostalCode(geo.best.postalCode || "");
        const detected = detectSuburbFromAddress(geo.best.formattedAddress, {
          suburb: geo.best.suburb,
          city: geo.best.city
        });
        if (detected) setNewBizSuburb(detected);
      } else {
        setRegistrationError(
          geo.error || "Please select a verified South African address from suggestions or pinpoint GPS before continuing."
        );
        return;
      }
    }
    if (!newBizAccHolder.trim() && newBizName.trim()) {
      setNewBizAccHolder(newBizName.trim());
    }
    setRegisterStep(4);
  };

  const handleNextToStep5 = () => {
    setRegistrationError("");
    const check = validateFullRegistrationSync();
    if (!check.valid) {
      setRegistrationError(check.message || "Please complete your business banking details.");
      if (check.step) setRegisterStep(check.step);
      return;
    }
    setRegisterStep(5);
  };

  const completeBusinessRegistration = async (): Promise<boolean> => {
    setRegistrationError("");
    const check = validateFullRegistrationSync();
    if (!check.valid) {
      setRegistrationError(check.message || "Please fill out all onboarding fields completely.");
      if (check.step) setRegisterStep(check.step);
      return false;
    }

    setIsRegisterSubmitting(true);
    try {
      const name = newBizName.trim();
      const owner = newBizOwnerName.trim();
      const emailStr = newBizEmail.trim().toLowerCase();
      const phone = newBizPhone.trim();
      const password = newBizPassword;

      let finalLat = 0;
      let finalLng = 0;
      let resolvedAddress = newBizAddress.trim();
      let resolvedPlaceId = newBizPlaceId;
      let resolvedSuburb = newBizSuburb;
      let resolvedCity = newBizCity;
      let resolvedPostalCode = newBizPostalCode;

      if (isValidCoordinate(newBizLat, newBizLng) && newBizLat !== null && newBizLng !== null) {
        finalLat = newBizLat;
        finalLng = newBizLng;
      } else if (resolvedAddress !== "") {
        const geo = await geocodeAddress(resolvedAddress);
        if (geo.best && isValidCoordinate(geo.best.lat, geo.best.lng)) {
          finalLat = geo.best.lat;
          finalLng = geo.best.lng;
          resolvedAddress = geo.best.formattedAddress;
          resolvedPlaceId = geo.best.placeId || resolvedPlaceId;
          resolvedSuburb = geo.best.suburb || detectSuburbFromAddress(resolvedAddress, { suburb: geo.best.suburb, city: geo.best.city }) || resolvedSuburb;
          resolvedCity = geo.best.city || resolvedCity;
          resolvedPostalCode = geo.best.postalCode || resolvedPostalCode;
        } else {
          setRegistrationError(
            geo.error || "Could not verify coordinates for your business address. Please select a suggested address."
          );
          setRegisterStep(3);
          return false;
        }
      }

      if (!isValidCoordinate(finalLat, finalLng)) {
        setRegistrationError("Please select or pinpoint a valid business address.");
        setRegisterStep(3);
        return false;
      }

      const hashedPassword = await hashPasswordClient(password);
      const currentUid = auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser.uid : undefined;

      // Sanitize string content to securely block any client/provider database XSS vector injections
      // Prices are set by the owner upon job completion; ETA is calculated dynamically from client-to-provider distance
      const newProvider: BusinessProvider = {
        id: `p-custom-${Date.now()}`,
        name: sanitizeClientString(name),
        category: newBizCategory,
        rating: 5.0,
        reviewsCount: 1,
        priceHour: 0,
        responseTime: "Auto ETA",
        phone: sanitizeClientString(phone),
        lat: finalLat,
        lng: finalLng,
        featured: true,
        email: emailStr,
        password: hashedPassword,
        ownerName: sanitizeClientString(owner),
        isOffline: false,
        address: sanitizeClientString(resolvedAddress || resolvedSuburb),
        ...(resolvedPlaceId ? { placeId: resolvedPlaceId } : {}),
        ...(resolvedSuburb ? { suburb: sanitizeClientString(resolvedSuburb) } : {}),
        ...(resolvedCity ? { city: sanitizeClientString(resolvedCity) } : {}),
        ...(resolvedPostalCode ? { postalCode: sanitizeClientString(resolvedPostalCode) } : {}),
        approvalStatus: "pending",
        serviceRadiusKm: 25,
        hasBankingDetails: true,
        bookingRestrictionPolicy: "payment_required",
        ...(currentUid ? { firebaseUid: currentUid } : {})
      };

      try {
        const saved = localStorage.getItem("service_map_registered_businesses");
        const list = saved ? JSON.parse(saved) : [];
        const cleanEmail = emailStr;
        const filteredList = list.filter((b: any) => String(b.email || "").trim().toLowerCase() !== cleanEmail);
        filteredList.push(newProvider);
        localStorage.setItem("service_map_registered_businesses", JSON.stringify(filteredList));
        window.dispatchEvent(new Event("businesses-updated"));
      } catch (storageErr) {
        console.error("Local storage error:", storageErr);
      }

      // Persist business provider in Firestore & register on backend to obtain verified session token
      await saveProviderToFirestore(newProvider).catch(() => {});
      const regResp = await fetch("/api/auth/register-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "UrbanDash" },
        credentials: "include",
        body: JSON.stringify({
          providerId: newProvider.id,
          name: newProvider.name,
          category: newProvider.category,
          ownerName: newProvider.ownerName,
          email: emailStr,
          phone: newProvider.phone,
          priceHour: 0,
          responseTime: newProvider.responseTime,
          suburb: resolvedSuburb,
          address: newProvider.address,
          lat: finalLat,
          lng: finalLng,
          serviceRadiusKm: newProvider.serviceRadiusKm,
          password,
          ...(currentUid ? { firebaseUid: currentUid } : {})
        })
      }).catch(() => null);

      if (regResp && regResp.ok) {
        const regData = await regResp.json().catch(() => null);
        if (regData?.token) {
          setBusinessSessionToken(regData.token);
        }
      }

      // Save Business Banking Details strictly in private /provider_banking/{providerId}
      await saveProviderBankingApi(newProvider.id, {
        accountHolderName: sanitizeClientString(newBizAccHolder.trim()),
        bankName: sanitizeClientString(newBizBankName.trim()),
        accountNumber: newBizAccNumber.replace(/\s+/g, "").trim(),
        accountType: sanitizeClientString(newBizAccType.trim()),
        branchCode: sanitizeClientString(newBizBranchCode.trim()),
        paymentInstructions: sanitizeClientString(newBizPayInstructions.trim()),
        bookingRestrictionPolicy: "payment_required"
      }).catch(() => {});

      setRegisteredBizResult(newProvider);
      setIsRegisterSuccess(true);

      // Secure context: erase sensitive credential parameters from active component states
      setNewBizPassword("");
      return true;
    } finally {
      setIsRegisterSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (registerStep === 1) {
      handleNextToStep2();
      return;
    }
    if (registerStep === 2) {
      handleNextToStep3();
      return;
    }
    if (registerStep === 3) {
      await handleNextToStep4();
      return;
    }
    if (registerStep === 4) {
      handleNextToStep5();
      return;
    }

    const ok = await completeBusinessRegistration();
    if (ok) {
      checkoutRedirectLinkRef.current?.click();
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setPartnerResetStatus(null);

    const emailKey = loginEmail.trim().toLowerCase();
    const passwordKey = loginPassword;

    // Strict Input Checks
    if (!emailKey || !passwordKey) {
      setLoginError("Credentials cannot be left empty.");
      return;
    }

    if (!validateClientEmail(emailKey)) {
      setLoginError("The email format you supplied is invalid.");
      reportSecurityEvent("LandingPage::Login", `Blocked invalid format login query: "${emailKey.slice(0, 50)}"`);
      return;
    }

    // Check pre-configured defaults
    if (emailKey === "plumbing@urbandash.io" && passwordKey === "password") {
      let p1: BusinessProvider | undefined;
      try {
        const saved = localStorage.getItem("service_map_registered_businesses");
        if (saved) {
          const list: BusinessProvider[] = JSON.parse(saved);
          p1 = list.find(b => b.id === "p1");
        }
      } catch (e) {
        console.error(e);
      }

      if (!p1) {
        p1 = {
          id: "p1",
          name: "Express Plumbers",
          category: "plumbing",
          rating: 4.9,
          reviewsCount: 142,
          priceHour: 45,
          responseTime: "12 min ETA",
          phone: "+27 82 555 3192",
          lat: -29.6152,
          lng: 30.4024,
          featured: true,
          email: emailKey,
          ownerName: "Gary S.",
          isOffline: false,
          approvalStatus: "approved",
          serviceRadiusKm: 25
        };
        try {
          const saved = localStorage.getItem("service_map_registered_businesses");
          const list = saved ? JSON.parse(saved) : [];
          list.push(p1);
          localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
          window.dispatchEvent(new Event("businesses-updated"));
        } catch (e) {
          console.error(e);
        }
        saveProviderToFirestore(p1).catch(() => {});
      }
      const lResp1 = await fetch("/api/auth/login-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "UrbanDash" },
        credentials: "include",
        body: JSON.stringify({ email: emailKey, password: passwordKey, providerId: p1.id })
      }).catch(() => null);
      if (lResp1 && lResp1.ok) {
        const ld = await lResp1.json().catch(() => null);
        if (ld?.token) setBusinessSessionToken(ld.token);
      }
      setIsRegisterOpen(false);
      onBusinessLoginSuccess(p1);
      
      // Clean up passwords from react state memory
      setLoginPassword("");
      return;
    }

    if (emailKey === "electrical@urbandash.io" && passwordKey === "password") {
      let p3: BusinessProvider | undefined;
      try {
        const saved = localStorage.getItem("service_map_registered_businesses");
        if (saved) {
          const list: BusinessProvider[] = JSON.parse(saved);
          p3 = list.find(b => b.id === "p3");
        }
      } catch (e) {
        console.error(e);
      }

      if (!p3) {
        p3 = {
          id: "p3",
          name: "Express Electrical Repair",
          category: "electrical",
          rating: 4.9,
          reviewsCount: 110,
          priceHour: 50,
          responseTime: "15 min ETA",
          phone: "+27 71 999 4322",
          lat: -29.6110,
          lng: 30.4210,
          featured: true,
          email: emailKey,
          ownerName: "Robert T.",
          isOffline: false,
          approvalStatus: "approved",
          serviceRadiusKm: 25
        };
        try {
          const saved = localStorage.getItem("service_map_registered_businesses");
          const list = saved ? JSON.parse(saved) : [];
          list.push(p3);
          localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
          window.dispatchEvent(new Event("businesses-updated"));
        } catch (e) {
          console.error(e);
        }
        saveProviderToFirestore(p3).catch(() => {});
      }
      const lResp3 = await fetch("/api/auth/login-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "UrbanDash" },
        credentials: "include",
        body: JSON.stringify({ email: emailKey, password: passwordKey, providerId: p3.id })
      }).catch(() => null);
      if (lResp3 && lResp3.ok) {
        const ld = await lResp3.json().catch(() => null);
        if (ld?.token) setBusinessSessionToken(ld.token);
      }
      setIsRegisterOpen(false);
      onBusinessLoginSuccess(p3);
      
      // Clean up passwords from react state memory
      setLoginPassword("");
      return;
    }

    if (emailKey === "cleaning@urbandash.io" && passwordKey === "password") {
      let p5: BusinessProvider | undefined;
      try {
        const saved = localStorage.getItem("service_map_registered_businesses");
        if (saved) {
          const list: BusinessProvider[] = JSON.parse(saved);
          p5 = list.find(b => b.id === "p5");
        }
      } catch (e) {
        console.error(e);
      }

      if (!p5) {
        p5 = {
          id: "p5",
          name: "Shine Bright Cleaners",
          category: "cleaning",
          rating: 4.9,
          reviewsCount: 204,
          priceHour: 30,
          responseTime: "30 min ETA",
          phone: "+27 81 222 0988",
          lat: -29.6050,
          lng: 30.4020,
          featured: true,
          email: emailKey,
          ownerName: "Sarah M.",
          isOffline: false,
          approvalStatus: "approved",
          serviceRadiusKm: 25
        };
        try {
          const saved = localStorage.getItem("service_map_registered_businesses");
          const list = saved ? JSON.parse(saved) : [];
          list.push(p5);
          localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
          window.dispatchEvent(new Event("businesses-updated"));
        } catch (e) {
          console.error(e);
        }
        saveProviderToFirestore(p5).catch(() => {});
      }
      const lResp5 = await fetch("/api/auth/login-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "UrbanDash" },
        credentials: "include",
        body: JSON.stringify({ email: emailKey, password: passwordKey, providerId: p5.id })
      }).catch(() => null);
      if (lResp5 && lResp5.ok) {
        const ld = await lResp5.json().catch(() => null);
        if (ld?.token) setBusinessSessionToken(ld.token);
      }
      setIsRegisterOpen(false);
      onBusinessLoginSuccess(p5);
      
      // Clean up passwords from react state memory
      setLoginPassword("");
      return;
    }

    // Check server-verified credentials + localStorage/Firestore directory for custom accounts
    let serverAuthToken: string | null = null;
    let serverProviderId: string | null = null;
    try {
      const serverResp = await fetch("/api/auth/login-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "UrbanDash" },
        credentials: "include",
        body: JSON.stringify({ email: emailKey, password: passwordKey })
      }).catch(() => null);
      if (serverResp && serverResp.ok) {
        const sd = await serverResp.json().catch(() => null);
        if (sd?.token) {
          serverAuthToken = sd.token;
          serverProviderId = sd.providerId || null;
          setBusinessSessionToken(sd.token);
        }
      }
    } catch {
      // Fall back cleanly to local check
    }

    try {
      const saved = localStorage.getItem("service_map_registered_businesses");
      const list: BusinessProvider[] = saved ? JSON.parse(saved) : [];
      let found = list.find(b => String(b.email || "").trim().toLowerCase() === emailKey);
      if (!found && serverAuthToken) {
        found = (await findProviderByEmailInFirestore(emailKey)) || undefined;
      }
      if (found && (serverAuthToken || (await verifyPasswordClient(passwordKey, found.password)))) {
        if (!found.firebaseUid && auth.currentUser && String(auth.currentUser.email || "").trim().toLowerCase() === emailKey) {
          found = { ...found, firebaseUid: auth.currentUser.uid };
          await saveProviderToFirestore(found).catch(() => false);
        }
        if (!serverAuthToken && auth.currentUser) {
          await establishBusinessSessionFromFirebase(emailKey, serverProviderId || found.id);
        }
        const synced = await verifyWhopSubscriptionApi().catch(() => null);
        if (synced?.verified) {
          found = {
            ...found,
            ...(synced.provider || {}),
            subscriptionStatus: "active",
            paymentStatus: "paid",
            ...(synced.planName ? { planName: synced.planName } : {}),
            ...(typeof synced.monthlyPrice === "number" ? { monthlyPrice: synced.monthlyPrice } : {}),
            ...(synced.subscriptionCurrency ? { subscriptionCurrency: synced.subscriptionCurrency } : {}),
            ...(synced.nextBillingDate ? { nextBillingDate: synced.nextBillingDate } : {}),
            ...(synced.subscriptionEndDate ? { subscriptionEndDate: synced.subscriptionEndDate } : {}),
            ...(typeof synced.cancelAtPeriodEnd === "boolean" ? { cancelAtPeriodEnd: synced.cancelAtPeriodEnd } : {}),
            ...(synced.whopMembershipId ? { whopMembershipId: synced.whopMembershipId } : {}),
            ...(synced.whopPaymentId ? { whopPaymentId: synced.whopPaymentId } : {}),
            ...(synced.paidAt ? { paidAt: synced.paidAt } : {}),
          };
        }
        setIsRegisterOpen(false);
        onBusinessLoginSuccess(found);
        setLoginPassword("");
        return;
      }
    } catch (e) {
      console.error(e);
    }

    setLoginError("Invalid combination of email or secure password.");
    setLoginPassword("");
  };


  const focusSearch = () => {
    if (isSubmitted) {
      setIsSubmitted(false);
      setIsWaitlistSuccess(false);
    }
    setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
  };

  return (
    <div className="min-h-screen bg-white text-[#1A1830] font-sans overflow-x-hidden">
      {/* Floating Top Navbar */}
      <div className="fixed top-4 sm:top-6 left-0 right-0 z-50 px-4 sm:px-6">
        <nav className="mx-auto flex max-w-6xl items-center justify-between gap-8 rounded-full px-4 sm:px-8 py-2.5 sm:py-4 liquid-glass-premium relative">
          <div className="flex items-center space-x-3 cursor-pointer shrink-0" onClick={() => window.location.reload()}>
            <img
              src="https://lh3.googleusercontent.com/d/1n1ZeKIMw-hAv5Fp_PhqPFt4begFn3kTH"
              alt="Urban Dash Logo"
              referrerPolicy="no-referrer"
              className="w-6 h-6 sm:w-8 sm:h-8 object-contain rounded-lg"
            />
            <span className="text-base sm:text-2xl font-bold tracking-tight text-[#1A1830] font-heading whitespace-nowrap shrink-0">
              Urban Dash
            </span>
          </div>

          {/* Centralized Navigation Links */}
          <div className="hidden lg:flex absolute left-1/2 -translate-x-1/2 items-center gap-8">
            <a
              href="#features"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("features")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="text-sm font-medium text-[#1A1830]/60 hover:text-[#1A1830] transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="text-sm font-medium text-[#1A1830]/60 hover:text-[#1A1830] transition-colors whitespace-nowrap shrink-0"
            >
              How it Works
            </a>
            <a
              href="#register"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("register")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="text-sm font-medium text-[#1A1830]/60 hover:text-[#1A1830] transition-colors whitespace-nowrap shrink-0"
            >
              For Businesses
            </a>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:block">
              <GlassButton
                onClick={() => onNavigateToBooking()}
                size="sm"
                className="rounded-full px-6 text-[10px] font-black uppercase tracking-widest text-[#1A1830] border-none cursor-pointer whitespace-nowrap shrink-0"
              >
                Book a Service
              </GlassButton>
            </div>
            {/* Responsive Hamburger Toggle */}
            <button
              type="button"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="lg:hidden w-10 h-10 rounded-full flex items-center justify-center bg-[#1A1830]/5 hover:bg-[#1A1830]/10 active:bg-[#1A1830]/15 text-[#1A1830] transition-all cursor-pointer border-none outline-none"
              aria-label="Toggle Menu"
            >
              {isMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </nav>
      </div>

      {/* Mobile Menu Drop-down overlay */}
      <AnimatePresence>
        {isMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -25, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -25, scale: 0.95 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="fixed top-24 left-6 right-6 z-50 p-6 rounded-[2rem] bg-white/95 backdrop-blur-md border border-[#1A1830]/10 shadow-2xl flex flex-col gap-4 lg:hidden pointer-events-auto text-left"
          >
            <a
              href="#features"
              onClick={(e) => {
                e.preventDefault();
                setIsMenuOpen(false);
                document.getElementById("features")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="text-sm font-medium py-2.5 text-[#1A1830]/70 hover:text-[#1A1830] border-b border-[#1A1830]/8 transition-all"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                setIsMenuOpen(false);
                document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="text-sm font-medium py-2.5 text-[#1A1830]/70 hover:text-[#1A1830] border-b border-[#1A1830]/8 transition-all"
            >
              How it Works
            </a>
            <a
              href="#register"
              onClick={(e) => {
                e.preventDefault();
                setIsMenuOpen(false);
                document.getElementById("register")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="text-sm font-medium py-2.5 text-[#1A1830]/70 hover:text-[#1A1830] border-b border-[#1A1830]/8 transition-all"
            >
              For Businesses
            </a>
            <a
              href="#register"
              onClick={(e) => {
                e.preventDefault();
                setIsMenuOpen(false);
                resetRegistrationForm();
                setModalMode("register");
                setIsRegisterOpen(true);
              }}
              className="text-sm font-medium py-2.5 text-[#1A1830]/70 hover:text-[#1A1830] border-b border-[#1A1830]/8 transition-all"
            >
              Register
            </a>
            <a
              href="#contact"
              onClick={(e) => {
                e.preventDefault();
                setIsMenuOpen(false);
                setContactError("");
                setContactSuccess(false);
                setIsContactOpen(true);
              }}
              className="text-sm font-medium py-2.5 text-[#1A1830]/70 hover:text-[#1A1830] border-b border-[#1A1830]/8 transition-all"
            >
              Contact
            </a>
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                setIsMenuOpen(false);
                setGoogleAuthError("");
                setIsGoogleAuthOpen(true);
              }}
              className="text-sm font-medium py-2.5 text-[#1A1830]/85 hover:text-[#1A1830] border-b border-[#1A1830]/8 transition-all flex items-center gap-2"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              <span>{googleUser ? `Account (${googleUser.displayName?.split(" ")[0] || googleUser.email})` : "Sign In with Google"}</span>
            </a>
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                setIsMenuOpen(false);
                setLoginEmail("");
                setLoginPassword("");
                setLoginError("");
                setModalMode("login");
                setIsRegisterOpen(true);
              }}
              className="text-sm font-medium py-2.5 text-[#1A1830]/70 hover:text-[#1A1830] border-b border-[#1A1830]/8 transition-all flex items-center gap-1.5"
            >
              <Lock size={12} className="opacity-50" /> Business login
            </a>
            <GlassButton
              onClick={() => {
                setIsMenuOpen(false);
                onNavigateToBooking();
              }}
              size="sm"
              className="rounded-full w-full h-12 text-[10px] font-black uppercase tracking-widest text-[#1A1830] border-none cursor-pointer mt-2"
            >
              Book a Service
            </GlassButton>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Primary Hero Gradient Container */}
      <div className="px-4 sm:px-6 md:px-10 pt-20 sm:pt-28 pb-12">
        <main className="mx-auto max-w-7xl px-6 sm:px-12 md:px-16 pt-16 sm:pt-24 pb-16 sm:pb-24 landing-main-bg text-white rounded-[2.5rem] shadow-[0_30px_80px_-20px_rgba(100,80,255,0.35)] relative overflow-hidden">
          {/* Ambient Glow Orbs */}
          <div className="pointer-events-none absolute -top-24 -left-24 w-[500px] h-[500px] bg-white/10 rounded-full blur-[140px]" />
          <div className="pointer-events-none absolute -bottom-24 -right-24 w-96 h-96 bg-white/10 rounded-full blur-[120px]" />

          <div className="flex flex-col lg:flex-row items-center gap-14 lg:gap-20 relative z-10">
            {/* Left Column: Branding & Glass Action Card */}
            <div className="w-full lg:w-1/2 flex flex-col justify-center space-y-8 sm:space-y-10">
              <div className="space-y-5">
                <motion.h1
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6 }}
                  className="text-4xl sm:text-6xl md:text-7xl font-extrabold font-heading leading-[1.04] tracking-tighter text-white text-center lg:text-left text-balance"
                >
                  Home services,
                  <br />
                  delivered
                  <br />
                  instantly.
                </motion.h1>
                <motion.p
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: 0.1 }}
                  className="text-base sm:text-lg text-white/85 max-w-md font-medium leading-relaxed text-center lg:text-left mx-auto lg:mx-0"
                >
                  The simplest way to book trusted plumbers, electricians, cleaners, and more without endless phone calls or waiting days for a reply.
                </motion.p>
              </div>

              <div className="space-y-7">
                {/* Verified Businesses Row */}
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.6, delay: 0.2 }}
                  className="flex items-center justify-center lg:justify-start space-x-5"
                >
                  <div className="flex -space-x-3">
                    <div className="w-11 h-11 rounded-full border border-white/40 bg-white/20 backdrop-blur-md text-white flex items-center justify-center text-xs font-bold shadow-sm relative transition-all duration-300 hover:scale-110 hover:-translate-y-1 hover:z-10 cursor-pointer">
                      JD
                    </div>
                    <div className="w-11 h-11 rounded-full border border-white/50 bg-white/30 backdrop-blur-md text-white flex items-center justify-center text-xs font-bold shadow-sm relative transition-all duration-300 hover:scale-110 hover:-translate-y-1 hover:z-10 cursor-pointer">
                      SK
                    </div>
                    <div className="w-11 h-11 rounded-full border border-[#8C78FF]/40 bg-[#1C1A36] text-white flex items-center justify-center text-xs font-bold shadow-sm relative transition-all duration-300 hover:scale-110 hover:-translate-y-1 hover:z-10 cursor-pointer">
                      500+
                    </div>
                  </div>
                  <p className="text-[10px] font-bold text-white/80 uppercase tracking-[0.2em]">
                    Verified Businesses Nearby
                  </p>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.8, delay: 0.3 }}
                  className="w-full"
                >
                  {!isSubmitted ? (
                    <motion.form
                      key="search-form"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      onSubmit={handleSearchSubmit}
                      className="relative w-full max-w-lg mx-auto lg:mx-0"
                    >
                      <div className="flex h-12 md:h-16 w-full items-center gap-2 md:gap-3 rounded-full px-4 md:px-6 py-2 focus-within:border-black/20 focus-within:bg-white transition-all duration-300 liquid-glass-premium liquid-glass-hover shadow-lg">
                        <button
                          type="submit"
                          id="landing-search-icon-btn"
                          className="border-none bg-transparent cursor-pointer p-0 m-0 outline-none flex items-center shrink-0"
                          title="Search"
                          onClick={handleSearchSubmit}
                        >
                          <Search className="h-4 w-4 md:h-5 md:w-5 text-black/40 hover:text-black transition-colors" />
                        </button>
                        <input
                          ref={inputRef}
                          type="text"
                          placeholder="Describe your problem (e.g. leaking sink, electrician, lawn care)"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="h-full flex-1 bg-transparent text-xs md:text-sm font-normal text-black placeholder:text-black/35 placeholder:font-normal focus:outline-none font-sans"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className="p-1 rounded-full text-black/30 hover:text-black hover:bg-black/5 transition-colors border-none bg-transparent cursor-pointer shrink-0"
                            title="Clear search"
                          >
                            <X size={14} />
                          </button>
                        )}
                        <button
                          type="submit"
                          id="landing-search-find-btn"
                          className="text-black/40 font-bold text-[10px] md:text-xs tracking-widest hover:text-black transition-colors uppercase shrink-0 border-none bg-none outline-none pr-1 md:pr-3 cursor-pointer"
                        >
                          FIND
                        </button>
                      </div>
                    </motion.form>
                  ) : !isWaitlistSuccess ? (
                    <form onSubmit={handleWaitlistSubmit} className="space-y-3 max-w-lg mx-auto lg:mx-0">
                      <p className="text-xs font-bold uppercase tracking-wider text-white/85">
                        Matching pros available for <span className="text-white font-black">"{searchQuery}"</span>
                      </p>
                      <div className="flex h-12 sm:h-14 w-full items-center gap-2 rounded-full bg-white/10 border border-white/25 px-5 focus-within:bg-white/18 focus-within:border-white/50">
                        <input
                          required
                          type="email"
                          placeholder="Enter your email address"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (waitlistError) setWaitlistError("");
                          }}
                          className="h-full flex-1 bg-transparent text-xs sm:text-sm font-medium text-white placeholder:text-white/60 focus:outline-none font-sans"
                          autoFocus
                        />
                      </div>
                      {waitlistError && (
                        <p className="text-xs font-semibold text-red-200 px-2">{waitlistError}</p>
                      )}
                      <button
                        type="submit"
                        className="w-full h-12 rounded-full bg-white text-[#1A1830] hover:bg-white/95 text-[11px] font-black uppercase tracking-widest transition-all cursor-pointer border-none"
                      >
                        Continue
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSubmitted(false);
                          setSearchQuery("");
                        }}
                        className="text-[11px] font-bold text-white/75 hover:text-white transition-colors cursor-pointer bg-transparent border-none p-0 inline-flex items-center gap-1.5"
                      >
                        <ArrowLeft size={12} /> Back to search
                      </button>
                    </form>
                  ) : (
                    <div className="bg-white/15 border border-white/25 rounded-2xl p-5 space-y-2 text-left max-w-lg mx-auto lg:mx-0">
                      <h3 className="text-white font-extrabold text-sm flex items-center gap-2">
                        <CheckCircle2 size={16} className="text-white shrink-0" />
                        Request Saved
                      </h3>
                      <p className="text-white/85 text-xs leading-relaxed">
                        Updates for <span className="font-bold text-white">"{searchQuery}"</span> will be sent to <span className="font-bold text-white">{email}</span>.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSubmitted(false);
                          setIsWaitlistSuccess(false);
                          setSearchQuery("");
                          setEmail("");
                        }}
                        className="text-[11px] font-bold uppercase tracking-wider text-white/80 hover:text-white cursor-pointer border-none bg-transparent p-0"
                      >
                        Search another service
                      </button>
                    </div>
                  )}
                </motion.div>
              </div>
            </div>

            {/* Right Column: Realistic iPhone App Mockup */}
            <div className="w-full lg:w-1/2 flex justify-center">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 30 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 1, ease: "easeOut" }}
                className="w-full max-w-[304px] sm:max-w-[316px] aspect-[9/18.6] rounded-[54px] p-[3px] bg-gradient-to-b from-[#48484A] via-[#262629] to-[#151517] shadow-[0_40px_90px_-15px_rgba(0,0,0,0.75),_0_0_60px_rgba(140,120,255,0.22)] relative ring-1 ring-white/20"
              >
                {/* Brushed Titanium Hardware Side Buttons */}
                <div className="absolute -left-[4px] top-[104px] w-[3px] h-7 bg-gradient-to-r from-[#111111] via-[#3A3A3C] to-[#1C1C1E] rounded-l-sm shadow-sm" />
                <div className="absolute -left-[4px] top-[148px] w-[3px] h-12 bg-gradient-to-r from-[#111111] via-[#3A3A3C] to-[#1C1C1E] rounded-l-sm shadow-sm" />
                <div className="absolute -left-[4px] top-[206px] w-[3px] h-12 bg-gradient-to-r from-[#111111] via-[#3A3A3C] to-[#1C1C1E] rounded-l-sm shadow-sm" />
                <div className="absolute -right-[4px] top-[168px] w-[3px] h-20 bg-gradient-to-l from-[#111111] via-[#3A3A3C] to-[#1C1C1E] rounded-r-sm shadow-sm" />

                {/* Subtle Titanium Antenna Bands */}
                <div className="absolute left-0 top-16 w-[3px] h-[2px] bg-[#636366]/60" />
                <div className="absolute right-0 top-16 w-[3px] h-[2px] bg-[#636366]/60" />
                <div className="absolute left-0 bottom-16 w-[3px] h-[2px] bg-[#636366]/60" />
                <div className="absolute right-0 bottom-16 w-[3px] h-[2px] bg-[#636366]/60" />

                {/* Inner Black OLED Bezel Chassis */}
                <div className="w-full h-full bg-[#09090B] rounded-[51px] p-[8px] shadow-[inset_0_0_8px_rgba(255,255,255,0.08)] flex flex-col">
                  {/* Tempered Glass Screen Viewport */}
                  <div className="w-full h-full bg-[#FCFCFB] rounded-[43px] overflow-hidden relative ring-1 ring-black/20 flex flex-col font-sans text-xs select-none">
                    {/* Crisp Top Speaker Earpiece Slit on Bezel Edge */}
                    <div className="absolute top-[2px] left-1/2 -translate-x-1/2 w-12 h-[2px] bg-[#222225] rounded-full z-30 pointer-events-none" />

                    {/* Real Urban Dash App Preview */}
                    <div className="absolute inset-0 bg-[#EEF1ED] overflow-hidden pointer-events-none z-0">
                      <img
                        src="https://lh3.googleusercontent.com/d/1d3sl248Zv2BoQkP1KM3eBJbMpnL2LToA"
                        alt="Local Map Preview"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    </div>

                    {/* Subtle iOS Home Indicator */}
                    <div className="mt-auto pb-2 flex justify-center z-20 pointer-events-none">
                      <div className="w-24 h-1 rounded-full bg-black/25 backdrop-blur-sm" />
                    </div>

                    {/* Realistic Diagonal Glass Glare Reflection */}
                    <div
                      className="absolute inset-0 pointer-events-none z-30"
                      style={{
                        background:
                          "linear-gradient(120deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.04) 28%, transparent 56%)",
                      }}
                    />
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </main>
      </div>

      {/* How It Works Section */}
      <section id="how-it-works" className="bg-white py-16 md:py-24 px-4 sm:px-6 md:px-10">
        <div className="mx-auto max-w-7xl">
          <div className="flex items-center justify-between mb-12 md:mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1A1830] font-heading">
              How it works
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {[
              {
                title: "Describe your problem",
                desc: "Type your issue in plain terms, such as 'clogged sink' or 'leaking roof', to find nearby help.",
              },
              {
                title: "Get matched",
                desc: "Our system finds the best rated professional near you in seconds.",
              },
              {
                title: "Track & Pay",
                desc: "Track your professional on the map and pay securely after the job is done.",
              },
            ].map((step, i) => (
              <motion.div
                key={step.title}
                initial={{ opacity: 0, y: 24, scale: 0.98 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className="group relative rounded-[2.5rem] p-8 sm:p-10 hover:-translate-y-2 transition-all duration-300 ease-out flex flex-col gap-6 bg-[#0E0D1F] border border-[#8C78FF]/15 text-[#EDE8FF] shadow-xl overflow-hidden"
              >
                <div className="pointer-events-none absolute inset-0 bg-white/[0.02] opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                <div className="w-12 h-12 bg-[#1C1A36] text-[#8C78FF] border border-[#8C78FF]/30 rounded-2xl flex items-center justify-center font-bold text-lg shadow-[0_10px_20px_rgba(0,0,0,0.15)] transition-transform duration-300 group-hover:scale-110 relative z-10">
                  {i + 1}
                </div>
                <div className="relative z-10">
                  <h3 className="text-2xl font-bold text-white font-heading tracking-tight mb-3">
                    {step.title}
                  </h3>
                  <p className="text-[#EDE8FF]/70 font-medium leading-relaxed text-sm sm:text-base">
                    {step.desc}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* A New Kind of Marketplace Showcase Section */}
      <section id="features" className="bg-white px-4 sm:px-6 md:px-10 pb-20 md:pb-24 pt-4">
        <div className="mx-auto max-w-7xl landing-main-bg rounded-[2.5rem] text-white p-8 md:p-16 lg:p-20 shadow-[0_30px_80px_-20px_rgba(100,80,255,0.3)] relative overflow-hidden">
          <div className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 bg-white/10 rounded-full blur-[120px]" />
          <div className="pointer-events-none absolute -bottom-24 -right-24 w-96 h-96 bg-white/10 rounded-full blur-[120px]" />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center relative z-10">
            {/* Left Zone: Editorial Quote & Lead */}
            <div className="lg:col-span-4 flex flex-col justify-between space-y-6 text-left">
              <div>
                <div className="font-serif text-5xl text-white/30 leading-none select-none mb-2">“</div>
                <h2 className="text-3xl sm:text-4xl font-black uppercase font-heading tracking-tight leading-tight text-white">
                  A NEW KIND
                  <br />
                  OF
                  <br />
                  MARKETPLACE.
                </h2>
                <div className="font-serif text-5xl text-white/30 leading-none select-none text-right mt-2">”</div>
              </div>
              <p className="text-sm text-white/80 font-medium leading-relaxed max-w-xs">
                Everything that matters in one place.{" "}
                <span className="font-bold text-white">
                  Built for people who value their time, home, and peace of mind.
                </span>
              </p>
            </div>

            {/* Center Zone: Interactive Fanned Phone Carousel */}
            <div className="lg:col-span-4 flex items-center justify-center py-2 relative">
              <PhoneMockupBasic />
            </div>

            {/* Right Zone: 4 Feature Rows */}
            <div className="lg:col-span-4 space-y-6 text-left">
              {[
                {
                  icon: Zap,
                  title: "One app. Everywhere.",
                  desc: "Replace scattered phone numbers, paper invoices, and awkward follow-ups. A single unified profile manages all your home care instantly.",
                },
                {
                  icon: Shield,
                  title: "Vetted & verified pros.",
                  desc: "Every provider is background checked, trade certified, and real-time rated, ensuring safe and premium home service.",
                },
                {
                  icon: Search,
                  title: "Instant local matches.",
                  desc: "Enter your need and find active plumbers, cleaners, and electricians in your neighborhood who are available right now.",
                },
                {
                  icon: MessageSquare,
                  title: "Direct live chat.",
                  desc: "Every appointment starts with live chat, in-app estimates, and real-time location sharing. No missed calls or phone tag.",
                },
              ].map((item, idx) => {
                const IconComp = item.icon;
                return (
                  <motion.div
                    key={item.title}
                    initial={{ opacity: 0, y: 20, scale: 0.98 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{ duration: 0.4, delay: idx * 0.08 }}
                    className="flex items-start gap-4"
                  >
                    <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0 text-white shadow-sm">
                      <IconComp size={16} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white leading-snug">{item.title}</h3>
                      <p className="text-xs text-white/80 leading-relaxed mt-1">{item.desc}</p>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Pro Partner Program Section */}
      <section id="register" className="bg-white py-20 md:py-28 px-6 md:px-12 text-center">
        <div className="mx-auto max-w-4xl">
          <div className="inline-flex items-center px-4 py-1.5 rounded-full border border-[#1A1830]/12 bg-white text-[10px] font-black uppercase tracking-[0.2em] text-[#1A1830]/75 shadow-sm mb-8">
            Pro Partner Program
          </div>

          <h2 className="text-3xl sm:text-5xl md:text-6xl font-black uppercase tracking-tighter text-[#1A1830] font-heading leading-[1.03] max-w-3xl mx-auto text-balance">
            Built for service
            <br />
            businesses, too.
          </h2>

          <p className="text-base sm:text-lg font-bold text-[#1A1830] mt-6">
            Grow your business without chasing customers.
          </p>

          <p className="text-sm sm:text-base text-[#7C7A9E] max-w-xl mx-auto mt-3 leading-relaxed font-medium">
            Receive nearby job requests, manage your bookings, set your own pricing, chat with customers, and get paid from one powerful dashboard.
          </p>

          <div className="mt-10 flex flex-col items-center gap-4">
            <button
              type="button"
              onClick={() => {
                resetRegistrationForm();
                setModalMode("register");
                setIsRegisterOpen(true);
              }}
              className="rounded-full bg-black text-white hover:bg-black/90 active:scale-[0.98] px-12 py-4 text-xs font-black uppercase tracking-widest shadow-xl transition-all hover:scale-[1.03] cursor-pointer border-none"
            >
              Register Your Business
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginEmail("");
                setLoginPassword("");
                setLoginError("");
                setModalMode("login");
                setIsRegisterOpen(true);
              }}
              className="text-xs font-bold text-[#7C7A9E] hover:text-[#1A1830] transition-colors cursor-pointer border-none bg-transparent p-0 inline-flex items-center gap-1.5"
            >
              Already a partner? Sign in to Partner Portal <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </section>

      {/* Dark Editorial Footer Shell */}
      <footer id="contact" className="bg-white px-4 sm:px-6 md:px-10 pb-16 pt-4">
        <div className="mx-auto max-w-7xl bg-[#0E0D1F] text-[#EDE8FF] rounded-[2.5rem] border border-[#8C78FF]/15 shadow-2xl p-10 md:p-14 relative overflow-hidden">
          <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-96 bg-white/5 rounded-full blur-[120px]" />

          {/* Top Centered Brand Tag */}
          <div className="flex flex-col items-center text-center relative z-10">
            <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#EDE8FF]/60 mb-3">
              IT'S NOT WHO YOU CALL, IT'S
            </span>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 border border-white/20 text-xs font-bold text-white shadow-sm">
              <img
                src="https://lh3.googleusercontent.com/d/1n1ZeKIMw-hAv5Fp_PhqPFt4begFn3kTH"
                alt="Urban Dash"
                referrerPolicy="no-referrer"
                className="w-4 h-4 rounded object-contain"
              />
              <span>Urban Dash™</span>
            </div>
          </div>

          {/* Oversized 3-Word Display Typography */}
          <div className="my-12 md:my-16 flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8 md:gap-12 text-center relative z-10">
            <span className="text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-black uppercase font-heading tracking-tighter leading-none text-white">
              BOOK.
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-[#8C78FF]/40 shrink-0 hidden sm:inline-block" />
            <span className="text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-black uppercase font-heading tracking-tighter leading-none text-white">
              TRACK.
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-[#8C78FF]/40 shrink-0 hidden sm:inline-block" />
            <span className="text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-black uppercase font-heading tracking-tighter leading-none text-white">
              PAY.
            </span>
          </div>

          {/* Bottom Legal & Social Divider */}
          <div className="pt-8 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-6 relative z-10">
            <div className="flex flex-col items-center sm:items-start gap-2.5">
              <div className="text-[10px] font-bold text-white/50 tracking-[0.2em] uppercase">
                © Urban Dash 2026
              </div>
              <div className="flex flex-wrap items-center gap-6">
                <button
                  type="button"
                  onClick={() => setIsPrivacyOpen(true)}
                  className="text-[10px] font-bold text-white/75 tracking-[0.2em] uppercase hover:text-white transition-colors cursor-pointer border-none bg-transparent p-0 m-0 outline-none"
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => setIsTermsOpen(true)}
                  className="text-[10px] font-bold text-white/75 tracking-[0.2em] uppercase hover:text-white transition-colors cursor-pointer border-none bg-transparent p-0 m-0 outline-none"
                >
                  Terms of Service
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContactError("");
                    setContactSuccess(false);
                    setIsContactOpen(true);
                  }}
                  className="text-[10px] font-bold text-white/75 tracking-[0.2em] uppercase hover:text-white transition-colors cursor-pointer border-none bg-transparent p-0 m-0 outline-none"
                >
                  Contact
                </button>
                {isAdminUser && (
                  <button
                    type="button"
                    onClick={() => {
                      loadAdminProviders();
                      setIsAdminReviewOpen(true);
                    }}
                    className="text-[10px] font-bold text-emerald-300 tracking-[0.2em] uppercase hover:text-white transition-colors cursor-pointer border-none bg-transparent p-0 m-0 outline-none"
                  >
                    Admin Review
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <a
                href="https://twitter.com"
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/20 transition-all"
                aria-label="X / Twitter"
              >
                <Twitter size={15} />
              </a>
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/20 transition-all"
                aria-label="Instagram"
              >
                <Instagram size={15} />
              </a>
              <a
                href="https://linkedin.com"
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/20 transition-all"
                aria-label="LinkedIn"
              >
                <Linkedin size={15} />
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* Business Registration Modal */}
      <AnimatePresence>
        {isRegisterOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsRegisterOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-lg"
            />
            
            {/* Content card */}
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0, y: 30 }}
              transition={{ type: "spring", duration: 0.5, bounce: 0.12 }}
              className="relative w-full max-w-lg bg-white rounded-[2.5rem] p-8 border border-white/80 shadow-[0_45px_120px_-20px_rgba(0,0,0,0.18),0_0_0_1px_rgba(255,255,255,0.4)] z-10 overflow-hidden text-left max-h-[92vh] overflow-y-auto scrollbar-thin select-none"
            >
              {/* Close Button */}
              <button
                onClick={() => setIsRegisterOpen(false)}
                className="absolute top-6 right-6 p-2 rounded-full hover:bg-black/5 transition-all duration-200 text-black/40 hover:text-black hover:scale-105 cursor-pointer border-none bg-transparent"
                title="Close"
              >
                <X size={18} />
              </button>

              {/* Segmented control tabs (capsule container format) */}
              {!isRegisterSuccess ? (
                <>
                  <div className="flex bg-black/[0.04] p-1 rounded-2xl mb-8 mt-5 border border-black/5 shrink-0 select-none">
                    <button
                      type="button"
                      onClick={() => {
                        setModalMode("register");
                        setLoginError("");
                        setRegisterStep(1);
                        setRegistrationError("");
                      }}
                      className={`flex-1 py-3 px-6 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all duration-300 cursor-pointer border-none outline-none ${
                        modalMode === "register"
                          ? "bg-white text-black shadow-[0_4px_12px_rgba(0,0,0,0.06)]"
                          : "text-black/45 hover:text-black/75 bg-transparent"
                      }`}
                    >
                      Register Business
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModalMode("login");
                        setLoginError("");
                        setLoginEmail("");
                        setLoginPassword("");
                        setRegistrationError("");
                      }}
                      className={`flex-1 py-3 px-6 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all duration-300 cursor-pointer border-none outline-none ${
                        modalMode === "login"
                          ? "bg-white text-black shadow-[0_4px_12px_rgba(0,0,0,0.06)]"
                          : "text-black/45 hover:text-black/75 bg-transparent"
                      }`}
                    >
                      Partner Login
                    </button>
                  </div>

                  {modalMode === "register" ? (
                  <form onSubmit={handleRegisterSubmit} className="space-y-6">
                    {/* Progress tracking stepper indicator */}
                    <div className="bg-black/[0.02] p-3 rounded-2xl border border-black/5 flex items-center justify-between mb-4 shadow-[inset_0_1px_3px_rgba(0,0,0,0.01)] select-none">
                      <div className="flex items-center gap-2">
                        {/* Step 1 indicator */}
                        <button
                          type="button"
                          onClick={() => {
                            if (registerStep > 1) {
                              setRegisterStep(1);
                              setRegistrationError("");
                            }
                          }}
                          disabled={registerStep === 1}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black transition-all duration-350 border-none outline-none ${
                            registerStep === 1
                              ? "bg-black text-white ring-4 ring-black/15 font-bold"
                              : "bg-emerald-100 text-emerald-700 cursor-pointer hover:scale-105"
                          }`}
                        >
                          {registerStep > 1 ? <Check size={11} className="stroke-[3.5px]" /> : "1"}
                        </button>
                        
                        <div className={`h-[1.5px] w-5 transition-all duration-300 ${registerStep > 1 ? "bg-emerald-400" : "bg-black/10"}`} />
                        
                        {/* Step 2 indicator */}
                        <button
                          type="button"
                          onClick={() => {
                            if (registerStep > 2) {
                              setRegisterStep(2);
                              setRegistrationError("");
                            } else if (registerStep === 1) {
                              handleNextToStep2();
                            }
                          }}
                          disabled={registerStep === 2}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black transition-all duration-300 border-none outline-none ${
                            registerStep === 2
                              ? "bg-black text-white ring-4 ring-black/15 font-bold"
                              : registerStep > 2
                              ? "bg-emerald-100 text-emerald-700 cursor-pointer hover:scale-105"
                              : "bg-black/5 text-black/35 cursor-not-allowed"
                          }`}
                        >
                          {registerStep > 2 ? <Check size={11} className="stroke-[3.5px]" /> : "2"}
                        </button>
                        
                        <div className={`h-[1.5px] w-5 transition-all duration-300 ${registerStep > 2 ? "bg-emerald-400" : "bg-black/10"}`} />
                        
                        {/* Step 3 indicator */}
                        <button
                          type="button"
                          onClick={() => {
                            if (registerStep > 3) {
                              setRegisterStep(3);
                              setRegistrationError("");
                            } else if (registerStep === 2) {
                              handleNextToStep3();
                            }
                          }}
                          disabled={registerStep < 2 || registerStep === 3}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black transition-all duration-300 border-none outline-none ${
                            registerStep === 3
                              ? "bg-black text-white ring-4 ring-black/15 font-bold"
                              : registerStep > 3
                              ? "bg-emerald-100 text-emerald-700 cursor-pointer hover:scale-105"
                              : "bg-black/5 text-black/35 cursor-not-allowed"
                          }`}
                        >
                          {registerStep > 3 ? <Check size={11} className="stroke-[3.5px]" /> : "3"}
                        </button>

                        <div className={`h-[1.5px] w-5 transition-all duration-300 ${registerStep > 3 ? "bg-emerald-400" : "bg-black/10"}`} />

                        {/* Step 4 indicator */}
                        <button
                          type="button"
                          onClick={() => {
                            if (registerStep > 4) {
                              setRegisterStep(4);
                              setRegistrationError("");
                            } else if (registerStep === 3) {
                              void handleNextToStep4();
                            }
                          }}
                          disabled={registerStep < 3 || registerStep === 4}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black transition-all duration-300 border-none outline-none ${
                            registerStep === 4
                              ? "bg-black text-white ring-4 ring-black/15 font-bold"
                              : registerStep > 4
                              ? "bg-emerald-100 text-emerald-700 cursor-pointer hover:scale-105"
                              : "bg-black/5 text-black/35 cursor-not-allowed"
                          }`}
                        >
                          {registerStep > 4 ? <Check size={11} className="stroke-[3.5px]" /> : "4"}
                        </button>

                        <div className={`h-[1.5px] w-4 transition-all duration-300 ${registerStep > 4 ? "bg-emerald-400" : "bg-black/10"}`} />

                        {/* Step 5 indicator */}
                        <button
                          type="button"
                          onClick={() => {
                            if (registerStep === 4) {
                              handleNextToStep5();
                            }
                          }}
                          disabled={registerStep < 4 || registerStep === 5}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black transition-all duration-300 border-none outline-none ${
                            registerStep === 5
                              ? "bg-black text-white ring-4 ring-black/15 font-bold"
                              : "bg-black/5 text-black/35 cursor-not-allowed"
                          }`}
                        >
                          5
                        </button>
                      </div>
                      
                      <div className="text-[9px] font-black text-black bg-black/5 px-2.5 py-1 rounded-lg uppercase tracking-wider">
                        {registerStep === 1
                          ? "Credentials"
                          : registerStep === 2
                          ? "Category"
                          : registerStep === 3
                          ? "Service Area"
                          : registerStep === 4
                          ? "Banking"
                          : "Payment"}
                      </div>
                    </div>

                    {/* Registration Wizard Error Banner */}
                    <AnimatePresence mode="wait">
                      {registrationError && (
                        <motion.div
                          key="wizard-err-msg"
                          initial={{ opacity: 0, y: -5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -5 }}
                          className="p-3 bg-red-50/90 border border-red-200 text-red-700 rounded-2xl text-xs font-semibold flex items-center gap-2 shadow-sm"
                        >
                          <AlertCircle size={14} className="text-red-600 shrink-0" />
                          <span>{registrationError}</span>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Step Panels */}
                    <AnimatePresence mode="wait">
                      {registerStep === 1 && (
                        <motion.div
                          key="wizard-step-1"
                          initial={{ opacity: 0, x: -15 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 15 }}
                          transition={{ duration: 0.2 }}
                          className="space-y-4"
                        >
                          <div>
                            <span className="text-[11px] font-semibold text-black/50 block mb-1">
                              Partner Registration
                            </span>
                            <h2 className="text-xl font-heading font-black tracking-tight text-black leading-tight">
                              Step 1: Identity & Credentials
                            </h2>
                            <p className="text-xs text-black/45 font-medium leading-relaxed">
                              Connect with Google to pre-fill your owner details, then create your business account password below.
                            </p>
                          </div>

                          {/* 1-Click Google Connect for Business Sign-Up */}
                          {isGoogleBizLinked ? (
                            <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <GoogleIcon className="w-4 h-4 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-emerald-950 truncate">
                                    Connected via Google
                                  </div>
                                  <div className="text-[11px] text-emerald-800/80 truncate">
                                    {newBizEmail}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setIsGoogleBizLinked(false)}
                                className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 underline cursor-pointer border-none bg-transparent shrink-0"
                              >
                                Disconnect
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={handleLinkGoogleForBusinessRegister}
                              disabled={isGoogleLoading}
                              className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-neutral-50 border border-black/15 text-black text-xs font-bold flex items-center justify-center gap-2.5 shadow-sm transition-all cursor-pointer disabled:opacity-60"
                            >
                              <GoogleIcon className="w-4 h-4 shrink-0" />
                              <span>{isGoogleLoading ? "Connecting Google..." : "Sign up with Google"}</span>
                            </button>
                          )}

                          <div className="space-y-3.5">
                            {/* Business Name */}
                            <div className="space-y-1.5 text-left">
                              <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">Business Name</label>
                              <div className="relative">
                                <Building2 className="absolute left-3.5 top-3.5 text-black/35 stroke-[2]" size={14} />
                                <input
                                  required
                                  type="text"
                                  placeholder="e.g. Midlands Plumbing Specialists"
                                  value={newBizName}
                                  onChange={(e) => {
                                    setNewBizName(e.target.value);
                                    if (registrationError) setRegistrationError("");
                                  }}
                                  className="w-full text-xs pl-10 pr-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm placeholder:text-black/30"
                                />
                              </div>
                            </div>

                            {/* Contact Person Name */}
                            <div className="space-y-1.5 text-left">
                              <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">Owner / Authorized Name</label>
                              <div className="relative">
                                <User className="absolute left-3.5 top-3.5 text-black/35 stroke-[2]" size={14} />
                                <input
                                  required
                                  type="text"
                                  placeholder="e.g. Gary S. or Sarah T."
                                  value={newBizOwnerName}
                                  onChange={(e) => {
                                    setNewBizOwnerName(e.target.value);
                                    if (registrationError) setRegistrationError("");
                                  }}
                                  className="w-full text-xs pl-10 pr-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm placeholder:text-black/30"
                                />
                              </div>
                            </div>

                            {/* Email & Phone layout */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                              <div className="space-y-1.5 text-left">
                                <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">Business Email</label>
                                <div className="relative">
                                  <Mail className="absolute left-3.5 top-3.5 text-black/35 stroke-[2]" size={14} />
                                  <input
                                    required
                                    type="email"
                                    placeholder="e.g. plumbing@urbandash.io"
                                    value={newBizEmail}
                                    onChange={(e) => {
                                      setNewBizEmail(e.target.value);
                                      if (registrationError) setRegistrationError("");
                                    }}
                                    className="w-full text-xs pl-10 pr-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm placeholder:text-black/30"
                                  />
                                </div>
                              </div>
                              <div className="space-y-1.5 text-left">
                                <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">Contact Phone</label>
                                <div className="relative">
                                  <Phone className="absolute left-3.5 top-3.5 text-black/35 stroke-[2]" size={14} />
                                  <input
                                    required
                                    type="text"
                                    placeholder="e.g. +27 82 555 1234"
                                    value={newBizPhone}
                                    onChange={(e) => {
                                      setNewBizPhone(e.target.value);
                                      if (registrationError) setRegistrationError("");
                                    }}
                                    className="w-full text-xs pl-10 pr-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm placeholder:text-black/30"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Secure Password field (always required, including Google business sign-up) */}
                            <div className="space-y-1.5 text-left">
                              <div className="flex justify-between items-center px-1">
                                <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest">Account Password</label>
                                <span className="text-[10px] text-black/45 font-medium">Minimum 6 characters</span>
                              </div>
                              <div className="relative">
                                <Lock className="absolute left-3.5 top-3.5 text-black/35 stroke-[2]" size={14} />
                                <input
                                  required
                                  type={showRegisterPassword ? "text" : "password"}
                                  placeholder="At least 6 characters"
                                  value={newBizPassword}
                                  onChange={(e) => {
                                    setNewBizPassword(e.target.value);
                                    if (registrationError) setRegistrationError("");
                                  }}
                                  className="w-full text-xs pl-10 pr-10 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black text-mono tracking-wide placeholder:text-black/30 shadow-sm"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowRegisterPassword(!showRegisterPassword)}
                                  className="absolute right-3.5 top-3.5 text-black/35 hover:text-black hover:scale-110 transition-all p-0 border-none bg-transparent cursor-pointer"
                                >
                                  {showRegisterPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="pt-3">
                            <GlassButton
                              id="step1-next-button"
                              type="button"
                              onClick={handleNextToStep2}
                              glassColor="rgba(0, 0, 0, 0.04)"
                              className="w-full rounded-2xl border border-black/20 hover:border-black h-12 text-xs font-bold uppercase tracking-widest text-black shadow-[0_10px_30px_rgba(0,0,0,0.05)] hover:scale-[1.01] active:scale-[0.99] text-center cursor-pointer duration-200"
                            >
                              Next: Service Category <ArrowRight size={14} />
                            </GlassButton>
                          </div>
                        </motion.div>
                      )}

                      {registerStep === 2 && (
                        <motion.div
                          key="wizard-step-2"
                          initial={{ opacity: 0, x: -15 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 15 }}
                          transition={{ duration: 0.2 }}
                          className="space-y-4"
                        >
                          <div>
                            <span className="text-[11px] font-semibold text-black/50 block mb-1">
                              Services & Category
                            </span>
                            <h2 className="text-xl font-heading font-black tracking-tight text-black leading-tight">
                              Step 2: Select Category
                            </h2>
                            <p className="text-xs text-black/45 font-medium leading-relaxed">
                              Pick your primary trade category. Pricing is entered when a job is completed, and ETA is calculated automatically from distance.
                            </p>
                          </div>

                          <div className="space-y-4">
                            {/* Category Selection Cards */}
                            <div className="space-y-1.5 text-left">
                              <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">
                                Primary Trade Category
                              </label>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {[
                                  { id: "plumbing", label: "Plumbing", icon: Wrench, desc: "Pipes & installs" },
                                  { id: "electrical", label: "Electrical", icon: Zap, desc: "Wiring & power" },
                                  { id: "cleaning", label: "Cleaning", icon: Droplets, desc: "Deep cleaning" },
                                  { id: "handyman", label: "Handyman", icon: Hammer, desc: "Repairs & mounts" },
                                  { id: "gardening", label: "Gardening", icon: Sprout, desc: "Lawn & yards" }
                                ].map((cat) => {
                                  const IconComp = cat.icon;
                                  const isSelected = newBizCategory === cat.id;
                                  return (
                                    <button
                                      key={cat.id}
                                      type="button"
                                      onClick={() => {
                                        setNewBizCategory(cat.id);
                                        if (registrationError) setRegistrationError("");
                                      }}
                                      className={`p-3.5 rounded-2xl border transition-all duration-300 cursor-pointer text-left flex flex-col gap-2 relative select-none outline-none ${
                                        isSelected
                                          ? "bg-black/5 border-black text-black shadow-[0_4px_12px_rgba(0,0,0,0.08)] scale-[1.02]"
                                          : "bg-black/[0.015] hover:bg-black/[0.035] border-black/5 text-gray-700 hover:text-black hover:border-black/10"
                                      }`}
                                    >
                                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all ${
                                        isSelected ? "bg-black text-white rotate-6" : "bg-black/5 text-black/60"
                                      }`}>
                                        <IconComp size={15} className="stroke-[2.2]" />
                                      </div>
                                      <div className="space-y-0.5">
                                        <div className="font-extrabold text-[11px] tracking-tight">{cat.label}</div>
                                        <div className={`text-[8px] font-bold leading-tight transition-colors ${isSelected ? "text-black/75" : "text-black/35"}`}>{cat.desc}</div>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="p-3.5 rounded-2xl bg-black/[0.02] border border-black/5 text-left space-y-1">
                              <div className="text-[10px] font-black uppercase tracking-wider text-black/60">
                                Dynamic Pricing & Distance ETA
                              </div>
                              <p className="text-[11px] text-black/50 font-medium leading-relaxed">
                                You will set the exact job price when marking each completed job as done, and client arrival ETA is calculated automatically using live distance.
                              </p>
                            </div>
                          </div>

                          <div className="flex gap-3 pt-3">
                            <button
                              type="button"
                              onClick={() => {
                                setRegisterStep(1);
                                setRegistrationError("");
                              }}
                              className="font-black border border-black/10 text-black/60 hover:text-black hover:bg-black/[0.03] py-2.5 text-[10px] uppercase tracking-widest px-6 rounded-2xl transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center justify-center outline-none shrink-0 border-solid bg-transparent"
                            >
                              Back
                            </button>
                            <GlassButton
                              id="step2-next-button"
                              type="button"
                              onClick={handleNextToStep3}
                              glassColor="rgba(0, 0, 0, 0.04)"
                              className="w-full rounded-2xl border border-black/20 hover:border-black h-12 text-xs font-bold uppercase tracking-widest text-black shadow-[0_10px_30px_rgba(0,0,0,0.05)] hover:scale-[1.01] active:scale-[0.99] text-center cursor-pointer duration-200"
                            >
                              Next: Service Area <ArrowRight size={14} />
                            </GlassButton>
                          </div>
                        </motion.div>
                      )}

                      {registerStep === 3 && (
                        <motion.div
                          key="wizard-step-3"
                          initial={{ opacity: 0, x: -15 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 15 }}
                          transition={{ duration: 0.2 }}
                          className="space-y-4"
                        >
                          <div>
                            <span className="text-[11px] font-semibold text-black/50 block mb-1">
                              Location & Preview
                            </span>
                            <h2 className="text-xl font-heading font-black tracking-tight text-black leading-tight">
                              Step 3: Service Area
                            </h2>
                            <p className="text-xs text-black/45 font-medium leading-relaxed">
                              Pinpoint your exact business address for accurate distance matching and automatic ETAs.
                            </p>
                          </div>

                          <div className="space-y-4">
                            {/* Address / Location Autocomplete + GPS Pinpoint */}
                            <div className="space-y-1.5 relative text-left">
                              <div className="flex items-center justify-between px-1">
                                <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest">Business Address</label>
                                {isValidCoordinate(newBizLat, newBizLng) && newBizLat !== null && newBizLng !== null && (
                                  <span className="text-[9px] font-semibold text-emerald-700 tabular-nums">
                                    Pinned ({newBizLat.toFixed(4)}, {newBizLng.toFixed(4)})
                                  </span>
                                )}
                              </div>
                              <div className="relative">
                                <MapPin className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                                <input
                                  type="text"
                                  required
                                  value={newBizAddress}
                                  onFocus={() => {
                                    if (!newBizAddress.trim()) {
                                      setRegisterAddressSuggestions(
                                        SUGGESTABLE_PLACES.map((place) => ({ kind: "preset", place }))
                                      );
                                    }
                                    setShowRegisterAddressSuggestions(true);
                                  }}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setNewBizAddress(val);
                                    setNewBizLat(null);
                                    setNewBizLng(null);
                                    setNewBizPlaceId("");
                                    setRegistrationError("");
                                    if (bizGeocodeTimeoutRef.current) {
                                      clearTimeout(bizGeocodeTimeoutRef.current);
                                    }
                                    if (!val.trim()) {
                                      setRegisterAddressSuggestions(
                                        SUGGESTABLE_PLACES.map((place) => ({ kind: "preset", place }))
                                      );
                                      return;
                                    }

                                    if (val.trim().length >= 2) {
                                      bizGeocodeTimeoutRef.current = setTimeout(async () => {
                                        const res = await autocompletePlaces(val.trim(), {
                                          sessionToken: bizSessionTokenRef.current
                                        });
                                        if (res.suggestions.length > 0) {
                                          setRegisterAddressSuggestions(
                                            res.suggestions.map((suggestion) => ({ kind: "place", suggestion }))
                                          );
                                          setShowRegisterAddressSuggestions(true);
                                        } else {
                                          if (res.error) setRegistrationError(res.error);
                                          setRegisterAddressSuggestions([]);
                                          setShowRegisterAddressSuggestions(false);
                                        }
                                      }, 280);
                                    }
                                  }}
                                  onBlur={() => {
                                    setTimeout(() => setShowRegisterAddressSuggestions(false), 200);
                                  }}
                                  className="w-full text-xs font-semibold pl-10 pr-24 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all text-black placeholder:text-black/30 shadow-sm"
                                  placeholder="Type street address, mall or pinpoint GPS..."
                                />
                                <button
                                  type="button"
                                  onClick={handleUseCurrentGpsForBusiness}
                                  disabled={isLocatingBizGps}
                                  className="absolute right-2 top-2 bottom-2 px-2.5 rounded-xl bg-black/5 hover:bg-black hover:text-white text-black text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer border-none disabled:opacity-50"
                                  title="Pinpoint current GPS location"
                                >
                                  <Navigation size={11} />
                                  <span>{isLocatingBizGps ? "Pinning..." : "Use GPS"}</span>
                                </button>
                                
                                {showRegisterAddressSuggestions && registerAddressSuggestions.length > 0 && (
                                  <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-black/10 rounded-2xl shadow-2xl overflow-y-auto max-h-44 p-1.5 flex flex-col gap-1 text-left">
                                    <div className="px-2 py-1 text-[9px] font-bold text-black/45 uppercase tracking-wider border-b border-black/5 pb-1">Select Service Address</div>
                                    {registerAddressSuggestions.map((option, idx) => {
                                      const title = option.kind === "place" ? option.suggestion.mainText : option.place.name;
                                      const sub = option.kind === "place" ? option.suggestion.secondaryText : option.place.address;
                                      const key = option.kind === "place" ? option.suggestion.placeId : `${option.place.address}-${idx}`;
                                      return (
                                        <button
                                          key={key}
                                          type="button"
                                          onMouseDown={async () => {
                                            setShowRegisterAddressSuggestions(false);
                                            setRegistrationError("");
                                            if (option.kind === "preset") {
                                              setNewBizAddress(option.place.address);
                                              setNewBizLat(option.place.lat);
                                              setNewBizLng(option.place.lng);
                                              setNewBizPlaceId(option.place.placeId || "");
                                              setNewBizCity(option.place.city || "");
                                              setNewBizPostalCode(option.place.postalCode || "");
                                              const detected = detectSuburbFromAddress(option.place.address, {
                                                suburb: option.place.suburb,
                                                city: option.place.city
                                              });
                                              if (detected) setNewBizSuburb(detected);
                                              return;
                                            }
                                            setNewBizAddress(option.suggestion.fullText);
                                            const details = await getPlaceDetails(
                                              option.suggestion.placeId,
                                              bizSessionTokenRef.current,
                                              option.suggestion
                                            );
                                            bizSessionTokenRef.current = createPlacesSessionToken();
                                            if (details.place && isValidCoordinate(details.place.lat, details.place.lng)) {
                                              setNewBizAddress(details.place.formattedAddress);
                                              setNewBizLat(details.place.lat);
                                              setNewBizLng(details.place.lng);
                                              setNewBizPlaceId(details.place.placeId || "");
                                              setNewBizCity(details.place.city || "");
                                              setNewBizPostalCode(details.place.postalCode || "");
                                              const detected = detectSuburbFromAddress(details.place.formattedAddress, {
                                                suburb: details.place.suburb,
                                                city: details.place.city
                                              });
                                              if (detected) setNewBizSuburb(detected);
                                            } else if (details.error) {
                                              setRegistrationError(details.error);
                                            }
                                          }}
                                          className="w-full text-left p-2.5 rounded-xl flex items-start gap-2.5 h-auto text-xs hover:bg-black hover:text-white transition-all duration-200 group border-none bg-transparent cursor-pointer"
                                        >
                                          <MapPin size={14} className="text-black shrink-0 mt-0.5 group-hover:text-white transition-colors" />
                                          <div className="min-w-0">
                                            <div className="font-extrabold text-[11px] leading-tight truncate">{title}</div>
                                            <div className="text-[9.5px] leading-tight opacity-75 truncate mt-0.5 group-hover:text-white/80">{sub}</div>
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Suburb / City Target Area */}
                            <div className="space-y-1.5 text-left">
                              <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">Primary Service Area</label>
                              <div className="relative">
                                <Compass className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                                <input
                                  type="text"
                                  list="sa-service-areas"
                                  value={newBizSuburb}
                                  onChange={(e) => setNewBizSuburb(e.target.value)}
                                  placeholder="Suburb or city (e.g. Scottsville, Musgrave, Sandton)"
                                  className="w-full text-xs pl-10 pr-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-bold text-black shadow-sm"
                                />
                                <datalist id="sa-service-areas">
                                  <option value="Scottsville Central" />
                                  <option value="Hayfields" />
                                  <option value="Lincoln Meade" />
                                  <option value="Pelham" />
                                  <option value="Musgrave, Durban" />
                                  <option value="Umhlanga Ridge" />
                                  <option value="Sandton, Johannesburg" />
                                  <option value="Cape Town City Centre" />
                                </datalist>
                              </div>
                            </div>

                            {/* Consumer View preview */}
                            <div className="p-4 bg-black/[0.02] border border-black/5 rounded-2xl space-y-3">
                              <div className="text-[11px] font-semibold text-black/50 text-left">
                                Customer Listing Preview
                              </div>

                              <div className="bg-white p-4 rounded-xl border border-black/8 flex gap-3 relative overflow-hidden">
                                <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
                                  {(() => {
                                    const iconMap: Record<string, any> = {
                                      plumbing: Wrench,
                                      electrical: Zap,
                                      cleaning: Droplets,
                                      handyman: Hammer,
                                      gardening: Sprout
                                    };
                                    const IconComp = iconMap[newBizCategory] || Wrench;
                                    return <IconComp size={16} className="text-white" />;
                                  })()}
                                </div>
                                <div className="space-y-1 min-w-0 flex-1 text-left">
                                  <div className="font-bold text-xs text-black truncate leading-tight">
                                    {newBizName ? newBizName : "Your Business Name"}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11px] text-black/55 font-medium">
                                    <span className="flex items-center text-yellow-500 gap-1 font-semibold tabular-nums">
                                      <Star size={11} className="fill-yellow-400 text-yellow-400 shrink-0" />
                                      5.0
                                    </span>
                                    <span aria-hidden="true">/</span>
                                    <span className="capitalize">{newBizCategory}</span>
                                    <span aria-hidden="true">/</span>
                                    <span className="truncate max-w-[100px]">{newBizSuburb}</span>
                                  </div>
                                  <div className="flex justify-between items-center pt-1 font-sans tabular-nums">
                                    <span className="text-xs font-bold text-black">Price set per job</span>
                                    <span className="text-[11px] text-emerald-700 font-semibold">ETA by distance</span>
                                  </div>
                                </div>
                              </div>

                              <div className="text-[11px] text-black/50 font-medium px-0.5 leading-relaxed text-left font-sans">
                                Service address: {newBizAddress || newBizSuburb}
                              </div>
                            </div>
                          </div>

                          <div className="flex gap-3 pt-3">
                            <button
                              type="button"
                              onClick={() => {
                                setRegisterStep(2);
                                setRegistrationError("");
                              }}
                              className="font-black border border-black/10 text-black/60 hover:text-black hover:bg-black/[0.03] py-2.5 text-[10px] uppercase tracking-widest px-6 rounded-2xl transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center justify-center outline-none shrink-0 border-solid bg-transparent"
                            >
                              Back
                            </button>
                            <GlassButton
                              id="step3-next-button"
                              type="button"
                              onClick={() => void handleNextToStep4()}
                              glassColor="rgba(0, 0, 0, 0.04)"
                              className="w-full rounded-2xl border border-black/20 hover:border-black h-12 text-xs font-extrabold uppercase tracking-widest text-black shadow-[0_10px_30px_rgba(0,0,0,0.05)] hover:scale-[1.01] active:scale-[0.99] text-center cursor-pointer duration-200 font-black"
                            >
                              Next: Banking Details <ArrowRight size={14} />
                            </GlassButton>
                          </div>
                        </motion.div>
                      )}

                      {registerStep === 4 && (
                        <motion.div
                          key="wizard-step-4"
                          initial={{ opacity: 0, x: -15 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 15 }}
                          transition={{ duration: 0.2 }}
                          className="space-y-4"
                        >
                          <div>
                            <span className="text-[11px] font-semibold text-black/50 block mb-1">
                              Direct Customer Payments
                            </span>
                            <h2 className="text-xl font-heading font-black tracking-tight text-black leading-tight">
                              Step 4: Business Banking Details
                            </h2>
                            <p className="text-xs text-black/45 font-medium leading-relaxed">
                              Customers pay your business directly via bank transfer. These details automatically appear on invoices you send.
                            </p>
                          </div>

                          <div className="space-y-3.5 text-left">
                            <div className="space-y-1.5">
                              <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">
                                Account Holder Name
                              </label>
                              <div className="relative">
                                <Landmark className="absolute left-3.5 top-3.5 text-black/35 stroke-[2]" size={14} />
                                <input
                                  required
                                  type="text"
                                  placeholder="e.g. Midlands Plumbing Specialists (Pty) Ltd"
                                  value={newBizAccHolder}
                                  onChange={(e) => {
                                    setNewBizAccHolder(e.target.value);
                                    if (registrationError) setRegistrationError("");
                                  }}
                                  className="w-full text-xs pl-10 pr-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm placeholder:text-black/30"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                              <div className="space-y-1.5">
                                <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">
                                  Bank Name
                                </label>
                                <input
                                  required
                                  type="text"
                                  placeholder="e.g. FNB / Standard Bank / Capitec"
                                  value={newBizBankName}
                                  onChange={(e) => {
                                    setNewBizBankName(e.target.value);
                                    if (registrationError) setRegistrationError("");
                                  }}
                                  className="w-full text-xs px-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm placeholder:text-black/30"
                                />
                              </div>
                              <div className="space-y-1.5">
                                <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">
                                  Account Type
                                </label>
                                <select
                                  value={newBizAccType}
                                  onChange={(e) => {
                                    setNewBizAccType(e.target.value);
                                    if (registrationError) setRegistrationError("");
                                  }}
                                  className="w-full text-xs px-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm"
                                >
                                  <option value="Cheque / Current">Cheque / Current</option>
                                  <option value="Business Account">Business Account</option>
                                  <option value="Savings">Savings</option>
                                  <option value="Transmission">Transmission</option>
                                </select>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                              <div className="space-y-1.5">
                                <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">
                                  Account Number
                                </label>
                                <input
                                  required
                                  type="text"
                                  placeholder="e.g. 62812345678"
                                  value={newBizAccNumber}
                                  onChange={(e) => {
                                    setNewBizAccNumber(e.target.value);
                                    if (registrationError) setRegistrationError("");
                                  }}
                                  className="w-full text-xs px-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm placeholder:text-black/30"
                                />
                              </div>
                              <div className="space-y-1.5">
                                <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">
                                  Branch Code
                                </label>
                                <input
                                  required
                                  type="text"
                                  placeholder="e.g. 250655"
                                  value={newBizBranchCode}
                                  onChange={(e) => {
                                    setNewBizBranchCode(e.target.value);
                                    if (registrationError) setRegistrationError("");
                                  }}
                                  className="w-full text-xs px-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm placeholder:text-black/30"
                                />
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <label className="block text-[9px] font-black text-black/50 uppercase tracking-widest px-1">
                                Payment Instructions (Optional)
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. Use invoice reference when paying via EFT"
                                value={newBizPayInstructions}
                                onChange={(e) => setNewBizPayInstructions(e.target.value)}
                                className="w-full text-xs px-4 py-3 bg-black/[0.025] hover:bg-black/[0.04] focus:bg-white border border-black/10 focus:border-black rounded-2xl focus:outline-none transition-all font-semibold text-black shadow-sm placeholder:text-black/30"
                              />
                            </div>
                          </div>

                          <div className="flex gap-3 pt-3">
                            <button
                              type="button"
                              onClick={() => {
                                setRegisterStep(3);
                                setRegistrationError("");
                              }}
                              className="font-black border border-black/10 text-black/60 hover:text-black hover:bg-black/[0.03] py-2.5 text-[10px] uppercase tracking-widest px-6 rounded-2xl transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center justify-center outline-none shrink-0 border-solid bg-transparent"
                            >
                              Back
                            </button>
                            <GlassButton
                              id="step4-next-button"
                              type="button"
                              onClick={handleNextToStep5}
                              glassColor="rgba(0, 0, 0, 0.04)"
                              className="w-full rounded-2xl border border-black/20 hover:border-black h-12 text-xs font-extrabold uppercase tracking-widest text-black shadow-[0_10px_30px_rgba(0,0,0,0.05)] hover:scale-[1.01] active:scale-[0.99] text-center cursor-pointer duration-200 font-black"
                            >
                              Next: Payment & Checkout <ArrowRight size={14} />
                            </GlassButton>
                          </div>
                        </motion.div>
                      )}

                      {registerStep === 5 && (
                        <motion.div
                          key="wizard-step-5"
                          initial={{ opacity: 0, x: -15 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 15 }}
                          transition={{ duration: 0.2 }}
                          className="space-y-4"
                        >
                          <div>
                            <span className="text-[11px] font-semibold text-black/50 block mb-1">
                              Partner Activation
                            </span>
                            <h2 className="text-xl font-heading font-black tracking-tight text-black leading-tight">
                              Step 5: Partner Payment
                            </h2>
                            <p className="text-xs text-black/45 font-medium leading-relaxed">
                              Complete your partner onboarding payment to activate your Urban Dash business listing.
                            </p>
                          </div>

                          <div className="p-4 bg-black/[0.02] border border-black/5 rounded-2xl space-y-3">
                            <div className="bg-white p-4 rounded-xl border border-black/8 space-y-3">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="text-[10px] font-black uppercase tracking-widest text-black/45">
                                    Urban Dash Partner Plan
                                  </div>
                                  <div className="text-sm font-black text-black mt-0.5 truncate">
                                    {newBizName || "Your Business"}
                                  </div>
                                  <div className="text-[11px] text-black/55 font-medium capitalize mt-0.5">
                                    {newBizCategory} • {newBizSuburb} • Price set per job
                                  </div>
                                </div>
                                <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
                                  <CreditCard size={18} />
                                </div>
                              </div>

                              <div className="border-t border-black/5 pt-3 space-y-2 text-xs text-black/70 font-medium">
                                <div className="flex items-center gap-2">
                                  <Check size={14} className="text-emerald-600 shrink-0 stroke-[2.5]" />
                                  <span>Live business pin & search discovery in your service area</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Check size={14} className="text-emerald-600 shrink-0 stroke-[2.5]" />
                                  <span>Direct customer invoicing with your registered banking details</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Check size={14} className="text-emerald-600 shrink-0 stroke-[2.5]" />
                                  <span>Full Business Partner Dashboard access</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 px-1 text-[11px] text-black/55 font-medium">
                              <Shield size={13} className="text-emerald-600 shrink-0" />
                              <span>Clicking pay saves your listing and opens secure checkout on Whop.</span>
                            </div>
                          </div>

                          <a
                            ref={checkoutRedirectLinkRef}
                            href={BUSINESS_CHECKOUT_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hidden"
                            aria-hidden="true"
                            tabIndex={-1}
                          />

                          <div className="flex gap-3 pt-3">
                            <button
                              type="button"
                              onClick={() => {
                                setRegisterStep(4);
                                setRegistrationError("");
                              }}
                              className="font-black border border-black/10 text-black/60 hover:text-black hover:bg-black/[0.03] py-2.5 text-[10px] uppercase tracking-widest px-6 rounded-2xl transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center justify-center outline-none shrink-0 border-solid bg-transparent"
                            >
                              Back
                            </button>
                            <a
                              id="business-register-submit-btn"
                              href={BUSINESS_CHECKOUT_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => {
                                if (isRegisterSubmitting) {
                                  e.preventDefault();
                                  return;
                                }
                                const check = validateFullRegistrationSync();
                                if (!check.valid) {
                                  e.preventDefault();
                                  setRegistrationError(check.message || "Please complete all required fields.");
                                  if (check.step) setRegisterStep(check.step);
                                  return;
                                }
                                void completeBusinessRegistration();
                              }}
                              className="w-full rounded-2xl bg-black hover:bg-neutral-800 h-12 px-5 text-xs font-extrabold uppercase tracking-widest text-white shadow-[0_10px_30px_rgba(0,0,0,0.12)] hover:scale-[1.01] active:scale-[0.99] transition-all duration-200 flex items-center justify-center gap-2 no-underline cursor-pointer"
                            >
                              <CreditCard size={14} />
                              <span>{isRegisterSubmitting ? "Processing..." : "Pay & Continue to Checkout"}</span>
                              <ExternalLink size={13} className="opacity-75" />
                            </a>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </form>
                ) : (
                  /* PARTNER PORTAL LOGIN FORM */
                  <form onSubmit={handleLoginSubmit} className="space-y-5">
                    <div>
                      <span className="text-[10px] font-bold text-black/50 tracking-[0.16em] uppercase flex items-center gap-1.5 mb-1.5">
                        <Lock size={11} className="stroke-[2px]" /> Business Account
                      </span>
                      <h2 className="text-2xl font-bold tracking-tight text-black font-heading leading-tight">
                        Business Login
                      </h2>
                      <p className="text-xs text-black/50 font-medium">
                        Sign in instantly with your Google account or use your business credentials.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handlePartnerGoogleLogin}
                      disabled={isGoogleLoading}
                      className="w-full py-3.5 px-4 rounded-2xl bg-black hover:bg-neutral-800 text-white text-xs font-bold flex items-center justify-center gap-2.5 shadow-md transition-all cursor-pointer border-none disabled:opacity-60"
                    >
                      <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                        <GoogleIcon className="w-3.5 h-3.5" />
                      </span>
                      <span>{isGoogleLoading ? "Signing in with Google..." : "Continue with Google"}</span>
                    </button>

                    <div className="relative flex items-center justify-center py-1">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-black/10" />
                      </div>
                      <span className="relative bg-white px-3 text-[10px] font-bold uppercase tracking-widest text-black/40">
                        Or sign in with email
                      </span>
                    </div>

                    <div className="space-y-4">
                      {/* Email Field */}
                      <div>
                        <label className="block text-[9px] font-bold text-black/50 uppercase tracking-widest mb-1">Business Email</label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-3 text-black/30" size={14} />
                          <input
                            required
                            type="email"
                            placeholder="e.g. plumbing@urbandash.io"
                            value={loginEmail}
                            onChange={(e) => setLoginEmail(e.target.value)}
                            className="w-full text-xs pl-10 pr-4 py-2.5 bg-gray-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                          />
                        </div>
                      </div>

                      {/* Password Field */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[9px] font-bold text-black/50 uppercase tracking-widest">Secure Password</label>
                          <button
                            type="button"
                            onClick={handleForgotPartnerPassword}
                            className="text-[10px] font-semibold text-black/55 hover:text-black hover:underline cursor-pointer border-none bg-transparent p-0"
                          >
                            Forgot password?
                          </button>
                        </div>
                        <div className="relative">
                          <Lock className="absolute left-3 top-3 text-black/30" size={14} />
                          <input
                            required
                            type="password"
                            placeholder="Enter password..."
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            className="w-full text-xs pl-10 pr-4 py-2.5 bg-gray-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                          />
                        </div>
                      </div>

                      {partnerResetStatus && (
                        <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                          {partnerResetStatus}
                        </p>
                      )}

                      {/* Login Errors display layout */}
                      <AnimatePresence>
                        {loginError && (
                          <motion.p
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className="text-xs font-bold text-red-600 font-sans"
                          >
                            {loginError}
                          </motion.p>
                        )}
                      </AnimatePresence>
                    </div>



                    <GlassButton
                      id="business-login-submit-btn"
                      type="submit"
                      glassColor="rgba(0, 0, 0, 0.04)"
                      className="w-full rounded-xl border border-black/20 hover:border-black h-11 text-xs font-bold uppercase tracking-widest text-black shadow-[0_10px_30px_rgba(0,0,0,0.05)] text-center cursor-pointer mt-4 font-extrabold"
                    >
                      Sign In
                    </GlassButton>
                  </form>
                )}
              </>
              ) : (
                <div className="text-center py-6 space-y-6 animate-fadeIn">
                  <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto border border-emerald-200">
                    <Check className="text-emerald-600 stroke-[3px]" size={28} />
                  </div>
                  
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-amber-700">
                      Application Submitted
                    </p>
                    <h3 className="text-2xl font-black tracking-tight text-[#0A0A0A] font-heading leading-tight">
                      Pending Admin Review
                    </h3>
                    <p className="text-sm text-[#2D2D2D]/70 font-medium max-w-sm mx-auto">
                      <span className="text-[#0A0A0A] font-bold">{registeredBizResult?.name}</span> in <span className="font-bold text-[#0A0A0A]">{newBizSuburb}</span> is awaiting admin verification before appearing in public customer search.
                    </p>
                  </div>

                  <div className="p-5 bg-neutral-50 border border-black/10 rounded-2xl text-left text-xs space-y-3 max-w-xs mx-auto">
                    <div className="flex justify-between items-center border-b border-black/5 pb-2">
                      <span className="text-black/55 font-medium text-xs font-sans">Pricing</span>
                      <span className="font-bold text-[#0A0A0A] text-sm">Set per job</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-black/5 pb-2">
                      <span className="text-black/55 font-medium text-xs font-sans">Status</span>
                      <span className="font-semibold text-amber-700 text-xs">Pending Approval</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-black/55 font-medium text-xs font-sans">Service Area</span>
                      <span className="font-semibold text-[#0A0A0A] text-right">{newBizSuburb}</span>
                    </div>
                  </div>

                  <div className="pt-2 space-y-2.5">
                    <a
                      href={BUSINESS_CHECKOUT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full rounded-2xl bg-black h-12 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 transition-colors border-none shadow-[0_10px_30px_rgba(0,0,0,0.1)] cursor-pointer flex items-center justify-center gap-2 no-underline"
                    >
                      <CreditCard size={14} />
                      <span>Proceed to Payment Checkout</span>
                      <ExternalLink size={13} className="opacity-75" />
                    </a>
                    <Button
                      onClick={() => {
                        setIsRegisterOpen(false);
                        if (registeredBizResult) {
                          onBusinessLoginSuccess(registeredBizResult);
                        } else {
                          onNavigateToBooking();
                        }
                      }}
                      className="w-full rounded-2xl bg-black/5 h-11 text-xs font-bold uppercase tracking-widest text-black hover:bg-black/10 transition-colors border border-black/10 cursor-pointer"
                    >
                      {isBusinessSubscriptionActive(registeredBizResult) ? "Open Business Dashboard" : "Continue to Activation"}
                    </Button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Customer Google Sign-Up / Login Modal */}
      <AnimatePresence>
        {isGoogleAuthOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsGoogleAuthOpen(false)}
              className="absolute inset-0 bg-black/55 backdrop-blur-md"
            />

            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              transition={{ type: "spring", duration: 0.4, bounce: 0.12 }}
              className="relative w-full max-w-md bg-white rounded-[2.25rem] p-7 border border-black/8 shadow-[0_40px_100px_-20px_rgba(0,0,0,0.22)] z-10 text-left"
            >
              <button
                type="button"
                onClick={() => setIsGoogleAuthOpen(false)}
                className="absolute top-6 right-6 p-2 rounded-full hover:bg-black/5 text-black/40 hover:text-black cursor-pointer border-none bg-transparent"
                title="Close"
              >
                <X size={18} />
              </button>

              {googleUser ? (
                <div className="space-y-5">
                  <div>
                    <span className="text-[11px] font-semibold text-black/45 block mb-1">
                      Signed In
                    </span>
                    <h2 className="text-2xl font-bold tracking-tight text-black font-heading">
                      Your Account
                    </h2>
                  </div>

                  <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-neutral-50 border border-black/8">
                    {googleUser.photoURL ? (
                      <img
                        src={googleUser.photoURL}
                        alt={googleUser.displayName || "User"}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full object-cover shrink-0 border border-black/10"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-black text-white font-bold flex items-center justify-center text-base shrink-0">
                        {(googleUser.displayName || googleUser.email || "U")[0].toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-black truncate">
                        {googleUser.displayName || "Urban Dash User"}
                      </div>
                      <div className="text-xs text-black/55 truncate">
                        {googleUser.email}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <Button
                      type="button"
                      onClick={() => {
                        syncGoogleClientSession(googleUser, true);
                        setIsGoogleAuthOpen(false);
                        onNavigateToBooking();
                      }}
                      className="w-full h-12 rounded-2xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider cursor-pointer border-none"
                    >
                      Open Service Map & Bookings
                    </Button>
                    {isAdminUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsGoogleAuthOpen(false);
                          loadAdminProviders();
                          setIsAdminReviewOpen(true);
                        }}
                        className="w-full py-3 rounded-2xl border border-black/15 text-black hover:bg-neutral-50 text-xs font-bold uppercase tracking-wider cursor-pointer bg-transparent transition-colors"
                      >
                        Admin Provider Approval Queue
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await signOutFirebase();
                        localStorage.removeItem("service_map_current_user");
                        setGoogleUser(null);
                      }}
                      className="w-full py-3 rounded-2xl border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold uppercase tracking-wider cursor-pointer bg-transparent transition-colors"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : pendingGoogleCustomer ? (
                <form onSubmit={handleCompletePendingGoogleCustomer} className="space-y-4">
                  <div>
                    <span className="text-[11px] font-semibold text-black/45 block mb-1">
                      Complete Google Sign-Up
                    </span>
                    <h2 className="text-xl font-bold tracking-tight text-black font-heading leading-tight">
                      Set a password for your account
                    </h2>
                    <p className="text-xs text-black/55 font-medium mt-1 leading-relaxed">
                      Your Google account is connected. Create a password to finish signing up.
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                    <div className="flex items-center gap-3 min-w-0">
                      {pendingGoogleCustomer.photoURL ? (
                        <img
                          src={pendingGoogleCustomer.photoURL}
                          alt={pendingGoogleCustomer.displayName || "User"}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover shrink-0 border border-black/10"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-black text-white font-bold flex items-center justify-center text-sm shrink-0">
                          {(pendingGoogleCustomer.displayName || pendingGoogleCustomer.email || "U")[0].toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-black truncate">
                          {pendingGoogleCustomer.displayName || "Google User"}
                        </div>
                        <div className="text-[11px] text-black/60 truncate">
                          {pendingGoogleCustomer.email}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingGoogleCustomer(null);
                        setPendingGooglePassword("");
                        setGoogleAuthError("");
                      }}
                      className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 underline cursor-pointer border-none bg-transparent shrink-0"
                    >
                      Change
                    </button>
                  </div>

                  {googleAuthError && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-800">
                      {googleAuthError}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-black/50">
                        Account Password
                      </label>
                      <span className="text-[10px] text-black/45">Min 6 characters</span>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                      <input
                        required
                        type={showPendingGooglePassword ? "text" : "password"}
                        placeholder="Create a secure password"
                        value={pendingGooglePassword}
                        onChange={(e) => {
                          setPendingGooglePassword(e.target.value);
                          if (googleAuthError) setGoogleAuthError("");
                        }}
                        className="w-full text-xs pl-10 pr-10 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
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

                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-black/50">
                      Mobile Number (Optional)
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                      <input
                        type="text"
                        placeholder="+27 82 555 0199"
                        value={pendingGooglePhone}
                        onChange={(e) => setPendingGooglePhone(e.target.value)}
                        className="w-full text-xs pl-10 pr-4 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full h-12 rounded-2xl bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider cursor-pointer border-none"
                  >
                    Complete Sign-Up & Open Map
                  </Button>
                </form>
              ) : (
                <div className="space-y-4 max-h-[82vh] overflow-y-auto pr-1 scrollbar-thin">
                  <div>
                    <span className="text-[11px] font-semibold text-black/45 block mb-1">
                      Customer Account
                    </span>
                    <h2 className="text-2xl font-bold tracking-tight text-black font-heading leading-tight">
                      Sign up or log in
                    </h2>
                    <p className="text-xs text-black/55 font-medium mt-1 leading-relaxed">
                      Continue with your Google account or use your email and password.
                    </p>
                  </div>

                  {googleAuthError && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-800">
                      {googleAuthError}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleCustomerGoogleAuth}
                    disabled={isGoogleLoading}
                    className="w-full py-3.5 px-5 rounded-2xl bg-black hover:bg-neutral-800 text-white text-xs font-bold flex items-center justify-center gap-3 shadow-md transition-all cursor-pointer border-none disabled:opacity-60"
                  >
                    <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
                      <GoogleIcon className="w-4 h-4" />
                    </span>
                    <span>{isGoogleLoading ? "Connecting to Google..." : "Continue with Google"}</span>
                  </button>

                  <div className="relative flex items-center justify-center py-0.5">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-black/10" />
                    </div>
                    <span className="relative bg-white px-3 text-[10px] font-bold uppercase tracking-widest text-black/40">
                      Or use email & password
                    </span>
                  </div>

                  <div className="flex bg-black/[0.04] p-1 rounded-xl border border-black/5">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerAuthMode("register");
                        setGoogleAuthError("");
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer border-none ${
                        customerAuthMode === "register"
                          ? "bg-white text-black shadow-sm"
                          : "bg-transparent text-black/50 hover:text-black"
                      }`}
                    >
                      Sign Up
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerAuthMode("login");
                        setGoogleAuthError("");
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer border-none ${
                        customerAuthMode === "login"
                          ? "bg-white text-black shadow-sm"
                          : "bg-transparent text-black/50 hover:text-black"
                      }`}
                    >
                      Log In
                    </button>
                  </div>

                  {customerAuthMode === "register" ? (
                    <form onSubmit={handleCustomerManualRegister} className="space-y-3">
                      <div className="relative">
                        <User className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type="text"
                          placeholder="Full Name"
                          value={customerManualName}
                          onChange={(e) => setCustomerManualName(e.target.value)}
                          className="w-full text-xs pl-10 pr-4 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                        />
                      </div>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type="email"
                          placeholder="Email Address"
                          value={customerManualEmail}
                          onChange={(e) => setCustomerManualEmail(e.target.value)}
                          className="w-full text-xs pl-10 pr-4 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                        />
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type={showCustomerPassword ? "text" : "password"}
                          placeholder="Password (min 6 characters)"
                          value={customerManualPassword}
                          onChange={(e) => setCustomerManualPassword(e.target.value)}
                          className="w-full text-xs pl-10 pr-10 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCustomerPassword(!showCustomerPassword)}
                          className="absolute right-3.5 top-3.5 text-black/35 hover:text-black border-none bg-transparent cursor-pointer p-0"
                        >
                          {showCustomerPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      <div className="relative">
                        <Phone className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          type="text"
                          placeholder="Mobile Number (Optional)"
                          value={customerManualPhone}
                          onChange={(e) => setCustomerManualPhone(e.target.value)}
                          className="w-full text-xs pl-10 pr-4 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                        />
                      </div>
                      <Button
                        type="submit"
                        className="w-full h-11 rounded-2xl bg-neutral-900 hover:bg-black text-white text-xs font-bold uppercase tracking-wider cursor-pointer border-none"
                      >
                        Create Account & Open Map
                      </Button>
                    </form>
                  ) : (
                    <form onSubmit={handleCustomerManualLogin} className="space-y-3">
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type="email"
                          placeholder="Email Address"
                          value={customerManualEmail}
                          onChange={(e) => setCustomerManualEmail(e.target.value)}
                          className="w-full text-xs pl-10 pr-4 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                        />
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                        <input
                          required
                          type={showCustomerPassword ? "text" : "password"}
                          placeholder="Password"
                          value={customerManualPassword}
                          onChange={(e) => setCustomerManualPassword(e.target.value)}
                          className="w-full text-xs pl-10 pr-10 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCustomerPassword(!showCustomerPassword)}
                          className="absolute right-3.5 top-3.5 text-black/35 hover:text-black border-none bg-transparent cursor-pointer p-0"
                        >
                          {showCustomerPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleForgotCustomerPassword}
                          className="text-[11px] font-semibold text-black/55 hover:text-black hover:underline cursor-pointer border-none bg-transparent p-0"
                        >
                          Forgot password?
                        </button>
                      </div>
                      {customerResetStatus && (
                        <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                          {customerResetStatus}
                        </p>
                      )}
                      <Button
                        type="submit"
                        className="w-full h-11 rounded-2xl bg-neutral-900 hover:bg-black text-white text-xs font-bold uppercase tracking-wider cursor-pointer border-none"
                      >
                        Log In & Open Map
                      </Button>
                    </form>
                  )}

                  <div className="pt-2 border-t border-black/8 flex items-center justify-between text-xs text-black/55">
                    <span>Are you a service provider?</span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsGoogleAuthOpen(false);
                        setLoginError("");
                        setModalMode("login");
                        setIsRegisterOpen(true);
                      }}
                      className="font-bold text-black hover:underline cursor-pointer border-none bg-transparent p-0 inline-flex items-center gap-1"
                    >
                      Partner Sign In <ArrowRight size={12} />
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Privacy Policy Modal */}
      <AnimatePresence>
        {isPrivacyOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsPrivacyOpen(false)}
              className="absolute inset-0 bg-black/50 backdrop-blur-md"
            />
            
            {/* Content card */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              transition={{ type: "spring", duration: 0.5, bounce: 0.15 }}
              className="relative w-full max-w-xl bg-white rounded-[2rem] p-8 border border-black/5 shadow-[0_50px_100px_rgba(0,0,0,0.15)] z-10 text-left max-h-[80vh] flex flex-col overflow-hidden animate-fadeIn"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-5 border-b border-black/5 mb-6 shrink-0">
                <div>
                  <span className="text-[10px] font-black tracking-[0.2em] uppercase text-black/40">Legal Documentation</span>
                  <h3 className="text-2xl font-black tracking-tight text-black font-heading mt-1">Privacy Policy</h3>
                </div>
                <button 
                  onClick={() => setIsPrivacyOpen(false)}
                  className="w-10 h-10 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center cursor-pointer transition-colors border-none outline-none"
                  title="Close"
                >
                  <X size={16} className="text-black" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto pr-2 space-y-6 text-xs text-black/60 leading-relaxed font-sans scrollbar-thin">
                <p className="font-semibold text-black">Last updated: June 2026</p>
                <p>
                  At Urban Dash Inc. ("Urban Dash", "we", "us", or "our"), we protect your privacy as if it were our own. This Privacy Policy details how we handle the generation, storage, and synchronization of database records, tracking metrics, and localized information when you interact with our real-time service maps and provider networks.
                </p>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-black uppercase tracking-wider">1. Information We Collect</h4>
                  <p>To match customers with nearby providers, we process:</p>
                  <ul className="list-disc pl-5 space-y-1.5 font-medium">
                    <li><strong className="text-black">Account Information:</strong> Email addresses and credentials when you register an account.</li>
                    <li><strong className="text-black">Service Location:</strong> Street addresses and suburb areas (such as Scottsville) used to calculate distance to local providers.</li>
                    <li><strong className="text-black">Booking History:</strong> Messages between customers and providers, job statuses, invoices, and reviews.</li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-black uppercase tracking-wider">2. How Information is Used</h4>
                  <p>
                    Your data is used to connect customers with nearby service providers, support direct messaging and invoicing, and show active job updates on the map.
                  </p>
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-black uppercase tracking-wider">3. Security and Storage</h4>
                  <p>
                    Booking and account data are stored securely. We do not sell or share your location history or contact details with third-party advertisers.
                  </p>
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-black uppercase tracking-wider">4. User Rights and Controls</h4>
                  <p>
                    You can update your profile details, service area, and business availability directly from your account settings.
                  </p>
                </div>
              </div>

              {/* Footer Button */}
              <div className="pt-6 border-t border-black/5 mt-6 shrink-0">
                <button
                  onClick={() => setIsPrivacyOpen(false)}
                  className="w-full rounded-2xl bg-black h-12 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 transition-colors border-none cursor-pointer"
                >
                  I Understand
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Terms of Service Modal */}
      <AnimatePresence>
        {isTermsOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTermsOpen(false)}
              className="absolute inset-0 bg-black/50 backdrop-blur-md"
            />
            
            {/* Content card */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              transition={{ type: "spring", duration: 0.5, bounce: 0.15 }}
              className="relative w-full max-w-xl bg-white rounded-[2rem] p-8 border border-black/5 shadow-[0_50px_100px_rgba(0,0,0,0.15)] z-10 text-left max-h-[80vh] flex flex-col overflow-hidden animate-fadeIn"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-5 border-b border-black/5 mb-6 shrink-0">
                <div>
                  <span className="text-[10px] font-black tracking-[0.2em] uppercase text-black/40">Legal Documentation</span>
                  <h3 className="text-2xl font-black tracking-tight text-black font-heading mt-1">Terms of Service</h3>
                </div>
                <button 
                  onClick={() => setIsTermsOpen(false)}
                  className="w-10 h-10 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center cursor-pointer transition-colors border-none outline-none"
                  title="Close"
                >
                  <X size={16} className="text-black" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto pr-2 space-y-6 text-xs text-black/60 leading-relaxed font-sans scrollbar-thin">
                <p className="font-semibold text-black">Last updated: June 2026</p>
                <p>
                  Welcome to Urban Dash. By using our local service marketplace, map directory, and booking tools, you agree to these Terms of Service.
                </p>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-black uppercase tracking-wider">1. Account Security and Roles</h4>
                  <p>
                    When registering as a service provider or booking as a customer, you confirm that your contact information, pricing, and service details are accurate and up to date.
                  </p>
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-black uppercase tracking-wider">2. Bookings and Availability</h4>
                  <p>
                    Urban Dash connects local customers directly with independent service providers. Arrival estimates are approximate, and providers should keep their online availability status accurate.
                  </p>
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-black uppercase tracking-wider">3. Pricing and Invoices</h4>
                  <p>
                    Hourly rates shown on provider profiles apply to bookings unless otherwise agreed in writing. Invoices are issued by the provider after the job is completed and settled through your bookings view.
                  </p>
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-black uppercase tracking-wider">4. Acceptable Behavior</h4>
                  <p>
                    Abusive behavior, false listings, or harassment within customer-provider messages will result in account suspension or removal from the platform.
                  </p>
                </div>
              </div>

              {/* Footer Button */}
              <div className="pt-6 border-t border-black/5 mt-6 shrink-0">
                <button
                  onClick={() => setIsTermsOpen(false)}
                  className="w-full rounded-2xl bg-black h-12 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 transition-colors border-none cursor-pointer"
                >
                  Accept Terms
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Contact Us Modal (Users & Business Owners) */}
      <AnimatePresence>
        {isContactOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsContactOpen(false)}
              className="absolute inset-0 bg-black/50 backdrop-blur-md"
            />

            {/* Content card */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              transition={{ type: "spring", duration: 0.5, bounce: 0.15 }}
              className="relative w-full max-w-md bg-white rounded-[2rem] p-8 border border-black/5 shadow-[0_50px_100px_rgba(0,0,0,0.15)] z-10 text-left flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-black/5 mb-5 shrink-0">
                <div>
                  <span className="text-[10px] font-black tracking-[0.2em] uppercase text-black/40">
                    Get In Touch
                  </span>
                  <h3 className="text-2xl font-black tracking-tight text-black font-heading mt-1">
                    Contact Us
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsContactOpen(false)}
                  className="w-10 h-10 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center cursor-pointer transition-colors border-none outline-none"
                  title="Close"
                >
                  <X size={16} className="text-black" />
                </button>
              </div>

              {contactSuccess ? (
                <div className="py-6 flex flex-col items-center text-center space-y-4">
                  <div className="w-12 h-12 rounded-full bg-[#6450FF]/10 text-[#6450FF] flex items-center justify-center">
                    <CheckCircle2 size={24} />
                  </div>
                  <h4 className="text-lg font-black text-black font-heading">
                    Message Sent
                  </h4>
                  <p className="text-xs text-black/60 max-w-xs leading-relaxed">
                    Thanks for reaching out. We&apos;ll reply to <strong className="text-black">{contactEmail}</strong> as soon as possible.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsContactOpen(false)}
                    className="w-full rounded-2xl bg-black hover:bg-neutral-800 h-11 text-xs font-bold uppercase tracking-widest text-white transition-colors border-none cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={async (e: FormEvent) => {
                    e.preventDefault();
                    setContactError("");
                    const cleanName = sanitizeClientString(contactName.trim());
                    const cleanEmail = contactEmail.trim().toLowerCase();
                    const cleanMsg = sanitizeClientString(contactMessage.trim());

                    if (cleanName.length < 2) {
                      setContactError("Please enter your name.");
                      return;
                    }
                    if (!validateClientEmail(cleanEmail)) {
                      setContactError("Please enter a valid email address.");
                      return;
                    }
                    if (cleanMsg.length < 5) {
                      setContactError("Please write a brief message (at least 5 characters).");
                      return;
                    }

                    setIsContactSubmitting(true);
                    try {
                      await saveContactInquiryToFirestore({
                        senderRole: "user",
                        name: cleanName,
                        email: cleanEmail,
                        topic: "General Inquiry",
                        message: cleanMsg
                      });
                      setContactSuccess(true);
                    } catch {
                      setContactError("Could not send right now. Please email urbandashapp@gmail.com directly.");
                    } finally {
                      setIsContactSubmitting(false);
                    }
                  }}
                  className="space-y-3.5 text-xs"
                >
                  <div className="relative">
                    <User className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                    <input
                      required
                      type="text"
                      maxLength={100}
                      placeholder="Your Name or Business Name"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      className="w-full text-xs pl-10 pr-4 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                    />
                  </div>

                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3.5 text-black/35" size={14} />
                    <input
                      required
                      type="email"
                      maxLength={128}
                      placeholder="Your Email Address"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="w-full text-xs pl-10 pr-4 py-3 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black"
                    />
                  </div>

                  <div>
                    <textarea
                      required
                      rows={4}
                      maxLength={2000}
                      placeholder="Write your message here..."
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      className="w-full text-xs p-3.5 bg-neutral-50 border border-black/10 rounded-xl focus:bg-white focus:outline-none focus:border-black transition-colors font-semibold text-black resize-none"
                    />
                  </div>

                  {contactError && (
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{contactError}</span>
                    </div>
                  )}

                  <div className="pt-1 flex flex-col gap-3">
                    <button
                      type="submit"
                      disabled={isContactSubmitting}
                      className="w-full rounded-2xl bg-black h-11 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 disabled:opacity-60 transition-colors border-none cursor-pointer"
                    >
                      {isContactSubmitting ? "Sending..." : "Send Message"}
                    </button>
                    <p className="text-[11px] text-center text-black/50 font-medium">
                      Or email us at{" "}
                      <a
                        href="mailto:urbandashapp@gmail.com"
                        className="text-black font-bold hover:underline"
                      >
                        urbandashapp@gmail.com
                      </a>
                    </p>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Admin Provider Approval Modal (Admin Email Only) */}
      <AnimatePresence>
        {isAdminReviewOpen && isAdminUser && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAdminReviewOpen(false)}
              className="absolute inset-0 bg-black/55 backdrop-blur-md"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              className="relative w-full max-w-2xl bg-white rounded-[2rem] p-7 border border-black/10 shadow-[0_40px_100px_-20px_rgba(0,0,0,0.25)] z-10 text-left max-h-[82vh] flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between pb-4 border-b border-black/8 mb-4 shrink-0">
                <div>
                  <span className="text-[11px] font-semibold text-black/45 block mb-0.5">Admin Verification Queue</span>
                  <h2 className="text-xl font-bold tracking-tight text-black font-heading">Provider Approvals</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAdminReviewOpen(false)}
                  className="p-2 rounded-full hover:bg-black/5 text-black/40 hover:text-black cursor-pointer border-none bg-transparent"
                >
                  <X size={18} />
                </button>
              </div>

              {adminActionNotice && (
                <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 shrink-0">
                  {adminActionNotice}
                </div>
              )}

              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {isAdminLoading ? (
                  <p className="text-xs text-black/50 py-10 text-center font-medium">Loading registered providers...</p>
                ) : adminProviders.length === 0 ? (
                  <p className="text-xs text-black/50 py-10 text-center font-medium">No registered providers found.</p>
                ) : (
                  adminProviders.map((prov) => (
                    <div
                      key={prov.id}
                      className="p-4 rounded-2xl border border-black/8 bg-neutral-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-black truncate">{prov.name}</span>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                              prov.approvalStatus === "pending"
                                ? "bg-amber-100 text-amber-800"
                                : prov.approvalStatus === "rejected"
                                  ? "bg-red-100 text-red-700"
                                  : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {prov.approvalStatus || "approved"}
                          </span>
                        </div>
                        <p className="text-[11px] text-black/60 font-medium mt-0.5 capitalize">
                          {prov.category} • {prov.priceHour > 0 ? `$${prov.priceHour}/hr` : "Price set per job"} • {prov.ownerName || "Owner"} ({prov.email || "No email"})
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAdminApproval(prov.id, "approved")}
                          className="px-3 py-1.5 rounded-xl bg-black text-white text-[11px] font-bold uppercase tracking-wider hover:bg-neutral-800 cursor-pointer border-none"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdminApproval(prov.id, "rejected")}
                          className="px-3 py-1.5 rounded-xl border border-red-200 text-red-600 text-[11px] font-bold uppercase tracking-wider hover:bg-red-50 cursor-pointer bg-white"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
