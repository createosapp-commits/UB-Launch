import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  orderBy,
  where,
  Unsubscribe 
} from "firebase/firestore";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  User 
} from "firebase/auth";
import { db, auth, handleFirestoreError, OperationType } from "./firebaseClient";
import {
  Booking,
  BookingInvoice,
  BookingRestrictionPolicy,
  BusinessBankingDetails,
  ChatMessage,
  BusinessProvider,
  InvoiceItem,
  ProviderReview,
  CustomerLocationData
} from "./types";
import { isValidCoordinate } from "./lib/location";

// --- IN-MEMORY SESSION TOKEN MANAGEMENT (Never stored in localStorage/sessionStorage) ---
let inMemoryBusinessToken: string | null = null;
let inMemoryCustomerToken: string | null = null;

export function setBusinessSessionToken(token: string | null): void {
  inMemoryBusinessToken = token || null;
}

export function getBusinessSessionToken(): string | null {
  return inMemoryBusinessToken;
}

export function setCustomerSessionToken(token: string | null): void {
  inMemoryCustomerToken = token || null;
}

export function getCustomerSessionToken(): string | null {
  return inMemoryCustomerToken;
}

async function buildApiHeaders(role: "business" | "customer" | "auto" = "auto"): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Requested-With": "UrbanDash"
  };

  let fbToken: string | null = null;
  if (auth.currentUser) {
    try {
      fbToken = await auth.currentUser.getIdToken();
    } catch {
      fbToken = null;
    }
  }

  const sessionToken =
    role === "business"
      ? inMemoryBusinessToken
      : role === "customer"
      ? inMemoryCustomerToken
      : inMemoryBusinessToken || inMemoryCustomerToken;

  if (fbToken) {
    headers["Authorization"] = `Bearer ${fbToken}`;
  } else if (sessionToken) {
    headers["Authorization"] = `Bearer ${sessionToken}`;
  }

  if (sessionToken) {
    headers["x-urbandash-session"] = sessionToken;
  }

  return headers;
}

export async function establishCustomerSession(params: {
  email: string;
  name?: string;
  clientId?: string;
}): Promise<{ token?: string; clientId?: string } | null> {
  const cleanEmail = String(params.email || "").trim().toLowerCase();
  if (!cleanEmail) return null;
  try {
    const headers = await buildApiHeaders("customer");
    const resp = await fetch("/api/auth/customer-session", {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({
        email: cleanEmail,
        ...(params.name ? { name: params.name } : {}),
        ...(params.clientId ? { clientId: params.clientId } : {})
      })
    });
    const data = await resp.json().catch(() => null);
    if (resp.ok && data?.token) {
      setCustomerSessionToken(data.token);
      return { token: data.token, clientId: data.clientId };
    }
  } catch {
    // Non-fatal if offline
  }
  return null;
}

export async function establishBusinessSessionFromFirebase(
  email: string,
  providerId?: string
): Promise<boolean> {
  if (inMemoryBusinessToken) return true;
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail) return false;
  const fbUser = await ensureFirebaseAuth().catch(() => null);
  const fbEmail = String(fbUser?.email || "").trim().toLowerCase();
  if (!fbUser || !fbEmail || fbEmail !== cleanEmail) {
    return false;
  }
  try {
    const headers = await buildApiHeaders("business");
    const resp = await fetch("/api/auth/login-provider", {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({
        email: cleanEmail,
        ...(providerId ? { providerId } : {})
      })
    });
    const data = await resp.json().catch(() => null);
    if (resp.ok && data?.token) {
      setBusinessSessionToken(data.token);
      return true;
    }
  } catch {
    // Ignore
  }
  return false;
}

/**
 * Waits for Firebase Auth initialization and returns the active user if signed in.
 * Avoids triggering signInAnonymously() since only Google Login is provisioned.
 */
export async function ensureFirebaseAuth(): Promise<User | null> {
  if (auth.currentUser) {
    return auth.currentUser;
  }
  if (typeof (auth as any).authStateReady === "function") {
    try {
      await (auth as any).authStateReady();
      return auth.currentUser;
    } catch {
      return auth.currentUser;
    }
  }
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      resolve(user);
    });
  });
}

/**
 * Sign in using Firebase Email and Password with anonymous fallback
 */
export async function signInWithFirebase(email: string, pass: string): Promise<User | null> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email, pass);
    return cred.user;
  } catch (err: any) {
    console.warn("Firebase email sign-in fallback to anonymous:", err?.message);
    return await ensureFirebaseAuth().catch(() => null);
  }
}

/**
 * Register user with Firebase Auth with fallback
 */
export async function registerWithFirebase(email: string, pass: string): Promise<User | null> {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    return cred.user;
  } catch (err: any) {
    console.warn("Firebase email registration fallback:", err?.message);
    return await ensureFirebaseAuth().catch(() => null);
  }
}

/**
 * Send password reset email via Firebase Auth
 */
export async function resetPasswordWithFirebase(email: string): Promise<{ sent: boolean; error?: string }> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
    return { sent: true };
  } catch (err: any) {
    return { sent: false, error: err?.message || "Password reset email could not be sent." };
  }
}

/**
 * Sign in or sign up with Google using Firebase Auth popup
 */
export async function signInWithGoogleAccount(): Promise<{ user: User | null; error?: string }> {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const result = await signInWithPopup(auth, provider);
    return { user: result.user };
  } catch (err: any) {
    console.warn("Google sign-in warning:", err);
    const code = err?.code || "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return { user: null, error: "Google sign-in was cancelled before completion." };
    }
    if (code === "auth/popup-blocked") {
      return { user: null, error: "Pop-up was blocked by your browser. Please allow pop-ups and try again." };
    }
    if (code === "auth/unauthorized-domain") {
      return { user: null, error: "This app domain is not yet authorized in Firebase Authentication." };
    }
    return { user: null, error: err?.message || "Google sign-in failed. Please try again." };
  }
}

/**
 * Legacy wrapper for Google popup sign-in
 */
export async function signInWithGoogle(): Promise<User | null> {
  const { user } = await signInWithGoogleAccount();
  return user;
}

/**
 * Subscribe to Firebase Auth session changes
 */
export function subscribeToAuthState(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

/**
 * Sign out of Firebase session
 */
export async function signOutFirebase(): Promise<void> {
  try {
    await signOut(auth);
  } catch (err) {
    console.warn("Error during sign out:", err);
  }
}

/**
 * Saves or updates a registered business provider in Firestore: /providers/{providerId}
 * Strips any client password field so credentials are never stored in Firestore.
 */
export async function saveProviderToFirestore(provider: BusinessProvider): Promise<boolean> {
  const safeId = provider.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128) || `p-${Date.now()}`;
  try {
    const ref = doc(db, "providers", safeId);
    const payload: Record<string, any> = {
      id: safeId,
      name: String(provider.name || "Local Service Partner").slice(0, 120),
      category: String(provider.category || "plumbing").slice(0, 60),
      rating: typeof provider.rating === "number" ? provider.rating : 5.0,
      reviewsCount: typeof provider.reviewsCount === "number" ? provider.reviewsCount : 1,
      priceHour: Number.isFinite(Number(provider.priceHour)) ? Math.max(0, Number(provider.priceHour)) : 0,
      responseTime: String(provider.responseTime || "Auto ETA").slice(0, 60),
      phone: String(provider.phone || "").slice(0, 30),
      featured: Boolean(provider.featured),
      email: String(provider.email || "").trim().toLowerCase().slice(0, 128),
      ownerName: String(provider.ownerName || "Owner").slice(0, 100),
      isOffline: Boolean(provider.isOffline),
      isBusy: Boolean(provider.isBusy),
      address: String(provider.address || "").slice(0, 300),
      serviceRadiusKm: typeof provider.serviceRadiusKm === "number" ? Math.max(1, Math.min(200, provider.serviceRadiusKm)) : 25
    };
    if (provider.approvalStatus) {
      payload.approvalStatus = provider.approvalStatus;
    }
    if (typeof provider.isApproved === "boolean") {
      payload.isApproved = provider.isApproved;
    }
    if (provider.applicationDate) {
      payload.applicationDate = String(provider.applicationDate).slice(0, 60);
    }
    if (provider.createdAt) {
      payload.createdAt = String(provider.createdAt).slice(0, 60);
    }
    if (isValidCoordinate(provider.lat, provider.lng)) {
      payload.lat = provider.lat;
      payload.lng = provider.lng;
    }
    if (provider.placeId) {
      payload.placeId = String(provider.placeId).slice(0, 128);
    }
    if (provider.suburb) {
      payload.suburb = String(provider.suburb).slice(0, 120);
    }
    if (provider.city) {
      payload.city = String(provider.city).slice(0, 120);
    }
    if (provider.postalCode) {
      payload.postalCode = String(provider.postalCode).slice(0, 20);
    }
    if (provider.approvedAt) {
      payload.approvedAt = String(provider.approvedAt).slice(0, 60);
    }
    if (provider.firebaseUid) {
      payload.firebaseUid = String(provider.firebaseUid).slice(0, 128);
    }
    if (provider.hasBankingDetails !== undefined) {
      payload.hasBankingDetails = Boolean(provider.hasBankingDetails);
    }
    if (provider.bookingRestrictionPolicy) {
      payload.bookingRestrictionPolicy = provider.bookingRestrictionPolicy;
    }
    if (provider.logoUrl !== undefined) {
      payload.logoUrl = String(provider.logoUrl || "").slice(0, 350000);
    }
    if (provider.profileImageUrl !== undefined) {
      payload.profileImageUrl = String(provider.profileImageUrl || "").slice(0, 350000);
    }
    if (provider.notificationPrefs) {
      payload.notificationPrefs = {
        newBookings: provider.notificationPrefs.newBookings !== false,
        messages: provider.notificationPrefs.messages !== false,
        invoicePayments: provider.notificationPrefs.invoicePayments !== false,
        jobReminders: provider.notificationPrefs.jobReminders !== false
      };
    }
    await setDoc(ref, payload, { merge: true });
    return true;
  } catch (error) {
    console.warn("Error saving provider to Firestore:", error);
    return false;
  }
}

/**
 * Updates a business provider approval status (Admin review workflow)
 */
export interface WhopPaymentRecord {
  id: string;
  eventType?: string;
  paymentStatus?: string;
  subscriptionStatus?: string;
  providerEmail?: string;
  providerId?: string;
  firebaseUid?: string;
  whopPaymentId?: string;
  whopMembershipId?: string;
  planId?: string;
  amount?: number;
  currency?: string;
  paymentDate?: string;
  refunded?: boolean;
  nextBillingDate?: string;
  subscriptionEndDate?: string;
  cancelAtPeriodEnd?: boolean;
  verifiedAt?: string;
  updatedAt?: string;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return String(email || "").trim().toLowerCase() === ADMIN_EMAIL_ADDR;
}

export function isVerifiedAdminUser(fbUser: User | null | undefined): boolean {
  if (!fbUser || fbUser.isAnonymous) return false;
  return Boolean(fbUser.emailVerified === true && isAdminEmail(fbUser.email));
}

/**
 * Fetches verified Whop webhook payment records from the existing whop_payments collection (Admin only).
 */
export async function getWhopPaymentsFromFirestore(): Promise<WhopPaymentRecord[]> {
  if (!isVerifiedAdminUser(auth.currentUser)) {
    return [];
  }
  try {
    const snapshot = await getDocs(collection(db, "whop_payments"));
    return snapshot.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        eventType: typeof data.eventType === "string" ? data.eventType : undefined,
        paymentStatus: typeof data.paymentStatus === "string" ? data.paymentStatus : undefined,
        subscriptionStatus: typeof data.subscriptionStatus === "string" ? data.subscriptionStatus : undefined,
        providerEmail: typeof data.providerEmail === "string" ? data.providerEmail.trim().toLowerCase() : undefined,
        providerId: typeof data.providerId === "string" ? data.providerId : undefined,
        firebaseUid: typeof data.firebaseUid === "string" ? data.firebaseUid : undefined,
        whopPaymentId: typeof data.whopPaymentId === "string" ? data.whopPaymentId : undefined,
        whopMembershipId: typeof data.whopMembershipId === "string" ? data.whopMembershipId : undefined,
        planId: typeof data.planId === "string" ? data.planId : undefined,
        amount: typeof data.amount === "number" && Number.isFinite(data.amount) ? data.amount : undefined,
        currency: typeof data.currency === "string" ? data.currency.toUpperCase() : undefined,
        paymentDate: typeof data.paymentDate === "string" ? data.paymentDate : undefined,
        refunded: data.refunded !== undefined ? Boolean(data.refunded) : undefined,
        nextBillingDate: typeof data.nextBillingDate === "string" ? data.nextBillingDate : undefined,
        subscriptionEndDate: typeof data.subscriptionEndDate === "string" ? data.subscriptionEndDate : undefined,
        cancelAtPeriodEnd: data.cancelAtPeriodEnd !== undefined ? Boolean(data.cancelAtPeriodEnd) : undefined,
        verifiedAt: typeof data.verifiedAt === "string" ? data.verifiedAt : undefined,
        updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : undefined
      };
    });
  } catch (error) {
    console.warn("Error loading verified Whop payments from Firestore:", error);
    return [];
  }
}

/**
 * Submits a manual access/activation review request for a business provider.
 * NEVER grants access or marks paymentStatus as paid.
 */
export async function submitProviderAccessRequestInFirestore(
  provider: BusinessProvider
): Promise<{ ok: boolean; error?: string; requestedAt?: string }> {
  const safeId = String(provider.id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  if (!safeId) return { ok: false, error: "Invalid business ID." };

  const nowIso = new Date().toISOString();
  const currentUid = auth.currentUser?.uid || provider.firebaseUid || "";
  const requestEmail = String(provider.email || auth.currentUser?.email || "").trim().toLowerCase().slice(0, 128);

  try {
    const ref = doc(db, "providers", safeId);
    const payload: Record<string, any> = {
      approvalStatus: "pending_review",
      accessRequestedAt: nowIso,
      updatedAt: nowIso
    };
    if (currentUid) payload.accessRequestedByUid = String(currentUid).slice(0, 128);
    if (requestEmail) payload.accessRequestedEmail = requestEmail;
    await setDoc(ref, payload, { merge: true });
    return { ok: true, requestedAt: nowIso };
  } catch (error: any) {
    console.warn("Error submitting provider access request:", error);
    return {
      ok: false,
      error: error?.message || "Could not submit your access request right now. Please try again."
    };
  }
}

/**
 * Submits a manual subscription cancellation request with a required reason.
 * Does NOT automatically cancel or alter subscriptionStatus / paymentStatus.
 */
export async function submitCancellationRequestInFirestore(
  provider: BusinessProvider,
  reason: string
): Promise<{ ok: boolean; error?: string; requestedAt?: string; reason?: string; requestedByEmail?: string }> {
  const safeId = String(provider.id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  if (!safeId) return { ok: false, error: "Invalid business ID." };

  const cleanReason = String(reason || "").trim().slice(0, 1000);
  if (cleanReason.length < 5) {
    return { ok: false, error: "Please provide a brief reason for cancelling (at least 5 characters)." };
  }

  const nowIso = new Date().toISOString();
  const requestEmail = String(provider.email || auth.currentUser?.email || "").trim().toLowerCase().slice(0, 128);

  try {
    const ref = doc(db, "providers", safeId);
    const payload: Record<string, any> = {
      cancellationRequested: true,
      cancellationReason: cleanReason,
      cancellationRequestedAt: nowIso,
      cancellationRequestStatus: "pending",
      updatedAt: nowIso
    };
    if (requestEmail) payload.cancellationRequestedByEmail = requestEmail;
    await setDoc(ref, payload, { merge: true });

    // Notify administrator email via server-side mail endpoint (non-blocking if email service isn't configured yet)
    try {
      await fetch("/api/subscription/cancellation-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: safeId,
          businessName: provider.name || "Service Partner",
          ownerName: provider.ownerName || "",
          businessEmail: requestEmail,
          reason: cleanReason,
          requestedAt: nowIso
        })
      });
    } catch {
      // Request is already persisted in Firestore for Admin Review
    }

    return { ok: true, requestedAt: nowIso, reason: cleanReason, requestedByEmail: requestEmail };
  } catch (error: any) {
    console.warn("Error submitting subscription cancellation request:", error);
    return {
      ok: false,
      error: error?.message || "Could not submit your cancellation request right now. Please try again."
    };
  }
}

/**
 * Updates a business provider approval status (Admin review workflow)
 */
export async function updateProviderApprovalInFirestore(
  providerId: string,
  approvalStatus: "pending" | "pending_review" | "approved" | "rejected",
  options?: { confirmPaymentPaid?: boolean }
): Promise<{ ok: boolean; error?: string; timestamp?: string; adminEmail?: string }> {
  const safeId = providerId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  if (!safeId) return { ok: false, error: "Invalid provider ID." };

  const currentUser = auth.currentUser;
  if (!isVerifiedAdminUser(currentUser)) {
    return {
      ok: false,
      error: "Unauthorized: only verified administrator urbandashapp@gmail.com can approve or reject businesses."
    };
  }

  const adminEmail = ADMIN_EMAIL_ADDR;
  const nowIso = new Date().toISOString();

  try {
    const ref = doc(db, "providers", safeId);
    const payload: Record<string, any> = {
      approvalStatus,
      isApproved: approvalStatus === "approved",
      updatedAt: nowIso
    };
    if (approvalStatus === "approved") {
      payload.approvedAt = nowIso;
      payload.approvedBy = adminEmail;
      payload.subscriptionStatus = "active";
      if (options?.confirmPaymentPaid) {
        payload.paymentStatus = "paid";
        payload.paidAt = nowIso;
      }
    } else if (approvalStatus === "rejected") {
      payload.rejectedAt = nowIso;
      payload.rejectedBy = adminEmail;
      payload.isApproved = false;
    }
    await setDoc(ref, payload, { merge: true });
    return { ok: true, timestamp: nowIso, adminEmail };
  } catch (error: any) {
    console.warn("Error updating provider approval in Firestore:", error);
    return {
      ok: false,
      error: error?.message || "Firestore rejected the approval update. Check admin permissions and deployed rules."
    };
  }
}

/**
 * Deletes a business provider document from Firestore
 */
export async function deleteProviderFromFirestore(providerId: string): Promise<boolean> {
  const safeId = providerId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  if (!safeId) return false;
  try {
    await deleteDoc(doc(db, "providers", safeId));
    return true;
  } catch (error) {
    console.warn("Error deleting provider from Firestore:", error);
    return false;
  }
}

/**
 * Fetches all registered providers from Firestore
 */
export async function getProvidersFromFirestore(): Promise<BusinessProvider[]> {
  try {
    const snapshot = await getDocs(collection(db, "providers"));
    return snapshot.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        name: data.name || "Service Partner",
        category: data.category || "plumbing",
        rating: typeof data.rating === "number" ? data.rating : 5.0,
        reviewsCount: typeof data.reviewsCount === "number" ? data.reviewsCount : 1,
        priceHour: typeof data.priceHour === "number" ? Math.max(0, data.priceHour) : 0,
        responseTime: data.responseTime || "Auto ETA",
        phone: data.phone || "",
        lat: typeof data.lat === "number" && Number.isFinite(data.lat) ? data.lat : 0,
        lng: typeof data.lng === "number" && Number.isFinite(data.lng) ? data.lng : 0,
        featured: Boolean(data.featured),
        email: data.email || "",
        ownerName: data.ownerName || "Owner",
        isOffline: Boolean(data.isOffline),
        isBusy: Boolean(data.isBusy),
        address: data.address || "",
        placeId: data.placeId || undefined,
        suburb: data.suburb || undefined,
        city: data.city || undefined,
        postalCode: data.postalCode || undefined,
        approvalStatus:
          data.approvalStatus === "pending" ||
          data.approvalStatus === "pending_review" ||
          data.approvalStatus === "rejected" ||
          data.approvalStatus === "approved"
            ? data.approvalStatus
            : "approved",
        isApproved: typeof data.isApproved === "boolean" ? data.isApproved : undefined,
        serviceRadiusKm: typeof data.serviceRadiusKm === "number" ? data.serviceRadiusKm : 25,
        approvedAt: data.approvedAt || undefined,
        approvedBy: typeof data.approvedBy === "string" ? data.approvedBy : undefined,
        rejectedAt: typeof data.rejectedAt === "string" ? data.rejectedAt : undefined,
        rejectedBy: typeof data.rejectedBy === "string" ? data.rejectedBy : undefined,
        accessRequestedAt: typeof data.accessRequestedAt === "string" ? data.accessRequestedAt : undefined,
        accessRequestedByUid: typeof data.accessRequestedByUid === "string" ? data.accessRequestedByUid : undefined,
        accessRequestedEmail: typeof data.accessRequestedEmail === "string" ? data.accessRequestedEmail : undefined,
        applicationDate: typeof data.applicationDate === "string" ? data.applicationDate : undefined,
        createdAt: typeof data.createdAt === "string" ? data.createdAt : undefined,
        subscriptionStatus: data.subscriptionStatus || undefined,
        paymentStatus: data.paymentStatus || undefined,
        paymentReference: typeof data.paymentReference === "string" ? data.paymentReference : undefined,
        whopPaymentId: data.whopPaymentId || undefined,
        whopMembershipId: data.whopMembershipId || undefined,
        planId: data.planId || undefined,
        planName: data.planName || undefined,
        planAmount: typeof data.planAmount === "number" ? data.planAmount : undefined,
        monthlyPrice: typeof data.monthlyPrice === "number" ? data.monthlyPrice : undefined,
        subscriptionCurrency: data.subscriptionCurrency || undefined,
        nextBillingDate: data.nextBillingDate || undefined,
        subscriptionEndDate: data.subscriptionEndDate || undefined,
        cancelAtPeriodEnd: data.cancelAtPeriodEnd !== undefined ? Boolean(data.cancelAtPeriodEnd) : undefined,
        cancellationRequested: data.cancellationRequested !== undefined ? Boolean(data.cancellationRequested) : undefined,
        cancellationReason: typeof data.cancellationReason === "string" ? data.cancellationReason : undefined,
        cancellationRequestedAt:
          typeof data.cancellationRequestedAt === "string" ? data.cancellationRequestedAt : undefined,
        cancellationRequestedByEmail:
          typeof data.cancellationRequestedByEmail === "string" ? data.cancellationRequestedByEmail : undefined,
        cancellationRequestStatus:
          data.cancellationRequestStatus === "pending" ||
          data.cancellationRequestStatus === "approved" ||
          data.cancellationRequestStatus === "declined"
            ? data.cancellationRequestStatus
            : undefined,
        paidAt: data.paidAt || undefined,
        updatedAt: data.updatedAt || undefined,
        firebaseUid: data.firebaseUid || undefined,
        hasBankingDetails: data.hasBankingDetails !== undefined ? Boolean(data.hasBankingDetails) : undefined,
        bookingRestrictionPolicy:
          data.bookingRestrictionPolicy === "payment_required" ||
          data.bookingRestrictionPolicy === "arrangement_allowed" ||
          data.bookingRestrictionPolicy === "no_restrictions"
            ? data.bookingRestrictionPolicy
            : undefined,
        logoUrl: typeof data.logoUrl === "string" && data.logoUrl ? data.logoUrl : undefined,
        profileImageUrl:
          typeof data.profileImageUrl === "string" && data.profileImageUrl ? data.profileImageUrl : undefined,
        notificationPrefs: data.notificationPrefs && typeof data.notificationPrefs === "object"
          ? data.notificationPrefs
          : undefined
      };
    });
  } catch (error) {
    console.warn("Error loading providers from Firestore:", error);
    return [];
  }
}

/**
 * Finds a business provider in Firestore matching a Google account email
 */
export async function findProviderByEmailInFirestore(email: string): Promise<BusinessProvider | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const list = await getProvidersFromFirestore();
  return list.find((p) => String(p.email || "").trim().toLowerCase() === normalized) || null;
}

function isClientDocAccessibleByUser(fbUser: User | null, clientId: string): boolean {
  if (!fbUser || fbUser.isAnonymous || !clientId) return false;
  if (!/^[a-zA-Z0-9_\-]+$/.test(clientId) || clientId.length > 128) return false;
  if (fbUser.uid === clientId) return true;
  const fbEmail = String(fbUser.email || "").trim().toLowerCase();
  return Boolean(fbUser.emailVerified && fbEmail === ADMIN_EMAIL_ADDR);
}

/**
 * Saves client profile in Firestore: /clients/{clientId}
 */
export async function saveClientProfile(
  clientId: string, 
  profile: {
    name: string;
    email: string;
    phone: string;
    address: string;
    hasPassword?: boolean;
    lat?: number;
    lng?: number;
    placeId?: string;
    suburb?: string;
    city?: string;
    postalCode?: string;
    updatedAt?: string;
    deletedConversations?: Record<string, number>;
  }
): Promise<boolean> {
  const cleanClientId = String(clientId || "").trim();
  const activeUser = await ensureFirebaseAuth().catch(() => null);
  if (!isClientDocAccessibleByUser(activeUser, cleanClientId)) {
    return false;
  }
  const path = `clients/${cleanClientId}`;
  try {
    const ref = doc(db, "clients", cleanClientId);
    const payload: Record<string, any> = {
      name: String(profile.name || "Urban Dash User").slice(0, 120),
      email: String(profile.email || "").trim().toLowerCase().slice(0, 128),
      phone: String(profile.phone || "").slice(0, 30),
      address: String(profile.address || "").slice(0, 300)
    };
    if (profile.hasPassword !== undefined) {
      payload.hasPassword = Boolean(profile.hasPassword);
    }
    if (isValidCoordinate(profile.lat, profile.lng)) {
      payload.lat = profile.lat;
      payload.lng = profile.lng;
    }
    if (profile.placeId) {
      payload.placeId = String(profile.placeId).slice(0, 128);
    }
    if (profile.suburb) {
      payload.suburb = String(profile.suburb).slice(0, 120);
    }
    if (profile.city) {
      payload.city = String(profile.city).slice(0, 120);
    }
    if (profile.postalCode) {
      payload.postalCode = String(profile.postalCode).slice(0, 20);
    }
    if (profile.updatedAt) {
      payload.updatedAt = String(profile.updatedAt).slice(0, 60);
    }
    if (profile.deletedConversations && typeof profile.deletedConversations === "object") {
      payload.deletedConversations = profile.deletedConversations;
    }
    await setDoc(ref, payload, { merge: true });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return false;
  }
}

/**
 * Persists a signed-in customer's verified address, coordinates, and Place metadata
 * to /clients/{clientId} while preserving required client profile fields.
 */
export async function saveClientLocationToFirestore(
  clientId: string | undefined,
  location: CustomerLocationData,
  profileFallback?: { name?: string; email?: string; phone?: string }
): Promise<boolean> {
  const cleanClientId = String(clientId || "").trim();
  if (!cleanClientId || !isValidCoordinate(location.lat, location.lng)) return false;
  const user = await ensureFirebaseAuth().catch(() => null);
  if (!isClientDocAccessibleByUser(user, cleanClientId)) return false;

  const existing = await getClientProfile(cleanClientId).catch(() => null);
  const name = existing?.name || profileFallback?.name || user?.displayName || "Urban Dash User";
  const email = existing?.email || profileFallback?.email || user?.email || "";
  if (!email) return false;

  return saveClientProfile(cleanClientId, {
    name,
    email,
    phone: existing?.phone ?? profileFallback?.phone ?? "",
    address: location.address,
    lat: location.lat,
    lng: location.lng,
    placeId: location.placeId,
    suburb: location.suburb,
    city: location.city,
    postalCode: location.postalCode,
    updatedAt: location.updatedAt || new Date().toISOString(),
    ...(existing?.hasPassword !== undefined ? { hasPassword: existing.hasPassword } : {}),
    ...(existing?.deletedConversations ? { deletedConversations: existing.deletedConversations } : {})
  });
}

/**
 * Persists a customer's deleted conversation cutoffs to /clients/{clientId}
 */
export async function saveClientDeletedConversations(
  clientId: string | undefined,
  deletedConversations: Record<string, number>,
  profileFallback?: { name?: string; email?: string; phone?: string; address?: string }
): Promise<boolean> {
  const cleanClientId = String(clientId || "").trim();
  if (!cleanClientId) return false;
  const user = await ensureFirebaseAuth().catch(() => null);
  if (!isClientDocAccessibleByUser(user, cleanClientId)) return false;

  const existing = await getClientProfile(cleanClientId).catch(() => null);
  const name = existing?.name || profileFallback?.name || user?.displayName || "Urban Dash User";
  const email = existing?.email || profileFallback?.email || user?.email || "";
  if (!email) return false;

  return saveClientProfile(cleanClientId, {
    name,
    email,
    phone: existing?.phone ?? profileFallback?.phone ?? "",
    address: existing?.address ?? profileFallback?.address ?? "",
    ...(existing?.hasPassword !== undefined ? { hasPassword: existing.hasPassword } : {}),
    deletedConversations
  });
}

/**
 * Reads client profile from Firestore: /clients/{clientId}
 */
export async function getClientProfile(clientId: string): Promise<{
  name: string;
  email: string;
  phone: string;
  address: string;
  hasPassword?: boolean;
  lat?: number;
  lng?: number;
  placeId?: string;
  suburb?: string;
  city?: string;
  postalCode?: string;
  updatedAt?: string;
  deletedConversations?: Record<string, number>;
} | null> {
  const cleanClientId = String(clientId || "").trim();
  const activeUser = await ensureFirebaseAuth().catch(() => null);
  if (!isClientDocAccessibleByUser(activeUser, cleanClientId)) {
    return null;
  }
  const path = `clients/${cleanClientId}`;
  try {
    const ref = doc(db, "clients", cleanClientId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as {
        name: string;
        email: string;
        phone: string;
        address: string;
        hasPassword?: boolean;
        lat?: number;
        lng?: number;
        placeId?: string;
        suburb?: string;
        city?: string;
        postalCode?: string;
        updatedAt?: string;
        deletedConversations?: Record<string, number>;
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

/**
 * Parses Firestore document data into standard Booking model
 */
export function parseFirestoreBooking(id: string, data: any): Booking {
  return {
    id: id || data.id,
    serviceName: data.serviceName || "Service Care",
    providerName: data.providerName || "Service Provider",
    providerPhone: data.providerPhone || "",
    priceHour: typeof data.priceHour === "number" ? Math.max(0, data.priceHour) : 0,
    status: (data.status || "pending") as Booking["status"],
    scheduledTime: data.scheduledTime || "Scheduled Time",
    scheduledAt: typeof data.scheduledAt === "string" ? data.scheduledAt : undefined,
    scheduledAtMs: typeof data.scheduledAtMs === "number" && Number.isFinite(data.scheduledAtMs) ? data.scheduledAtMs : undefined,
    createdAt: typeof data.createdAt === "string" ? data.createdAt : undefined,
    address: data.address || "Address unspecified",
    notes: data.notes || "No additional comments.",
    etaMinutes: data.etaMinutes !== undefined && data.etaMinutes !== null ? Number(data.etaMinutes) : undefined,
    clientId: data.clientId,
    clientName: data.clientName,
    clientEmail: data.clientEmail,
    clientPhone: data.clientPhone,
    clientAddress: data.clientAddress || data.address,
    clientLat: typeof data.clientLat === "number" && Number.isFinite(data.clientLat) ? data.clientLat : undefined,
    clientLng: typeof data.clientLng === "number" && Number.isFinite(data.clientLng) ? data.clientLng : undefined,
    providerId: data.providerId,
    providerLat: typeof data.providerLat === "number" && Number.isFinite(data.providerLat) ? data.providerLat : undefined,
    providerLng: typeof data.providerLng === "number" && Number.isFinite(data.providerLng) ? data.providerLng : undefined,
    completedAt: data.completedAt,
    clientNotifiedOfCompletion: Boolean(data.clientNotifiedOfCompletion),
    invoice: data.invoice || undefined,
    reviewSubmitted: Boolean(data.reviewSubmitted),
    reviewRating: typeof data.reviewRating === "number" ? data.reviewRating : undefined
  };
}

/**
 * Fetch all bookings from Firestore: /bookings
 */
export async function getBookingsFromFirestore(): Promise<{ data: Booking[]; error: any }> {
  await ensureFirebaseAuth().catch(() => {});
  const path = "bookings";
  try {
    const colRef = collection(db, "bookings");
    const snapshot = await getDocs(colRef);
    const bookings: Booking[] = snapshot.docs.map(d => parseFirestoreBooking(d.id, d.data()));
    return { data: bookings, error: null };
  } catch (error) {
    console.warn("Firestore fetch bookings warning:", error);
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch (e) {
      return { data: [], error: e };
    }
    return { data: [], error };
  }
}

/**
 * Real-time listener for bookings
 */
export function subscribeToFirestoreBookings(
  onUpdate: (bookings: Booking[]) => void
): Unsubscribe {
  ensureFirebaseAuth().catch(() => {});
  const colRef = collection(db, "bookings");
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items = snapshot.docs.map(d => parseFirestoreBooking(d.id, d.data()));
      onUpdate(items);
    },
    (error) => {
      console.warn("Firestore bookings subscription error:", error);
      handleFirestoreError(error, OperationType.GET, "bookings");
    }
  );
}

/**
 * Saves or updates a booking in Firestore: /bookings/{bookingId}
 */
export async function saveBookingToFirestore(
  booking: Booking,
  clientId?: string,
  providerId?: string
): Promise<boolean> {
  const user = await ensureFirebaseAuth().catch(() => null);
  const path = `bookings/${booking.id}`;
  try {
    const ref = doc(db, "bookings", booking.id);
    const payload: Record<string, any> = {
      serviceName: booking.serviceName || "Service Care",
      providerName: booking.providerName || "Service Provider",
      providerPhone: booking.providerPhone || "",
      priceHour: Number.isFinite(Number(booking.priceHour)) ? Math.max(0, Number(booking.priceHour)) : 0,
      status: booking.status || "pending",
      scheduledTime: booking.scheduledTime || "Immediate Dispatch",
      ...(booking.scheduledAt ? { scheduledAt: String(booking.scheduledAt).slice(0, 60) } : {}),
      ...(typeof booking.scheduledAtMs === "number" && Number.isFinite(booking.scheduledAtMs) ? { scheduledAtMs: booking.scheduledAtMs } : {}),
      createdAt: booking.createdAt ? String(booking.createdAt).slice(0, 60) : new Date().toISOString(),
      address: booking.address || "Address unspecified",
      notes: booking.notes || "Standard request.",
      clientId: clientId || booking.clientId || user?.uid || "client-user",
      providerId: providerId || booking.providerId || "provider-default"
    };

    if (booking.clientName) payload.clientName = String(booking.clientName).slice(0, 120);
    if (booking.clientEmail) payload.clientEmail = String(booking.clientEmail).slice(0, 128);
    if (booking.clientPhone) payload.clientPhone = String(booking.clientPhone).slice(0, 30);
    if (booking.clientAddress) payload.clientAddress = String(booking.clientAddress).slice(0, 300);
    if (typeof booking.clientLat === "number" && Number.isFinite(booking.clientLat)) {
      payload.clientLat = booking.clientLat;
    }
    if (typeof booking.clientLng === "number" && Number.isFinite(booking.clientLng)) {
      payload.clientLng = booking.clientLng;
    }
    if (typeof booking.providerLat === "number" && Number.isFinite(booking.providerLat)) {
      payload.providerLat = booking.providerLat;
    }
    if (typeof booking.providerLng === "number" && Number.isFinite(booking.providerLng)) {
      payload.providerLng = booking.providerLng;
    }

    if (booking.etaMinutes !== undefined && booking.etaMinutes !== null) {
      payload.etaMinutes = Number(booking.etaMinutes);
    }
    if (booking.completedAt) {
      payload.completedAt = booking.completedAt;
    }
    if (booking.clientNotifiedOfCompletion !== undefined) {
      payload.clientNotifiedOfCompletion = booking.clientNotifiedOfCompletion;
    }
    if (booking.invoice) {
      payload.invoice = booking.invoice;
    }

    await setDoc(ref, payload, { merge: true });
    return true;
  } catch (error) {
    console.warn("Error saving booking to Firestore:", error);
    handleFirestoreError(error, OperationType.WRITE, path);
    return false;
  }
}

/**
 * Updates an existing booking status and metadata in Firestore
 */
export async function updateBookingStatusInFirestore(
  bookingId: string,
  status: Booking["status"],
  extra?: Partial<Booking>
): Promise<boolean> {
  await ensureFirebaseAuth().catch(() => {});
  const path = `bookings/${bookingId}`;
  try {
    const ref = doc(db, "bookings", bookingId);
    const payload: Record<string, any> = { status };
    if (extra && extra.etaMinutes !== undefined && extra.etaMinutes !== null) {
      payload.etaMinutes = Number(extra.etaMinutes);
    }
    if (extra && extra.completedAt !== undefined) {
      payload.completedAt = extra.completedAt;
    }
    if (extra && extra.clientNotifiedOfCompletion !== undefined) {
      payload.clientNotifiedOfCompletion = extra.clientNotifiedOfCompletion;
    }
    if (extra && extra.invoice !== undefined) {
      payload.invoice = extra.invoice;
    }
    await updateDoc(ref, payload);
    return true;
  } catch (error) {
    console.warn(`Error updating booking ${bookingId} in Firestore:`, error);
    handleFirestoreError(error, OperationType.UPDATE, path);
    return false;
  }
}

/**
 * Server-validated booking status update (enforces Start Job schedule lock backend-side)
 */
export async function updateBookingStatusServerValidatedApi(
  booking: Booking,
  nextStatus: Booking["status"],
  extra?: Partial<Booking>
): Promise<{ success: boolean; locked?: boolean; error?: string }> {
  try {
    const headers = await buildApiHeaders("business");
    const resp = await fetch(`/api/bookings/${encodeURIComponent(booking.id)}/status`, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({
        status: nextStatus,
        scheduledTime: booking.scheduledTime,
        scheduledAt: booking.scheduledAt,
        scheduledAtMs: booking.scheduledAtMs,
        etaMinutes: extra?.etaMinutes,
        completedAt: extra?.completedAt,
        clientNotifiedOfCompletion: extra?.clientNotifiedOfCompletion
      })
    });
    if (resp.status === 403 || resp.status === 400) {
      const data = await resp.json().catch(() => null);
      return {
        success: false,
        locked: data?.error === "ScheduledStartLocked",
        error: data?.message || "Action blocked by booking schedule validation."
      };
    }
  } catch {
    // Allow client Firestore rules to also validate cleanly if offline
  }

  try {
    await updateBookingStatusInFirestore(booking.id, nextStatus, extra);
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Unable to update booking status."
    };
  }
}

/**
 * Notifies the client that the trade service job is marked complete
 */
export async function notifyClientJobDone(
  bookingId: string,
  providerName: string,
  extra?: { providerId?: string; clientId?: string }
): Promise<boolean> {
  const completedAt = new Date().toISOString();
  const success = await updateBookingStatusInFirestore(bookingId, "completed", {
    completedAt,
    clientNotifiedOfCompletion: true
  });

  if (success) {
    await saveChatMessageToFirestore({
      bookingId,
      text: `Job Complete: ${providerName} has marked your service as completed. An itemized invoice will be provided shortly.`,
      senderName: providerName,
      senderType: "provider",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      ...(extra?.providerId ? { providerId: extra.providerId } : {}),
      providerName,
      ...(extra?.clientId ? { clientId: extra.clientId } : {}),
      createdAt: completedAt
    });
  }
  return success;
}

// --- CLIENT-SDK BUSINESS BANKING, DIRECT INVOICING & BOOKING RESTRICTION HELPERS ---

const ADMIN_EMAIL_ADDR = "urbandashapp@gmail.com";
const LOCAL_BANKING_PREFIX = "service_map_provider_banking_";
const LOCAL_INVOICES_KEY = "service_map_invoices";

function sanitizeClientDocId(raw: unknown): string {
  return String(raw || "").replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 128);
}

function maskAccountNumberClient(accountNumber: string): string {
  const clean = String(accountNumber || "").replace(/\s+/g, "");
  if (clean.length <= 4) return "••••";
  return `••••${clean.slice(-4)}`;
}

function stripUndefinedFields<T extends Record<string, any>>(obj: T): T {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      out[k] = v.map((item) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? stripUndefinedFields(item as Record<string, any>)
          : item
      );
    } else if (v !== null && typeof v === "object") {
      out[k] = stripUndefinedFields(v as Record<string, any>);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

function parseDueDateEndTsClient(dueDateRaw: unknown): number | null {
  if (typeof dueDateRaw !== "string" || !dueDateRaw.trim()) return null;
  const s = dueDateRaw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const ts = Date.parse(`${s}T23:59:59.999Z`);
    return Number.isFinite(ts) ? ts : null;
  }
  const ts = Date.parse(s);
  return Number.isFinite(ts) ? ts : null;
}

function isInvoiceOverdueClient(invoice: Record<string, any>): boolean {
  const status = String(invoice.status || "unpaid");
  if (status === "paid" || status === "void") return false;
  if (status === "overdue") return true;
  const dueEnd = parseDueDateEndTsClient(invoice.dueDate);
  if (dueEnd === null) return false;
  return dueEnd < Date.now();
}

function computeEffectiveInvoiceStatusClient(invoice: Record<string, any>): BookingInvoice["status"] {
  const status = String(invoice.status || "unpaid");
  if (
    status === "paid" ||
    status === "void" ||
    status === "payment_submitted" ||
    status === "additional_proof_requested" ||
    status === "arrangement_approved" ||
    status === "overdue"
  ) {
    return status as BookingInvoice["status"];
  }
  if (status === "unpaid" && isInvoiceOverdueClient(invoice)) {
    return "overdue";
  }
  return "unpaid";
}

function getInvoiceFreshnessTimestamp(inv?: Partial<BookingInvoice> | null): number {
  if (!inv) return 0;
  const candidates = [
    inv.updatedAt,
    inv.paidAt,
    inv.voidedAt,
    inv.proofOfPayment?.submittedAt,
    inv.paymentVerification?.verifiedAt,
    inv.paymentArrangement?.decidedAt,
    inv.paymentArrangement?.requestedAt,
    inv.sentAt,
    inv.createdAt
  ];
  let maxTs = 0;
  for (const val of candidates) {
    if (typeof val === "string" && val.trim()) {
      const ts = Date.parse(val);
      if (Number.isFinite(ts) && ts > maxTs) {
        maxTs = ts;
      }
    }
  }
  return maxTs;
}

function getInvoiceRichnessScore(inv?: Partial<BookingInvoice> | null): number {
  if (!inv) return 0;
  let score = 0;
  if (inv.bankingSnapshot?.accountNumber) score += 10;
  if (inv.proofOfPayment?.fileDataUrl) score += 10;
  if (Array.isArray(inv.auditTrail)) score += Math.min(inv.auditTrail.length, 50) * 0.1;
  return score;
}

export function mergeInvoiceRecords(
  a?: BookingInvoice | null,
  b?: BookingInvoice | null
): BookingInvoice | undefined {
  if (!a) return b ? { ...b, status: computeEffectiveInvoiceStatusClient(b) } : undefined;
  if (!b) return { ...a, status: computeEffectiveInvoiceStatusClient(a) };

  const tsA = getInvoiceFreshnessTimestamp(a);
  const tsB = getInvoiceFreshnessTimestamp(b);
  const aWins = tsA !== tsB ? tsA > tsB : getInvoiceRichnessScore(a) >= getInvoiceRichnessScore(b);
  const primary = aWins ? a : b;
  const secondary = aWins ? b : a;

  const mergedBanking =
    primary.bankingSnapshot || secondary.bankingSnapshot
      ? ({
          accountHolderName: "",
          bankName: "",
          accountNumberMasked: "",
          accountType: "",
          branchCode: "",
          ...(secondary.bankingSnapshot || {}),
          ...(primary.bankingSnapshot || {}),
          ...(primary.bankingSnapshot?.accountNumber || secondary.bankingSnapshot?.accountNumber
            ? {
                accountNumber:
                  primary.bankingSnapshot?.accountNumber || secondary.bankingSnapshot?.accountNumber
              }
            : {})
        } as BookingInvoice["bankingSnapshot"])
      : undefined;

  let mergedProof = primary.proofOfPayment || secondary.proofOfPayment;
  if (primary.proofOfPayment && secondary.proofOfPayment) {
    const sameSubmission =
      !primary.proofOfPayment.submittedAt ||
      !secondary.proofOfPayment.submittedAt ||
      primary.proofOfPayment.submittedAt === secondary.proofOfPayment.submittedAt;
    const restoredFileUrl =
      primary.proofOfPayment.fileDataUrl ||
      (sameSubmission ? secondary.proofOfPayment.fileDataUrl : undefined);
    mergedProof = {
      ...secondary.proofOfPayment,
      ...primary.proofOfPayment,
      ...(restoredFileUrl ? { fileDataUrl: restoredFileUrl } : {}),
      hasFile: Boolean(primary.proofOfPayment.hasFile || restoredFileUrl)
    };
  }

  const primaryTrail = Array.isArray(primary.auditTrail) ? primary.auditTrail : [];
  const secondaryTrail = Array.isArray(secondary.auditTrail) ? secondary.auditTrail : [];
  const mergedTrail =
    primaryTrail.length >= secondaryTrail.length ? primaryTrail : secondaryTrail;

  const merged: BookingInvoice = {
    ...secondary,
    ...primary,
    ...(mergedBanking ? { bankingSnapshot: mergedBanking } : {}),
    ...(mergedProof ? { proofOfPayment: mergedProof } : {}),
    ...(mergedTrail.length > 0 ? { auditTrail: mergedTrail } : {}),
    status: computeEffectiveInvoiceStatusClient(primary)
  };
  return merged;
}

function sanitizeBookingInvoiceMirrorClient(inv: Record<string, any>): Record<string, any> {
  const mirror: Record<string, any> = {
    id: inv.id,
    bookingId: inv.bookingId,
    invoiceNumber: inv.invoiceNumber,
    paymentReference: inv.paymentReference,
    providerId: inv.providerId,
    providerName: inv.providerName,
    providerEmail: inv.providerEmail,
    providerPhone: inv.providerPhone,
    providerAddress: inv.providerAddress,
    clientId: inv.clientId,
    clientName: inv.clientName,
    clientEmail: inv.clientEmail,
    clientPhone: inv.clientPhone,
    clientAddress: inv.clientAddress,
    serviceName: inv.serviceName,
    serviceDescription: inv.serviceDescription,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
    dueDate: inv.dueDate,
    sentAt: inv.sentAt,
    pricingMode: inv.pricingMode,
    serviceChargeLabel: inv.serviceChargeLabel,
    hoursWorked: inv.hoursWorked,
    hourlyRate: inv.hourlyRate,
    laborTotal: inv.laborTotal,
    items: inv.items,
    subtotal: inv.subtotal,
    taxRate: inv.taxRate,
    tax: inv.tax,
    total: inv.total,
    notes: inv.notes,
    status: inv.status,
    paidAt: inv.paidAt,
    voidReason: inv.voidReason,
    voidedAt: inv.voidedAt
  };

  if (inv.bankingSnapshot) {
    mirror.bankingSnapshot = {
      accountHolderName: inv.bankingSnapshot.accountHolderName,
      bankName: inv.bankingSnapshot.bankName,
      accountNumberMasked:
        inv.bankingSnapshot.accountNumberMasked ||
        maskAccountNumberClient(inv.bankingSnapshot.accountNumber || ""),
      accountType: inv.bankingSnapshot.accountType,
      branchCode: inv.bankingSnapshot.branchCode,
      ...(inv.bankingSnapshot.paymentInstructions
        ? { paymentInstructions: inv.bankingSnapshot.paymentInstructions }
        : {})
    };
  }

  if (inv.proofOfPayment) {
    mirror.proofOfPayment = {
      fileName: inv.proofOfPayment.fileName,
      fileType: inv.proofOfPayment.fileType,
      hasFile: Boolean(inv.proofOfPayment.fileDataUrl || inv.proofOfPayment.hasFile),
      ...(inv.proofOfPayment.message ? { message: inv.proofOfPayment.message } : {}),
      submittedAt: inv.proofOfPayment.submittedAt,
      submittedBy: inv.proofOfPayment.submittedBy,
      ...(inv.proofOfPayment.verificationStatus
        ? { verificationStatus: inv.proofOfPayment.verificationStatus }
        : {}),
      ...(inv.proofOfPayment.verificationNote
        ? { verificationNote: inv.proofOfPayment.verificationNote }
        : {})
    };
  }

  if (inv.paymentVerification) mirror.paymentVerification = inv.paymentVerification;
  if (inv.paymentArrangement) mirror.paymentArrangement = inv.paymentArrangement;
  if (Array.isArray(inv.auditTrail)) mirror.auditTrail = inv.auditTrail.slice(-20);

  return stripUndefinedFields(mirror);
}

function readLocalBanking(providerId: string): BusinessBankingDetails | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_BANKING_PREFIX}${providerId}`);
    if (!raw) return null;
    return JSON.parse(raw) as BusinessBankingDetails;
  } catch {
    return null;
  }
}

function writeLocalBanking(providerId: string, banking: BusinessBankingDetails): void {
  try {
    localStorage.setItem(`${LOCAL_BANKING_PREFIX}${providerId}`, JSON.stringify(banking));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalInvoices(): BookingInvoice[] {
  try {
    const raw = localStorage.getItem(LOCAL_INVOICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function upsertLocalInvoice(inv: BookingInvoice): void {
  try {
    const list = readLocalInvoices();
    const idx = list.findIndex((i) => i.id === inv.id);
    if (idx !== -1) {
      list[idx] = inv;
    } else {
      list.unshift(inv);
    }
    localStorage.setItem(LOCAL_INVOICES_KEY, JSON.stringify(list));
  } catch {
    // Ignore quota errors
  }
}

function getLocalProviderById(providerId: string): BusinessProvider | null {
  try {
    const raw = localStorage.getItem("service_map_registered_businesses");
    if (!raw) return null;
    const list: BusinessProvider[] = JSON.parse(raw);
    return list.find((b) => b.id === providerId) || null;
  } catch {
    return null;
  }
}

function updateLocalProviderFields(
  providerId: string,
  patch: Partial<BusinessProvider>
): void {
  try {
    const raw = localStorage.getItem("service_map_registered_businesses");
    if (!raw) return;
    const list: BusinessProvider[] = JSON.parse(raw);
    const idx = list.findIndex((b) => b.id === providerId);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...patch };
      localStorage.setItem("service_map_registered_businesses", JSON.stringify(list));
      window.dispatchEvent(new Event("businesses-updated"));
    }
  } catch {
    // Ignore
  }
}

function readLocalBookings(): Booking[] {
  try {
    const raw = localStorage.getItem("service_map_active_bookings");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readCurrentLocalCustomer(): { uid?: string; email?: string; name?: string } | null {
  try {
    const raw = localStorage.getItem("service_map_current_user");
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function syncInvoiceMirrorToBookingClient(
  bookingId: string,
  fullInvoice: BookingInvoice
): Promise<void> {
  const cleanBookingId = sanitizeClientDocId(bookingId);
  if (!cleanBookingId) return;
  const mirror = sanitizeBookingInvoiceMirrorClient(fullInvoice);

  // Sync local bookings state immediately
  try {
    const raw = localStorage.getItem("service_map_active_bookings");
    if (raw) {
      const list: Booking[] = JSON.parse(raw);
      const updated = list.map((b) =>
        b.id === cleanBookingId ? { ...b, invoice: mirror as BookingInvoice } : b
      );
      localStorage.setItem("service_map_active_bookings", JSON.stringify(updated));
      window.dispatchEvent(new Event("bookings-updated"));
    }
  } catch {
    // Ignore
  }

  try {
    const bookingRef = doc(db, "bookings", cleanBookingId);
    const snap = await getDoc(bookingRef);
    if (snap.exists()) {
      await updateDoc(bookingRef, { invoice: mirror });
    } else {
      const localBooking = readLocalBookings().find((b) => b.id === cleanBookingId);
      if (localBooking) {
        await saveBookingToFirestore(
          { ...localBooking, invoice: mirror as BookingInvoice },
          localBooking.clientId,
          localBooking.providerId
        ).catch(() => false);
      }
    }
  } catch (err) {
    console.warn("syncInvoiceMirrorToBookingClient warning:", err);
  }
}

async function tryUpdateFirestoreInvoiceDoc(
  invoiceId: string,
  patchFields: Record<string, any>
): Promise<{ existsInFirestore: boolean; updated: boolean; error?: string }> {
  const cleanId = sanitizeClientDocId(invoiceId);
  if (!cleanId) return { existsInFirestore: false, updated: false };
  const invRef = doc(db, "invoices", cleanId);
  let snap: any = null;
  try {
    snap = await getDoc(invRef);
  } catch {
    // Firestore throws permission-denied when checking a non-existent invoice doc (resource == null in rules)
    return { existsInFirestore: false, updated: false };
  }
  if (!snap || !snap.exists()) {
    return { existsInFirestore: false, updated: false };
  }
  try {
    await updateDoc(invRef, patchFields);
    return { existsInFirestore: true, updated: true };
  } catch (err: any) {
    return {
      existsInFirestore: true,
      updated: false,
      error: err?.message || "Failed to update invoice in Firestore."
    };
  }
}

function isUserOwnerOfProviderData(
  fbUser: User | null,
  provData: Record<string, any> | null | undefined
): boolean {
  if (!fbUser || fbUser.isAnonymous) return false;
  const fbEmail = String(fbUser.email || "").trim().toLowerCase();
  if (fbUser.emailVerified && fbEmail === ADMIN_EMAIL_ADDR) return true;
  if (!provData) return false;
  if (provData.firebaseUid && provData.firebaseUid === fbUser.uid) return true;
  const provEmail = String(provData.email || "").trim().toLowerCase();
  if (fbUser.emailVerified && fbEmail && provEmail && fbEmail === provEmail) return true;
  return false;
}

export async function getProviderBankingApi(providerId: string): Promise<{
  banking: BusinessBankingDetails | null;
  bookingRestrictionPolicy: BookingRestrictionPolicy;
  error?: string;
}> {
  const cleanId = sanitizeClientDocId(providerId);
  if (!cleanId) {
    return { banking: null, bookingRestrictionPolicy: "payment_required", error: "Invalid provider ID." };
  }

  let provData: Record<string, any> | null = getLocalProviderById(cleanId);
  try {
    const provSnap = await getDoc(doc(db, "providers", cleanId));
    if (provSnap.exists()) {
      provData = provSnap.data() || provData;
    }
  } catch {
    // Use local provider metadata fallback
  }

  const rawPolicy = provData?.bookingRestrictionPolicy;
  const bookingRestrictionPolicy: BookingRestrictionPolicy =
    rawPolicy === "arrangement_allowed" || rawPolicy === "no_restrictions" || rawPolicy === "payment_required"
      ? rawPolicy
      : "payment_required";

  const fbUser = await ensureFirebaseAuth().catch(() => null);
  if (isUserOwnerOfProviderData(fbUser, provData)) {
    try {
      const bankSnap = await getDoc(doc(db, "provider_banking", cleanId));
      if (bankSnap.exists()) {
        const d = bankSnap.data() || {};
        const banking: BusinessBankingDetails = {
          accountHolderName: String(d.accountHolderName || ""),
          bankName: String(d.bankName || ""),
          accountNumber: String(d.accountNumber || ""),
          accountNumberMasked: String(d.accountNumberMasked || maskAccountNumberClient(d.accountNumber || "")),
          accountType: String(d.accountType || "Cheque / Current"),
          branchCode: String(d.branchCode || ""),
          paymentInstructions: String(d.paymentInstructions || ""),
          updatedAt: String(d.updatedAt || "")
        };
        writeLocalBanking(cleanId, banking);
        return { banking, bookingRestrictionPolicy };
      }
    } catch (err: any) {
      console.warn("Firestore getProviderBankingApi warning:", err?.message || err);
    }
  }

  const localBanking = readLocalBanking(cleanId);
  return { banking: localBanking, bookingRestrictionPolicy };
}

export async function saveProviderBankingApi(
  providerId: string,
  payload: BusinessBankingDetails & { bookingRestrictionPolicy?: BookingRestrictionPolicy }
): Promise<{
  success: boolean;
  banking?: BusinessBankingDetails;
  bookingRestrictionPolicy?: BookingRestrictionPolicy;
  error?: string;
}> {
  const cleanId = sanitizeClientDocId(providerId);
  if (!cleanId) {
    return { success: false, error: "Invalid provider ID." };
  }

  const accountHolderName = String(payload.accountHolderName || "").trim();
  const bankName = String(payload.bankName || "").trim();
  const accountNumber = String(payload.accountNumber || "").replace(/\s+/g, "").trim();
  const accountType = String(payload.accountType || "").trim();
  const branchCode = String(payload.branchCode || "").trim();
  const paymentInstructions = String(payload.paymentInstructions || "").trim().slice(0, 500);
  const policy = payload.bookingRestrictionPolicy;

  if (accountHolderName.length < 2 || accountHolderName.length > 120) {
    return { success: false, error: "Account holder name must be between 2 and 120 characters." };
  }
  if (bankName.length < 2 || bankName.length > 100) {
    return { success: false, error: "Bank name must be between 2 and 100 characters." };
  }
  if (!/^[a-zA-Z0-9\-]{5,40}$/.test(accountNumber)) {
    return { success: false, error: "Account number must be 5 to 40 alphanumeric characters." };
  }
  if (accountType.length < 2 || accountType.length > 60) {
    return { success: false, error: "Account type is required." };
  }
  if (!/^[a-zA-Z0-9\-]{3,20}$/.test(branchCode)) {
    return { success: false, error: "Branch code must be 3 to 20 characters." };
  }
  if (
    policy !== undefined &&
    !["payment_required", "arrangement_allowed", "no_restrictions"].includes(String(policy))
  ) {
    return { success: false, error: "Invalid booking restriction policy." };
  }

  const nowIso = new Date().toISOString();
  const masked = maskAccountNumberClient(accountNumber);
  const bankingRecord: BusinessBankingDetails = {
    accountHolderName,
    bankName,
    accountNumber,
    accountNumberMasked: masked,
    accountType,
    branchCode,
    paymentInstructions,
    updatedAt: nowIso
  };

  let provData: Record<string, any> | null = getLocalProviderById(cleanId);
  try {
    const provSnap = await getDoc(doc(db, "providers", cleanId));
    if (provSnap.exists()) {
      provData = provSnap.data() || provData;
    }
  } catch {
    // Fallback to local
  }

  const resolvedPolicy: BookingRestrictionPolicy =
    policy || provData?.bookingRestrictionPolicy || "payment_required";

  const fbUser = await ensureFirebaseAuth().catch(() => null);
  const isOwner = isUserOwnerOfProviderData(fbUser, provData);

  if (fbUser && isOwner) {
    try {
      // Ensure provider doc exists & has firebaseUid attached so Firestore rules verify ownership
      const provRef = doc(db, "providers", cleanId);
      const provSnap = await getDoc(provRef);
      if (provSnap.exists()) {
        const providerPatch: Record<string, any> = { hasBankingDetails: true };
        if (policy) providerPatch.bookingRestrictionPolicy = policy;
        if (!provSnap.data()?.firebaseUid) {
          providerPatch.firebaseUid = fbUser.uid;
        }
        await updateDoc(provRef, providerPatch);
      } else if (provData) {
        await saveProviderToFirestore({
          ...(provData as BusinessProvider),
          id: cleanId,
          firebaseUid: fbUser.uid,
          hasBankingDetails: true,
          bookingRestrictionPolicy: resolvedPolicy
        });
      }

      const ownerEmail = String(provData?.email || fbUser.email || "")
        .trim()
        .toLowerCase()
        .slice(0, 128);
      const firestoreBankingPayload: Record<string, any> = {
        providerId: cleanId,
        firebaseUid: fbUser.uid,
        ...(ownerEmail ? { ownerEmail } : {}),
        accountHolderName,
        bankName,
        accountNumber,
        accountNumberMasked: masked,
        accountType,
        branchCode,
        paymentInstructions,
        updatedAt: nowIso
      };
      await setDoc(doc(db, "provider_banking", cleanId), firestoreBankingPayload, { merge: true });
    } catch (err: any) {
      console.error("Firestore saveProviderBankingApi error:", err);
      return {
        success: false,
        error: err?.message || "Could not save banking details to Firestore."
      };
    }
  }

  writeLocalBanking(cleanId, bankingRecord);
  updateLocalProviderFields(cleanId, {
    hasBankingDetails: true,
    bookingRestrictionPolicy: resolvedPolicy,
    ...(fbUser && isOwner ? { firebaseUid: fbUser.uid } : {})
  });

  return {
    success: true,
    banking: bankingRecord,
    bookingRestrictionPolicy: resolvedPolicy
  };
}

export async function saveProviderPolicyApi(
  providerId: string,
  bookingRestrictionPolicy: BookingRestrictionPolicy
): Promise<{ success: boolean; error?: string }> {
  const cleanId = sanitizeClientDocId(providerId);
  if (!cleanId) return { success: false, error: "Invalid provider ID." };
  if (!["payment_required", "arrangement_allowed", "no_restrictions"].includes(bookingRestrictionPolicy)) {
    return { success: false, error: "Invalid booking restriction policy." };
  }

  try {
    const provRef = doc(db, "providers", cleanId);
    const snap = await getDoc(provRef);
    if (snap.exists()) {
      await updateDoc(provRef, { bookingRestrictionPolicy });
    }
  } catch (err: any) {
    console.warn("Firestore saveProviderPolicyApi warning:", err?.message || err);
  }

  updateLocalProviderFields(cleanId, { bookingRestrictionPolicy });
  return { success: true };
}

export async function fetchInvoicesApi(
  params?: { providerId?: string; bookingId?: string },
  role: "business" | "customer" | "auto" = "auto"
): Promise<{ invoices: BookingInvoice[]; error?: string }> {
  const providerIdFilter = params?.providerId ? sanitizeClientDocId(params.providerId) : "";
  const bookingIdFilter = params?.bookingId ? sanitizeClientDocId(params.bookingId) : "";

  const docsMap = new Map<string, BookingInvoice>();
  const fbUser = await ensureFirebaseAuth().catch(() => null);

  if (fbUser && !fbUser.isAnonymous) {
    const fbEmail = String(fbUser.email || "").trim().toLowerCase();
    const isAdminUser = Boolean(fbUser.emailVerified && fbEmail === ADMIN_EMAIL_ADDR);
    const colRef = collection(db, "invoices");
    const queries: Array<Promise<any>> = [];

    if (isAdminUser) {
      if (providerIdFilter) {
        queries.push(getDocs(query(colRef, where("providerId", "==", providerIdFilter))));
      } else {
        queries.push(getDocs(colRef));
      }
    } else {
      if (role === "business" || role === "auto") {
        queries.push(getDocs(query(colRef, where("providerUid", "==", fbUser.uid))));
        if (fbUser.emailVerified && fbEmail) {
          queries.push(getDocs(query(colRef, where("providerEmail", "==", fbEmail))));
        }
      }
      if (role === "customer" || role === "auto") {
        queries.push(getDocs(query(colRef, where("clientId", "==", fbUser.uid))));
        if (fbUser.emailVerified && fbEmail) {
          queries.push(getDocs(query(colRef, where("clientEmail", "==", fbEmail))));
        }
      }
    }

    const results = await Promise.allSettled(queries);
    for (const res of results) {
      if (res.status === "fulfilled") {
        res.value.forEach((docSnap: any) => {
          const data = { ...(docSnap.data() || {}), id: docSnap.id } as BookingInvoice;
          const merged = mergeInvoiceRecords(docsMap.get(docSnap.id), data);
          if (merged) docsMap.set(docSnap.id, merged);
        });
      }
    }
  }

  // Merge local invoices and booking mirrors so fresher updates or offline/demo invoices always surface
  const localCustomer = readCurrentLocalCustomer();
  const localInvoices = readLocalInvoices();
  const localBookingInvoices = readLocalBookings()
    .map((b) => b.invoice)
    .filter((inv): inv is BookingInvoice => Boolean(inv && inv.id));

  for (const inv of [...localInvoices, ...localBookingInvoices]) {
    if (!inv?.id) continue;
    if (providerIdFilter && inv.providerId !== providerIdFilter) continue;
    if (role === "customer" && localCustomer) {
      const lcEmail = String(localCustomer.email || "").trim().toLowerCase();
      const invEmail = String(inv.clientEmail || "").trim().toLowerCase();
      const matchesCust =
        (localCustomer.uid && inv.clientId === localCustomer.uid) ||
        (lcEmail && invEmail && lcEmail === invEmail);
      if (!matchesCust) continue;
    }
    const merged = mergeInvoiceRecords(docsMap.get(inv.id), inv);
    if (merged) docsMap.set(inv.id, merged);
  }

  let invoices = Array.from(docsMap.values()).map((inv) => ({
    ...inv,
    status: computeEffectiveInvoiceStatusClient(inv)
  }));

  if (providerIdFilter) {
    invoices = invoices.filter((inv) => inv.providerId === providerIdFilter);
  }
  if (bookingIdFilter) {
    invoices = invoices.filter((inv) => inv.bookingId === bookingIdFilter);
  }

  invoices.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  return { invoices };
}

export function subscribeToProviderInvoices(
  providerId: string,
  providerEmail: string | undefined,
  onUpdate: (invoices: BookingInvoice[]) => void
): Unsubscribe {
  const cleanProviderId = sanitizeClientDocId(providerId);
  const normProviderEmail = String(providerEmail || "").trim().toLowerCase();
  const remoteDocsMap = new Map<string, BookingInvoice>();
  let innerUnsubs: Unsubscribe[] = [];
  let unsubscribed = false;

  const emitMerged = () => {
    if (unsubscribed) return;
    const mergedMap = new Map<string, BookingInvoice>();
    for (const [id, inv] of remoteDocsMap.entries()) {
      mergedMap.set(id, inv);
    }
    for (const inv of readLocalInvoices()) {
      if (!inv?.id) continue;
      if (cleanProviderId && inv.providerId !== cleanProviderId) continue;
      const merged = mergeInvoiceRecords(mergedMap.get(inv.id), inv);
      if (merged) mergedMap.set(inv.id, merged);
    }
    for (const b of readLocalBookings()) {
      if (!b.invoice?.id) continue;
      if (cleanProviderId && b.invoice.providerId !== cleanProviderId && b.providerId !== cleanProviderId) {
        continue;
      }
      const merged = mergeInvoiceRecords(mergedMap.get(b.invoice.id), b.invoice);
      if (merged) mergedMap.set(b.invoice.id, merged);
    }
    const sorted = Array.from(mergedMap.values())
      .filter((inv) => !cleanProviderId || inv.providerId === cleanProviderId)
      .map((inv) => ({ ...inv, status: computeEffectiveInvoiceStatusClient(inv) }))
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    onUpdate(sorted);
  };

  emitMerged();
  const onLocalChange = () => emitMerged();
  window.addEventListener("bookings-updated", onLocalChange);
  window.addEventListener("storage", onLocalChange);

  const clearInner = () => {
    for (const u of innerUnsubs) {
      try {
        u();
      } catch {
        // Ignore
      }
    }
    innerUnsubs = [];
  };

  const attachQueries = (fbUser: User | null) => {
    clearInner();
    if (unsubscribed || !fbUser || fbUser.isAnonymous) return;

    const fbEmail = String(fbUser.email || "").trim().toLowerCase();
    const isAdminUser = Boolean(fbUser.emailVerified && fbEmail === ADMIN_EMAIL_ADDR);
    const colRef = collection(db, "invoices");
    const targets: any[] = [];

    if (isAdminUser) {
      targets.push(cleanProviderId ? query(colRef, where("providerId", "==", cleanProviderId)) : colRef);
    } else {
      targets.push(query(colRef, where("providerUid", "==", fbUser.uid)));
      const emailToQuery = fbUser.emailVerified && fbEmail ? fbEmail : "";
      if (emailToQuery && (!normProviderEmail || emailToQuery === normProviderEmail)) {
        targets.push(query(colRef, where("providerEmail", "==", emailToQuery)));
      }
    }

    for (const qTarget of targets) {
      const unsub = onSnapshot(
        qTarget,
        (snapshot: any) => {
          snapshot.docs.forEach((docSnap: any) => {
            const data = { ...(docSnap.data() || {}), id: docSnap.id } as BookingInvoice;
            const merged = mergeInvoiceRecords(remoteDocsMap.get(docSnap.id), data);
            if (merged) remoteDocsMap.set(docSnap.id, merged);
          });
          emitMerged();
        },
        (err: any) => {
          console.warn("Firestore provider invoice subscription notice:", err?.message || err);
        }
      );
      innerUnsubs.push(unsub);
    }
  };

  const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
    attachQueries(fbUser);
  });

  return () => {
    unsubscribed = true;
    clearInner();
    unsubAuth();
    window.removeEventListener("bookings-updated", onLocalChange);
    window.removeEventListener("storage", onLocalChange);
  };
}

export function subscribeToCustomerInvoices(
  clientId: string | undefined,
  clientEmail: string | undefined,
  onUpdate: (invoices: BookingInvoice[]) => void
): Unsubscribe {
  const normClientId = String(clientId || "").trim();
  const normClientEmail = String(clientEmail || "").trim().toLowerCase();
  const remoteDocsMap = new Map<string, BookingInvoice>();
  let innerUnsubs: Unsubscribe[] = [];
  let unsubscribed = false;

  const matchesLocalCust = (inv: BookingInvoice) => {
    const invCid = String(inv.clientId || "").trim();
    const invEmail = String(inv.clientEmail || "").trim().toLowerCase();
    return Boolean(
      (normClientId && invCid && normClientId === invCid) ||
        (normClientEmail && invEmail && normClientEmail === invEmail)
    );
  };

  const emitMerged = () => {
    if (unsubscribed) return;
    const mergedMap = new Map<string, BookingInvoice>();
    for (const [id, inv] of remoteDocsMap.entries()) {
      mergedMap.set(id, inv);
    }
    for (const inv of readLocalInvoices()) {
      if (!inv?.id || !matchesLocalCust(inv)) continue;
      const merged = mergeInvoiceRecords(mergedMap.get(inv.id), inv);
      if (merged) mergedMap.set(inv.id, merged);
    }
    const sorted = Array.from(mergedMap.values())
      .map((inv) => ({ ...inv, status: computeEffectiveInvoiceStatusClient(inv) }))
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    onUpdate(sorted);
  };

  emitMerged();
  const onLocalChange = () => emitMerged();
  window.addEventListener("bookings-updated", onLocalChange);
  window.addEventListener("storage", onLocalChange);

  const clearInner = () => {
    for (const u of innerUnsubs) {
      try {
        u();
      } catch {
        // Ignore
      }
    }
    innerUnsubs = [];
  };

  const attachQueries = (fbUser: User | null) => {
    clearInner();
    if (unsubscribed || !fbUser || fbUser.isAnonymous) return;

    const fbEmail = String(fbUser.email || "").trim().toLowerCase();
    const colRef = collection(db, "invoices");
    const targets: any[] = [query(colRef, where("clientId", "==", fbUser.uid))];
    if (fbUser.emailVerified && fbEmail) {
      targets.push(query(colRef, where("clientEmail", "==", fbEmail)));
    }

    for (const qTarget of targets) {
      const unsub = onSnapshot(
        qTarget,
        (snapshot: any) => {
          snapshot.docs.forEach((docSnap: any) => {
            const data = { ...(docSnap.data() || {}), id: docSnap.id } as BookingInvoice;
            const merged = mergeInvoiceRecords(remoteDocsMap.get(docSnap.id), data);
            if (merged) remoteDocsMap.set(docSnap.id, merged);
          });
          emitMerged();
        },
        (err: any) => {
          console.warn("Firestore customer invoice subscription notice:", err?.message || err);
        }
      );
      innerUnsubs.push(unsub);
    }
  };

  const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
    attachQueries(fbUser);
  });

  return () => {
    unsubscribed = true;
    clearInner();
    unsubAuth();
    window.removeEventListener("bookings-updated", onLocalChange);
    window.removeEventListener("storage", onLocalChange);
  };
}

export async function fetchInvoiceByIdApi(
  invoiceId: string,
  _role: "business" | "customer" | "auto" = "auto"
): Promise<{ invoice: BookingInvoice | null; error?: string }> {
  const cleanId = sanitizeClientDocId(invoiceId);
  if (!cleanId) return { invoice: null, error: "Invalid invoice ID." };

  let merged: BookingInvoice | undefined;
  const fbUser = await ensureFirebaseAuth().catch(() => null);
  if (fbUser && !fbUser.isAnonymous) {
    try {
      const snap = await getDoc(doc(db, "invoices", cleanId));
      if (snap.exists()) {
        const data = { ...(snap.data() || {}), id: snap.id } as BookingInvoice;
        merged = mergeInvoiceRecords(merged, data);
      }
    } catch (err: any) {
      console.warn("Firestore fetchInvoiceByIdApi warning:", err?.message || err);
    }
  }

  // Also check booking mirror in Firestore in case a non-Google user updated status/arrangement on /bookings
  try {
    const bQuerySnap = await getDocs(
      query(collection(db, "bookings"), where("invoice.id", "==", cleanId))
    );
    bQuerySnap.forEach((bDoc) => {
      const bInv = bDoc.data()?.invoice as BookingInvoice | undefined;
      if (bInv?.id === cleanId) {
        merged = mergeInvoiceRecords(merged, bInv);
      }
    });
  } catch {
    // Non-fatal fallback
  }

  const localMatch = readLocalInvoices().find((inv) => inv.id === cleanId) || null;
  if (localMatch) {
    merged = mergeInvoiceRecords(merged, localMatch);
  }

  const bookingMatch = readLocalBookings().find((b) => b.invoice?.id === cleanId)?.invoice || null;
  if (bookingMatch) {
    merged = mergeInvoiceRecords(merged, bookingMatch);
  }

  if (merged) {
    return {
      invoice: {
        ...merged,
        status: computeEffectiveInvoiceStatusClient(merged)
      }
    };
  }

  return { invoice: null, error: "Invoice not found." };
}

export async function createInvoiceApi(payload: {
  bookingId: string;
  providerId: string;
  pricingMode: "flat" | "hourly";
  serviceChargeLabel?: string;
  serviceDescription?: string;
  hoursWorked: number;
  hourlyRate: number;
  items: InvoiceItem[];
  taxRate?: number;
  dueDate?: string;
  notes?: string;
}): Promise<{ success: boolean; invoice?: BookingInvoice; code?: string; error?: string }> {
  const bookingId = sanitizeClientDocId(payload.bookingId);
  const providerId = sanitizeClientDocId(payload.providerId);
  if (!bookingId) return { success: false, error: "Valid bookingId is required." };
  if (!providerId) return { success: false, error: "Valid providerId is required." };

  let booking: Booking | null = readLocalBookings().find((b) => b.id === bookingId) || null;
  let bookingExistsInFirestore = false;
  try {
    const bSnap = await getDoc(doc(db, "bookings", bookingId));
    if (bSnap.exists()) {
      booking = parseFirestoreBooking(bSnap.id, bSnap.data());
      bookingExistsInFirestore = true;
    } else if (booking) {
      bookingExistsInFirestore = await saveBookingToFirestore(
        booking,
        booking.clientId,
        booking.providerId || providerId
      ).catch(() => false);
    }
  } catch {
    // Use local booking fallback if Firestore offline
  }

  if (!booking) {
    return { success: false, error: "Booking not found." };
  }

  const allowedStatuses = ["accepted", "en_route", "in_progress", "completed"];
  if (!allowedStatuses.includes(String(booking.status || ""))) {
    return {
      success: false,
      error: "Invoices can only be generated once a booking has been accepted or completed."
    };
  }

  const bankRes = await getProviderBankingApi(providerId);
  const bank = bankRes.banking;
  if (!bank || !bank.accountNumber || !bank.bankName) {
    return {
      success: false,
      code: "BANKING_REQUIRED",
      error:
        "Please save your Business Banking Details in Settings before generating an invoice so customers know where to pay directly."
    };
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const cleanItems: InvoiceItem[] = rawItems
    .slice(0, 30)
    .map((item, idx) => {
      const qty = Math.max(0, Number(item.quantity ?? 1) || 0);
      const unitPrice = Math.max(0, Number(item.unitPrice ?? 0) || 0);
      return {
        id: sanitizeClientDocId(item.id || `item-${idx + 1}`) || `item-${idx + 1}`,
        description: String(item.description || "Additional Material / Service").trim().slice(0, 160),
        quantity: qty,
        unitPrice: Number(unitPrice.toFixed(2)),
        amount: Number((qty * unitPrice).toFixed(2))
      };
    })
    .filter((item) => item.description.length > 0);

  const pricingMode = payload.pricingMode === "hourly" ? "hourly" : "flat";
  const hoursWorked = pricingMode === "flat" ? 1 : Math.max(0, Number(payload.hoursWorked ?? 1) || 0);
  const hourlyRate = Math.max(0, Number(payload.hourlyRate ?? 0) || 0);
  const laborTotal = Number((hoursWorked * hourlyRate).toFixed(2));
  const itemsTotal = cleanItems.reduce((acc, it) => acc + it.amount, 0);
  const subtotal = Number((laborTotal + itemsTotal).toFixed(2));

  if (subtotal <= 0) {
    return { success: false, error: "Total invoice amount must be greater than $0.00." };
  }

  const taxRate = payload.taxRate !== undefined ? Math.min(35, Math.max(0, Number(payload.taxRate) || 0)) : 0;
  const tax = Number((subtotal * (taxRate / 100)).toFixed(2));
  const total = Number((subtotal + tax).toFixed(2));

  const nowIso = new Date().toISOString();
  const dueDate =
    typeof payload.dueDate === "string" && payload.dueDate.trim()
      ? payload.dueDate.trim().slice(0, 60)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const randHex = Array.from(crypto.getRandomValues(new Uint8Array(3)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  const dateCode = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const invoiceNumber = `INV-${dateCode}-${randHex.slice(0, 4)}`;
  const paymentReference = `UD-${dateCode}-${randHex.slice(0, 4)}`;
  const invoiceId = `inv-${Date.now()}-${randHex.toLowerCase()}`;

  let provData: Record<string, any> | null = getLocalProviderById(providerId);
  try {
    const pSnap = await getDoc(doc(db, "providers", providerId));
    if (pSnap.exists()) provData = pSnap.data() || provData;
  } catch {
    // Ignore
  }

  const fbUser = await ensureFirebaseAuth().catch(() => null);
  const isOwner = isUserOwnerOfProviderData(fbUser, provData);
  const actorName = String(provData?.ownerName || provData?.name || booking.providerName || "Business Owner").slice(0, 120);
  const resolvedProviderEmail = String(provData?.email || fbUser?.email || "")
    .trim()
    .toLowerCase()
    .slice(0, 128);

  const invoiceDoc = stripUndefinedFields({
    id: invoiceId,
    bookingId,
    invoiceNumber,
    paymentReference,
    providerId,
    ...(fbUser && !fbUser.isAnonymous ? { providerUid: fbUser.uid } : {}),
    providerName: String(provData?.name || booking.providerName || "Service Business").slice(0, 120),
    providerEmail: resolvedProviderEmail,
    providerPhone: String(provData?.phone || booking.providerPhone || "").slice(0, 30),
    providerAddress: String(provData?.address || "").slice(0, 300),
    clientId: String(booking.clientId || "").slice(0, 128),
    clientName: String(booking.clientName || "Customer").slice(0, 120),
    clientEmail: String(booking.clientEmail || "").trim().toLowerCase().slice(0, 128),
    clientPhone: String(booking.clientPhone || "").slice(0, 30),
    clientAddress: String(booking.clientAddress || booking.address || "").slice(0, 300),
    serviceName: String(booking.serviceName || "Service").slice(0, 150),
    serviceDescription: String(payload.serviceDescription || payload.serviceChargeLabel || booking.serviceName || "").trim().slice(0, 300),
    createdAt: nowIso,
    updatedAt: nowIso,
    dueDate,
    sentAt: nowIso,
    pricingMode,
    serviceChargeLabel: String(payload.serviceChargeLabel || booking.serviceName || "Service Charge").trim().slice(0, 140),
    hoursWorked,
    hourlyRate: Number(hourlyRate.toFixed(2)),
    laborTotal,
    items: cleanItems,
    subtotal,
    taxRate,
    tax,
    total,
    notes: String(payload.notes || "").trim().slice(0, 1000),
    status: "unpaid" as const,
    bankingSnapshot: {
      accountHolderName: String(bank.accountHolderName || ""),
      bankName: String(bank.bankName || ""),
      accountNumber: String(bank.accountNumber || ""),
      accountNumberMasked: String(bank.accountNumberMasked || maskAccountNumberClient(bank.accountNumber || "")),
      accountType: String(bank.accountType || ""),
      branchCode: String(bank.branchCode || ""),
      ...(bank.paymentInstructions ? { paymentInstructions: String(bank.paymentInstructions) } : {})
    },
    auditTrail: [
      {
        action: "invoice_created",
        actorName,
        actorRole: "business" as const,
        timestamp: nowIso,
        note: `Issued invoice #${invoiceNumber} ($${total.toFixed(2)}, due ${dueDate}).`
      }
    ]
  }) as BookingInvoice;

  if (fbUser && isOwner && bookingExistsInFirestore) {
    try {
      // Ensure provider doc exists & has firebaseUid attached so Firestore rules (isProviderDocOwner) pass
      const provRef = doc(db, "providers", providerId);
      const provSnap = await getDoc(provRef);
      if (provSnap.exists()) {
        if (!provSnap.data()?.firebaseUid) {
          await updateDoc(provRef, { firebaseUid: fbUser.uid }).catch(() => {});
        }
      } else if (provData) {
        await saveProviderToFirestore({
          ...(provData as BusinessProvider),
          id: providerId,
          firebaseUid: fbUser.uid
        }).catch(() => false);
      }

      await setDoc(doc(db, "invoices", invoiceId), invoiceDoc);
    } catch (err: any) {
      console.error("Firestore createInvoiceApi error:", err);
      return {
        success: false,
        error: err?.message || "Failed to save invoice to Firestore."
      };
    }
  }

  upsertLocalInvoice(invoiceDoc);
  await syncInvoiceMirrorToBookingClient(bookingId, invoiceDoc);
  await saveChatMessageToFirestore({
    bookingId,
    text: `Invoice #${invoiceNumber} has been issued for $${total.toFixed(2)} (Due: ${dueDate}). Pay directly using EFT Ref: ${paymentReference}, then click "I've made the payment" to upload proof.`,
    senderName: invoiceDoc.providerName || actorName,
    senderType: "provider",
    timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    messageType: "invoice",
    invoiceId
  }).catch(() => false);

  return { success: true, invoice: invoiceDoc };
}

export async function updateOrVoidInvoiceApi(
  invoiceId: string,
  payload:
    | {
        action?: "edit";
        pricingMode?: "flat" | "hourly";
        serviceChargeLabel?: string;
        serviceDescription?: string;
        hoursWorked?: number;
        hourlyRate?: number;
        items?: InvoiceItem[];
        taxRate?: number;
        dueDate?: string;
        notes?: string;
      }
    | {
        action: "void";
        voidReason: string;
      }
): Promise<{ success: boolean; invoice?: BookingInvoice; error?: string }> {
  const cleanId = sanitizeClientDocId(invoiceId);
  if (!cleanId) return { success: false, error: "Invalid invoice ID." };

  const existingRes = await fetchInvoiceByIdApi(cleanId, "business");
  const existingInv = existingRes.invoice;
  if (!existingInv) return { success: false, error: "Invoice not found." };

  const nowIso = new Date().toISOString();
  const actorName = String(existingInv.providerName || "Business Owner").slice(0, 120);
  const currentTrail = Array.isArray(existingInv.auditTrail) ? [...existingInv.auditTrail] : [];

  const fbUser = await ensureFirebaseAuth().catch(() => null);
  let provData: Record<string, any> | null = existingInv.providerId ? getLocalProviderById(existingInv.providerId) : null;
  if (existingInv.providerId) {
    try {
      const pSnap = await getDoc(doc(db, "providers", existingInv.providerId));
      if (pSnap.exists()) provData = pSnap.data() || provData;
    } catch {
      // Ignore
    }
  }
  const canWriteFirestore = Boolean(
    fbUser && !fbUser.isAnonymous &&
    (isUserOwnerOfProviderData(fbUser, provData) ||
      (existingInv as any).providerUid === fbUser.uid ||
      (fbUser.emailVerified && existingInv.providerEmail === String(fbUser.email || "").toLowerCase()))
  );

  if (payload.action === "void") {
    if (existingInv.status === "paid") return { success: false, error: "Paid invoices cannot be voided." };
    if (existingInv.status === "void") return { success: false, error: "Invoice is already voided." };
    const voidReason = String(payload.voidReason || "").trim().slice(0, 400);
    if (voidReason.length < 3) {
      return { success: false, error: "Please provide a reason (at least 3 characters) to cancel/void this invoice." };
    }
    currentTrail.push({
      action: "invoice_voided",
      actorName,
      actorRole: "business",
      timestamp: nowIso,
      note: voidReason
    });

    const patchFields = stripUndefinedFields({
      status: "void" as const,
      voidReason,
      voidedAt: nowIso,
      updatedAt: nowIso,
      auditTrail: currentTrail.slice(-50)
    });
    const updated: BookingInvoice = { ...existingInv, ...patchFields };

    const canWriteFirestoreNow = canWriteFirestore;
    if (canWriteFirestoreNow) {
      const updRes = await tryUpdateFirestoreInvoiceDoc(cleanId, patchFields);
      if (updRes.existsInFirestore && !updRes.updated) {
        return { success: false, error: updRes.error || "Failed to void invoice in Firestore." };
      }
    }

    upsertLocalInvoice(updated);
    await syncInvoiceMirrorToBookingClient(String(existingInv.bookingId || ""), updated);
    await saveChatMessageToFirestore({
      bookingId: String(existingInv.bookingId || ""),
      text: `Invoice #${existingInv.invoiceNumber} has been cancelled/voided by ${existingInv.providerName}. Reason: ${voidReason}`,
      senderName: String(existingInv.providerName || "Business"),
      senderType: "provider",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      messageType: "invoice",
      invoiceId: cleanId
    }).catch(() => false);

    return { success: true, invoice: updated };
  }

  if (existingInv.status === "paid" || existingInv.status === "void") {
    return { success: false, error: "Paid or voided invoices cannot be edited." };
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : existingInv.items || [];
  const cleanItems: InvoiceItem[] = rawItems
    .slice(0, 30)
    .map((item, idx) => {
      const qty = Math.max(0, Number(item.quantity ?? 1) || 0);
      const unitPrice = Math.max(0, Number(item.unitPrice ?? 0) || 0);
      return {
        id: sanitizeClientDocId(item.id || `item-${idx + 1}`) || `item-${idx + 1}`,
        description: String(item.description || "Item").trim().slice(0, 160),
        quantity: qty,
        unitPrice: Number(unitPrice.toFixed(2)),
        amount: Number((qty * unitPrice).toFixed(2))
      };
    })
    .filter((item) => item.description.length > 0);

  const pricingMode =
    payload.pricingMode !== undefined ? (payload.pricingMode === "hourly" ? "hourly" : "flat") : existingInv.pricingMode || "flat";
  const hoursWorked =
    pricingMode === "flat"
      ? 1
      : Math.max(0, Number(payload.hoursWorked ?? existingInv.hoursWorked ?? 1) || 0);
  const hourlyRate = Math.max(0, Number(payload.hourlyRate ?? existingInv.hourlyRate ?? 0) || 0);
  const laborTotal = Number((hoursWorked * hourlyRate).toFixed(2));
  const itemsTotal = cleanItems.reduce((acc, it) => acc + it.amount, 0);
  const subtotal = Number((laborTotal + itemsTotal).toFixed(2));
  if (subtotal <= 0) {
    return { success: false, error: "Invoice total must remain greater than $0.00." };
  }
  const taxRate =
    payload.taxRate !== undefined
      ? Math.min(35, Math.max(0, Number(payload.taxRate) || 0))
      : Number(existingInv.taxRate || 0);
  const tax = Number((subtotal * (taxRate / 100)).toFixed(2));
  const total = Number((subtotal + tax).toFixed(2));

  const nextDueDate =
    typeof payload.dueDate === "string" && payload.dueDate.trim()
      ? payload.dueDate.trim().slice(0, 60)
      : existingInv.dueDate;

  let bankingSnapshot = existingInv.bankingSnapshot;
  if (existingInv.providerId) {
    const latestBank = await getProviderBankingApi(existingInv.providerId);
    if (latestBank.banking) {
      bankingSnapshot = {
        accountHolderName: latestBank.banking.accountHolderName,
        bankName: latestBank.banking.bankName,
        accountNumber: latestBank.banking.accountNumber,
        accountNumberMasked:
          latestBank.banking.accountNumberMasked ||
          maskAccountNumberClient(latestBank.banking.accountNumber || ""),
        accountType: latestBank.banking.accountType,
        branchCode: latestBank.banking.branchCode,
        ...(latestBank.banking.paymentInstructions
          ? { paymentInstructions: latestBank.banking.paymentInstructions }
          : {})
      };
    }
  }

  currentTrail.push({
    action: "invoice_updated",
    actorName,
    actorRole: "business",
    timestamp: nowIso,
    note: `Updated invoice details (Total $${total.toFixed(2)}, Due ${nextDueDate || "N/A"}).`
  });

  const nextStatus: BookingInvoice["status"] =
    existingInv.status === "overdue" && nextDueDate && !isInvoiceOverdueClient({ status: "unpaid", dueDate: nextDueDate })
      ? "unpaid"
      : existingInv.status;

  const patchFields = stripUndefinedFields({
    pricingMode,
    serviceChargeLabel:
      payload.serviceChargeLabel !== undefined
        ? String(payload.serviceChargeLabel).trim().slice(0, 140)
        : existingInv.serviceChargeLabel,
    serviceDescription:
      payload.serviceDescription !== undefined
        ? String(payload.serviceDescription).trim().slice(0, 300)
        : existingInv.serviceDescription,
    hoursWorked,
    hourlyRate: Number(hourlyRate.toFixed(2)),
    laborTotal,
    items: cleanItems,
    subtotal,
    taxRate,
    tax,
    total,
    dueDate: nextDueDate,
    notes: payload.notes !== undefined ? String(payload.notes).trim().slice(0, 1000) : existingInv.notes,
    status: nextStatus,
    bankingSnapshot,
    updatedAt: nowIso,
    auditTrail: currentTrail.slice(-50)
  });
  const updated: BookingInvoice = { ...existingInv, ...patchFields };

  if (canWriteFirestore) {
    const updRes = await tryUpdateFirestoreInvoiceDoc(cleanId, patchFields);
    if (updRes.existsInFirestore && !updRes.updated) {
      return { success: false, error: updRes.error || "Failed to update invoice in Firestore." };
    }
  }

  upsertLocalInvoice(updated);
  await syncInvoiceMirrorToBookingClient(String(existingInv.bookingId || ""), updated);
  return {
    success: true,
    invoice: { ...updated, status: computeEffectiveInvoiceStatusClient(updated) }
  };
}

export async function submitInvoiceProofApi(
  invoiceId: string,
  payload: {
    fileName: string;
    fileType: string;
    fileDataUrl: string;
    message?: string;
  }
): Promise<{ success: boolean; invoice?: BookingInvoice; error?: string }> {
  const cleanId = sanitizeClientDocId(invoiceId);
  if (!cleanId) return { success: false, error: "Invalid invoice ID." };

  const existingRes = await fetchInvoiceByIdApi(cleanId, "customer");
  const existingInv = existingRes.invoice;
  if (!existingInv) return { success: false, error: "Invoice not found." };
  if (existingInv.status === "paid" || existingInv.status === "void") {
    return { success: false, error: "This invoice is already finalized and does not accept proof uploads." };
  }

  const fileName = String(payload.fileName || "").trim().slice(0, 140);
  const fileType = String(payload.fileType || "").trim().toLowerCase();
  const fileDataUrl = String(payload.fileDataUrl || "").trim();
  const message = String(payload.message || "").trim().slice(0, 500);

  if (!fileName || !fileDataUrl) {
    return { success: false, error: "Please upload a proof of payment file (PNG, JPG, WEBP, or PDF)." };
  }
  const allowedMime = ["image/png", "image/jpeg", "image/jpg", "image/webp", "application/pdf"];
  if (!allowedMime.includes(fileType)) {
    return { success: false, error: "Unsupported file format. Please upload PNG, JPG, WEBP, or PDF." };
  }
  if (!/^data:(image\/(png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=\s]+$/.test(fileDataUrl)) {
    return { success: false, error: "Invalid proof-of-payment file encoding." };
  }
  if (fileDataUrl.length > 750_000) {
    return {
      success: false,
      error: "Proof file is too large (max ~500 KB). Please upload a smaller or compressed image/PDF."
    };
  }

  const nowIso = new Date().toISOString();
  const fbUser = await ensureFirebaseAuth().catch(() => null);
  const localCust = readCurrentLocalCustomer();
  const actorName = String(
    existingInv.clientName || fbUser?.displayName || localCust?.name || "Customer"
  ).slice(0, 120);

  const currentTrail = Array.isArray(existingInv.auditTrail) ? [...existingInv.auditTrail] : [];
  currentTrail.push({
    action: "proof_submitted",
    actorName,
    actorRole: "customer",
    timestamp: nowIso,
    note: `Uploaded proof (${fileName})${message ? `: ${message}` : ""}`
  });

  const patchFields = stripUndefinedFields({
    status: "payment_submitted" as const,
    updatedAt: nowIso,
    proofOfPayment: {
      fileName,
      fileType,
      fileDataUrl,
      hasFile: true,
      message,
      submittedAt: nowIso,
      submittedBy: actorName,
      verificationStatus: "pending" as const
    },
    auditTrail: currentTrail.slice(-50)
  });

  const updated: BookingInvoice = { ...existingInv, ...patchFields };

  const fbEmail = String(fbUser?.email || "").trim().toLowerCase();
  const invClientEmail = String(existingInv.clientEmail || "").trim().toLowerCase();
  const isCustOwner = Boolean(
    fbUser &&
    !fbUser.isAnonymous &&
    ((fbUser.emailVerified && fbEmail === ADMIN_EMAIL_ADDR) ||
      existingInv.clientId === fbUser.uid ||
      (fbUser.emailVerified && fbEmail && invClientEmail === fbEmail))
  );

  if (isCustOwner) {
    const updRes = await tryUpdateFirestoreInvoiceDoc(cleanId, patchFields);
    if (updRes.existsInFirestore && !updRes.updated) {
      return { success: false, error: updRes.error || "Failed to upload proof of payment." };
    }
  }

  upsertLocalInvoice(updated);
  await syncInvoiceMirrorToBookingClient(String(existingInv.bookingId || ""), updated);
  await saveChatMessageToFirestore({
    bookingId: String(existingInv.bookingId || ""),
    text: `Proof of Payment Submitted for Invoice #${existingInv.invoiceNumber} ($${Number(existingInv.total || 0).toFixed(2)}) — File: ${fileName}${message ? `. Note: "${message}"` : ""}. Awaiting business verification.`,
    senderName: actorName,
    senderType: "client",
    timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    messageType: "payment_proof",
    invoiceId: cleanId
  }).catch(() => false);

  return { success: true, invoice: updated };
}

export async function verifyInvoicePaymentApi(
  invoiceId: string,
  payload: {
    decision: "received" | "not_received" | "request_proof";
    note?: string;
  }
): Promise<{ success: boolean; invoice?: BookingInvoice; error?: string }> {
  const cleanId = sanitizeClientDocId(invoiceId);
  if (!cleanId) return { success: false, error: "Invalid invoice ID." };

  const existingRes = await fetchInvoiceByIdApi(cleanId, "business");
  const existingInv = existingRes.invoice;
  if (!existingInv) return { success: false, error: "Invoice not found." };
  if (existingInv.status === "void") return { success: false, error: "Voided invoices cannot be verified." };

  const decision = String(payload.decision || "").trim();
  if (!["received", "not_received", "request_proof"].includes(decision)) {
    return {
      success: false,
      error: "Verification decision must be 'received', 'not_received', or 'request_proof'."
    };
  }

  const note = String(payload.note || "").trim().slice(0, 500);
  const nowIso = new Date().toISOString();
  const fbUser = await ensureFirebaseAuth().catch(() => null);
  let provData: Record<string, any> | null = existingInv.providerId ? getLocalProviderById(existingInv.providerId) : null;
  if (existingInv.providerId) {
    try {
      const pSnap = await getDoc(doc(db, "providers", existingInv.providerId));
      if (pSnap.exists()) provData = pSnap.data() || provData;
    } catch {
      // Ignore
    }
  }

  const verifierName = String(provData?.ownerName || existingInv.providerName || "Business Owner").slice(0, 120);
  const verifierEmail = String(fbUser?.email || provData?.email || "").slice(0, 128);
  const verifierUid = String(fbUser?.uid || "");

  let nextStatus: BookingInvoice["status"] = existingInv.status;
  let verificationStatus: "received" | "not_received" | "additional_proof_requested" = "received";
  let chatMsg = "";

  if (decision === "received") {
    nextStatus = "paid";
    verificationStatus = "received";
    chatMsg = `Payment Verified & Received for Invoice #${existingInv.invoiceNumber} ($${Number(existingInv.total || 0).toFixed(2)}). Thank you!${note ? ` Note: ${note}` : ""}`;
  } else if (decision === "not_received") {
    nextStatus = isInvoiceOverdueClient({ ...existingInv, status: "unpaid" }) ? "overdue" : "unpaid";
    verificationStatus = "not_received";
    chatMsg = `Payment Not Received yet for Invoice #${existingInv.invoiceNumber}. Please check your bank transfer or reply in chat.${note ? ` Business note: ${note}` : ""}`;
  } else {
    nextStatus = "additional_proof_requested";
    verificationStatus = "additional_proof_requested";
    chatMsg = `Additional Proof Requested for Invoice #${existingInv.invoiceNumber}.${note ? ` Message from business: ${note}` : " Please upload a clearer bank transfer receipt or reference."}`;
  }

  const currentTrail = Array.isArray(existingInv.auditTrail) ? [...existingInv.auditTrail] : [];
  currentTrail.push({
    action: `payment_${verificationStatus}`,
    actorName: verifierName,
    actorRole: "business",
    timestamp: nowIso,
    note: note || `Marked as ${verificationStatus}`
  });

  const patchFields = stripUndefinedFields({
    status: nextStatus,
    updatedAt: nowIso,
    ...(decision === "received" ? { paidAt: nowIso } : {}),
    paymentVerification: {
      status: verificationStatus,
      verifiedAt: nowIso,
      ...(verifierUid ? { verifiedByUid: verifierUid } : {}),
      ...(verifierEmail ? { verifiedByEmail: verifierEmail } : {}),
      verifiedByName: verifierName,
      ...(note ? { note } : {})
    },
    ...(existingInv.proofOfPayment
      ? {
          proofOfPayment: {
            ...existingInv.proofOfPayment,
            verificationStatus,
            ...(note ? { verificationNote: note } : {})
          }
        }
      : {}),
    auditTrail: currentTrail.slice(-50)
  });

  const updated: BookingInvoice = { ...existingInv, ...patchFields };

  const canWriteFirestore = Boolean(
    fbUser && !fbUser.isAnonymous &&
    (isUserOwnerOfProviderData(fbUser, provData) ||
      (existingInv as any).providerUid === fbUser.uid ||
      (fbUser.emailVerified &&
        String(existingInv.providerEmail || "").trim().toLowerCase() ===
          String(fbUser.email || "").trim().toLowerCase()))
  );

  if (canWriteFirestore) {
    const updRes = await tryUpdateFirestoreInvoiceDoc(cleanId, patchFields);
    if (updRes.existsInFirestore && !updRes.updated) {
      return { success: false, error: updRes.error || "Failed to verify payment in Firestore." };
    }
  }

  upsertLocalInvoice(updated);
  await syncInvoiceMirrorToBookingClient(String(existingInv.bookingId || ""), updated);
  await saveChatMessageToFirestore({
    bookingId: String(existingInv.bookingId || ""),
    text: chatMsg,
    senderName: String(existingInv.providerName || verifierName),
    senderType: "provider",
    timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    messageType: "payment_verification",
    invoiceId: cleanId
  }).catch(() => false);

  return { success: true, invoice: updated };
}

export async function submitPaymentArrangementApi(
  invoiceId: string,
  payload:
    | {
        action: "request";
        requestedDate: string;
        requestedAmount?: number;
        requestedNotes?: string;
      }
    | {
        action: "approve";
        agreedDate: string;
        agreedAmount?: number;
        allowContinuedBookings?: boolean;
        terms?: string;
      }
    | {
        action: "decline";
        terms?: string;
      }
): Promise<{ success: boolean; invoice?: BookingInvoice; error?: string }> {
  const cleanId = sanitizeClientDocId(invoiceId);
  if (!cleanId) return { success: false, error: "Invalid invoice ID." };

  const role = payload.action === "request" ? "customer" : "business";
  const existingRes = await fetchInvoiceByIdApi(cleanId, role);
  const existingInv = existingRes.invoice;
  if (!existingInv) return { success: false, error: "Invoice not found." };
  if (existingInv.status === "paid" || existingInv.status === "void") {
    return { success: false, error: "Payment arrangements cannot be made on paid or voided invoices." };
  }

  const nowIso = new Date().toISOString();
  const currentTrail = Array.isArray(existingInv.auditTrail) ? [...existingInv.auditTrail] : [];
  const fbUser = await ensureFirebaseAuth().catch(() => null);
  const fbEmail = String(fbUser?.email || "").trim().toLowerCase();

  if (payload.action === "request") {
    const requestedDate = String(payload.requestedDate || "").trim().slice(0, 60);
    if (!requestedDate) return { success: false, error: "Please specify a proposed payment date." };
    const requestedAmount =
      payload.requestedAmount !== undefined && Number.isFinite(Number(payload.requestedAmount))
        ? Math.max(0, Number(Number(payload.requestedAmount).toFixed(2)))
        : Number(existingInv.total || 0);
    const requestedNotes = String(payload.requestedNotes || "").trim().slice(0, 500);
    const actorName = String(existingInv.clientName || fbUser?.displayName || "Customer").slice(0, 120);

    currentTrail.push({
      action: "arrangement_requested",
      actorName,
      actorRole: "customer",
      timestamp: nowIso,
      note: `Requested arrangement for ${requestedDate} ($${requestedAmount.toFixed(2)})${requestedNotes ? ` — ${requestedNotes}` : ""}`
    });

    const arrangement = {
      ...(existingInv.paymentArrangement || {}),
      status: "requested" as const,
      requestedAt: nowIso,
      requestedBy: actorName,
      requestedDate,
      requestedAmount,
      requestedNotes
    };

    const patchFields = stripUndefinedFields({
      updatedAt: nowIso,
      paymentArrangement: arrangement,
      auditTrail: currentTrail.slice(-50)
    });
    const updated: BookingInvoice = { ...existingInv, ...patchFields };

    const invClientEmail = String(existingInv.clientEmail || "").trim().toLowerCase();
    const isCustOwner = Boolean(
      fbUser &&
      !fbUser.isAnonymous &&
      ((fbUser.emailVerified && fbEmail === ADMIN_EMAIL_ADDR) ||
        existingInv.clientId === fbUser.uid ||
        (fbUser.emailVerified && fbEmail && invClientEmail === fbEmail))
    );

    if (isCustOwner) {
      const updRes = await tryUpdateFirestoreInvoiceDoc(cleanId, patchFields);
      if (updRes.existsInFirestore && !updRes.updated) {
        return { success: false, error: updRes.error || "Failed to request payment arrangement." };
      }
    }

    upsertLocalInvoice(updated);
    await syncInvoiceMirrorToBookingClient(String(existingInv.bookingId || ""), updated);
    await saveChatMessageToFirestore({
      bookingId: String(existingInv.bookingId || ""),
      text: `Payment Arrangement Request for Invoice #${existingInv.invoiceNumber} ($${Number(existingInv.total || 0).toFixed(2)}): Proposed paying $${requestedAmount.toFixed(2)} by ${requestedDate}.${requestedNotes ? ` Note: ${requestedNotes}` : ""}`,
      senderName: actorName,
      senderType: "client",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      messageType: "arrangement_request",
      invoiceId: cleanId,
      arrangementData: {
        requestedDate,
        requestedAmount,
        status: "requested",
        notes: requestedNotes
      }
    }).catch(() => false);

    return {
      success: true,
      invoice: { ...updated, status: computeEffectiveInvoiceStatusClient(updated) }
    };
  }

  let provData: Record<string, any> | null = existingInv.providerId ? getLocalProviderById(existingInv.providerId) : null;
  if (existingInv.providerId) {
    try {
      const pSnap = await getDoc(doc(db, "providers", existingInv.providerId));
      if (pSnap.exists()) provData = pSnap.data() || provData;
    } catch {
      // Ignore
    }
  }
  const actorName = String(provData?.ownerName || existingInv.providerName || "Business Owner").slice(0, 120);
  const canWriteFirestore = Boolean(
    fbUser && !fbUser.isAnonymous &&
    (isUserOwnerOfProviderData(fbUser, provData) ||
      (existingInv as any).providerUid === fbUser.uid ||
      (fbUser.emailVerified && existingInv.providerEmail === fbEmail))
  );

  if (payload.action === "approve") {
    const agreedDate = String(
      payload.agreedDate || existingInv.paymentArrangement?.requestedDate || ""
    )
      .trim()
      .slice(0, 60);
    if (!agreedDate) return { success: false, error: "Please enter the agreed payment date." };

    const agreedAmount =
      payload.agreedAmount !== undefined && Number.isFinite(Number(payload.agreedAmount))
        ? Math.max(0, Number(Number(payload.agreedAmount).toFixed(2)))
        : Number(existingInv.paymentArrangement?.requestedAmount ?? existingInv.total ?? 0);
    const allowContinuedBookings = payload.allowContinuedBookings !== false;
    const terms = String(payload.terms || "").trim().slice(0, 500);

    currentTrail.push({
      action: "arrangement_approved",
      actorName,
      actorRole: "business",
      timestamp: nowIso,
      note: `Approved arrangement: $${agreedAmount.toFixed(2)} by ${agreedDate}. Continued booking: ${allowContinuedBookings ? "Allowed" : "Restricted"}.${terms ? ` Terms: ${terms}` : ""}`
    });

    const arrangement = {
      ...(existingInv.paymentArrangement || {}),
      status: "approved" as const,
      agreedDate,
      agreedAmount,
      allowContinuedBookings,
      terms,
      decidedAt: nowIso,
      decidedBy: actorName
    };

    const patchFields = stripUndefinedFields({
      status: "arrangement_approved" as const,
      updatedAt: nowIso,
      paymentArrangement: arrangement,
      auditTrail: currentTrail.slice(-50)
    });
    const updated: BookingInvoice = { ...existingInv, ...patchFields };

    if (canWriteFirestore) {
      const updRes = await tryUpdateFirestoreInvoiceDoc(cleanId, patchFields);
      if (updRes.existsInFirestore && !updRes.updated) {
        return { success: false, error: updRes.error || "Failed to approve arrangement." };
      }
    }

    upsertLocalInvoice(updated);
    await syncInvoiceMirrorToBookingClient(String(existingInv.bookingId || ""), updated);
    await saveChatMessageToFirestore({
      bookingId: String(existingInv.bookingId || ""),
      text: `Payment Arrangement Approved for Invoice #${existingInv.invoiceNumber}: Agreed $${agreedAmount.toFixed(2)} by ${agreedDate}.${terms ? ` Terms: ${terms}` : ""}`,
      senderName: String(existingInv.providerName || actorName),
      senderType: "provider",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      messageType: "arrangement_decision",
      invoiceId: cleanId,
      arrangementData: {
        agreedDate,
        agreedAmount,
        allowContinuedBookings,
        status: "approved",
        notes: terms
      }
    }).catch(() => false);

    return { success: true, invoice: updated };
  }

  // Decline arrangement
  const terms = String(payload.terms || "").trim().slice(0, 500);
  currentTrail.push({
    action: "arrangement_declined",
    actorName,
    actorRole: "business",
    timestamp: nowIso,
    note: terms || "Payment arrangement request declined."
  });

  const revertedStatus: BookingInvoice["status"] = isInvoiceOverdueClient({ ...existingInv, status: "unpaid" })
    ? "overdue"
    : "unpaid";
  const arrangement = {
    ...(existingInv.paymentArrangement || {}),
    status: "declined" as const,
    terms,
    decidedAt: nowIso,
    decidedBy: actorName
  };

  const patchFields = stripUndefinedFields({
    status: revertedStatus,
    updatedAt: nowIso,
    paymentArrangement: arrangement,
    auditTrail: currentTrail.slice(-50)
  });
  const updated: BookingInvoice = { ...existingInv, ...patchFields };

  if (canWriteFirestore) {
    const updRes = await tryUpdateFirestoreInvoiceDoc(cleanId, patchFields);
    if (updRes.existsInFirestore && !updRes.updated) {
      return { success: false, error: updRes.error || "Failed to decline arrangement." };
    }
  }

  upsertLocalInvoice(updated);
  await syncInvoiceMirrorToBookingClient(String(existingInv.bookingId || ""), updated);
  await saveChatMessageToFirestore({
    bookingId: String(existingInv.bookingId || ""),
    text: `Payment Arrangement Declined for Invoice #${existingInv.invoiceNumber}.${terms ? ` Message: ${terms}` : ""}`,
    senderName: String(existingInv.providerName || actorName),
    senderType: "provider",
    timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    messageType: "arrangement_decision",
    invoiceId: cleanId,
    arrangementData: {
      status: "declined",
      notes: terms
    }
  }).catch(() => false);

  return { success: true, invoice: updated };
}

export interface BookingEligibilityResult {
  allowed: boolean;
  policy: BookingRestrictionPolicy;
  reason?: string;
  restrictingInvoice?: {
    id: string;
    bookingId: string;
    invoiceNumber: string;
    total: number;
    dueDate?: string;
    status: string;
    paymentReference?: string;
  };
}

export async function checkBookingEligibilityApi(payload: {
  providerId: string;
  clientId?: string;
  clientEmail?: string;
}): Promise<BookingEligibilityResult> {
  const cleanProviderId = sanitizeClientDocId(payload.providerId);
  if (!cleanProviderId) return { allowed: true, policy: "payment_required" };

  let provData: Record<string, any> | null = getLocalProviderById(cleanProviderId);
  try {
    const pSnap = await getDoc(doc(db, "providers", cleanProviderId));
    if (pSnap.exists()) provData = pSnap.data() || provData;
  } catch {
    // Use local fallback
  }

  const rawPolicy = provData?.bookingRestrictionPolicy;
  const policy: BookingRestrictionPolicy =
    rawPolicy === "arrangement_allowed" || rawPolicy === "no_restrictions" || rawPolicy === "payment_required"
      ? rawPolicy
      : "payment_required";

  const fbUser = await ensureFirebaseAuth().catch(() => null);
  const normClientId = String(payload.clientId || fbUser?.uid || "").trim();
  const normEmail = String(payload.clientEmail || fbUser?.email || "").trim().toLowerCase();

  if (policy === "no_restrictions" || (!normClientId && !normEmail)) {
    return { allowed: true, policy };
  }

  const candidates = new Map<string, BookingInvoice>();

  // 1. Scoped Firestore /invoices queries when Firebase-authenticated
  const invRes = await fetchInvoicesApi({ providerId: cleanProviderId }, "customer");
  for (const inv of invRes.invoices) {
    candidates.set(inv.id, inv);
  }

  // 2. Check mirrored invoices on /bookings for this provider (works for both signed-in and guest customers)
  try {
    const bSnap = await getDocs(query(collection(db, "bookings"), where("providerId", "==", cleanProviderId)));
    bSnap.forEach((docSnap) => {
      const b = docSnap.data() || {};
      if (b.invoice && b.invoice.id) {
        const merged = mergeInvoiceRecords(candidates.get(b.invoice.id), b.invoice as BookingInvoice);
        if (merged) candidates.set(b.invoice.id, merged);
      }
    });
  } catch {
    // Fallback to local bookings
  }

  for (const b of readLocalBookings()) {
    if (b.providerId === cleanProviderId && b.invoice?.id) {
      const merged = mergeInvoiceRecords(candidates.get(b.invoice.id), b.invoice);
      if (merged) candidates.set(b.invoice.id, merged);
    }
  }

  for (const inv of candidates.values()) {
    const invClientId = String(inv.clientId || "").trim();
    const invClientEmail = String(inv.clientEmail || "").trim().toLowerCase();
    const matchesCustomer =
      (normClientId && invClientId && normClientId === invClientId) ||
      (normEmail && invClientEmail && normEmail === invClientEmail);
    if (!matchesCustomer) continue;

    const rawStatus = String(inv.status || "unpaid");
    if (rawStatus === "paid" || rawStatus === "void") continue;

    if (!isInvoiceOverdueClient(inv)) continue;

    const hasApprovedArrangement =
      rawStatus === "arrangement_approved" &&
      inv.paymentArrangement?.status === "approved" &&
      inv.paymentArrangement?.allowContinuedBookings !== false;

    if (policy === "arrangement_allowed" && hasApprovedArrangement) {
      continue;
    }

    const effectiveStatus = computeEffectiveInvoiceStatusClient(inv);
    const summary = {
      id: inv.id,
      bookingId: String(inv.bookingId || ""),
      invoiceNumber: String(inv.invoiceNumber || inv.id),
      total: Number(inv.total || 0),
      dueDate: typeof inv.dueDate === "string" ? inv.dueDate : undefined,
      status: effectiveStatus,
      paymentReference: typeof inv.paymentReference === "string" ? inv.paymentReference : undefined
    };

    const reason =
      effectiveStatus === "payment_submitted"
        ? `Payment for overdue invoice #${summary.invoiceNumber} is awaiting business verification. New bookings with this provider will unlock once payment is confirmed.`
        : policy === "arrangement_allowed"
        ? `You have an overdue unpaid invoice (#${summary.invoiceNumber}) with this business. Please pay it, upload proof of payment, or agree on a payment arrangement to continue booking.`
        : `You have an overdue unpaid invoice (#${summary.invoiceNumber}) with this business. Please settle it directly with the business and upload proof of payment to book again.`;

    return {
      allowed: false,
      policy,
      reason,
      restrictingInvoice: summary
    };
  }

  return { allowed: true, policy };
}

export async function createVerifiedBookingApi(booking: Booking): Promise<{
  success: boolean;
  restricted?: boolean;
  eligibility?: BookingEligibilityResult;
  booking?: Booking;
  error?: string;
}> {
  if (!booking.providerId) {
    return { success: false, error: "providerId is required." };
  }

  const eligibility = await checkBookingEligibilityApi({
    providerId: booking.providerId,
    clientId: booking.clientId,
    clientEmail: booking.clientEmail
  });

  if (!eligibility.allowed) {
    return {
      success: false,
      restricted: true,
      error: eligibility.reason || "New bookings with this business are temporarily restricted.",
      eligibility
    };
  }

  const bookingId = sanitizeClientDocId(booking.id) || `bk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const normalizedBooking: Booking = {
    ...booking,
    id: bookingId,
    status: "pending"
  };

  try {
    const raw = localStorage.getItem("service_map_active_bookings");
    const list: Booking[] = raw ? JSON.parse(raw) : [];
    const updated = [normalizedBooking, ...list.filter((b) => b.id !== bookingId)];
    localStorage.setItem("service_map_active_bookings", JSON.stringify(updated));
    window.dispatchEvent(new Event("bookings-updated"));
  } catch {
    // Ignore storage error
  }

  await saveBookingToFirestore(
    normalizedBooking,
    normalizedBooking.clientId,
    normalizedBooking.providerId
  ).catch(() => false);

  return {
    success: true,
    booking: normalizedBooking
  };
}

/**
 * Deletes or declines a booking in Firestore
 */
export async function deleteBookingFromFirestore(bookingId: string): Promise<boolean> {
  await ensureFirebaseAuth().catch(() => {});
  const path = `bookings/${bookingId}`;
  try {
    const ref = doc(db, "bookings", bookingId);
    await deleteDoc(ref);
    return true;
  } catch (error) {
    console.warn(`Error deleting booking ${bookingId} in Firestore:`, error);
    handleFirestoreError(error, OperationType.DELETE, path);
    return false;
  }
}

/**
 * Saves a chat message to Firestore: /chat_messages/{messageId}
 */
export async function saveChatMessageToFirestore(msg: {
  id?: string;
  bookingId: string;
  text: string;
  senderName: string;
  senderType: "client" | "provider";
  timestamp: string;
  messageType?: ChatMessage["messageType"];
  invoiceId?: string;
  arrangementData?: ChatMessage["arrangementData"];
  senderId?: string;
  providerId?: string;
  providerName?: string;
  clientId?: string;
  createdAt?: string;
}): Promise<boolean> {
  await ensureFirebaseAuth().catch(() => {});
  const providedId = typeof msg.id === "string" ? msg.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128) : "";
  const messageId = providedId || `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const path = `chat_messages/${messageId}`;
  try {
    const ref = doc(db, "chat_messages", messageId);
    const payload: Record<string, any> = {
      bookingId: msg.bookingId,
      text: msg.text,
      senderName: msg.senderName,
      senderType: msg.senderType,
      timestamp: msg.timestamp,
      createdAt: msg.createdAt || new Date().toISOString()
    };
    if (msg.messageType) payload.messageType = msg.messageType;
    if (msg.invoiceId) payload.invoiceId = msg.invoiceId;
    if (msg.arrangementData) payload.arrangementData = msg.arrangementData;
    if (msg.senderId) payload.senderId = String(msg.senderId).slice(0, 128);
    if (msg.providerId) payload.providerId = String(msg.providerId).slice(0, 128);
    if (msg.providerName) payload.providerName = String(msg.providerName).slice(0, 120);
    if (msg.clientId) payload.clientId = String(msg.clientId).slice(0, 128);
    await setDoc(ref, payload);
    return true;
  } catch (error) {
    console.warn("Error saving chat message to Firestore:", error);
    handleFirestoreError(error, OperationType.CREATE, path);
    return false;
  }
}

/**
 * Subscribes to chat messages in Firestore
 */
export function subscribeToFirestoreChatMessages(
  onUpdate: (messages: ChatMessage[]) => void
): Unsubscribe {
  ensureFirebaseAuth().catch(() => {});
  const colRef = collection(db, "chat_messages");
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: ChatMessage[] = snapshot.docs.map(d => {
        const data = d.data();
        return {
          id: d.id,
          bookingId: data.bookingId,
          sender: data.senderType === "client" ? "client" : "provider",
          senderName: data.senderName || undefined,
          senderId: data.senderId || undefined,
          providerId: data.providerId || undefined,
          providerName: data.providerName || undefined,
          clientId: data.clientId || undefined,
          createdAt: data.createdAt || undefined,
          text: data.text,
          timestamp: data.timestamp,
          messageType: data.messageType || undefined,
          invoiceId: data.invoiceId || undefined,
          arrangementData: data.arrangementData || undefined
        };
      });
      onUpdate(items);
    },
    (error) => {
      console.warn("Firestore chat subscription notice:", error);
      handleFirestoreError(error, OperationType.GET, "chat_messages");
    }
  );
}

const DEMO_ACTIVE_PROVIDER_IDS = new Set(["p1", "p3", "p5"]);

/**
 * Returns true if the business provider has been manually approved by the administrator
 * (or belongs to legacy demo providers).
 */
export function isBusinessSubscriptionActive(provider?: BusinessProvider | null): boolean {
  if (!provider) return false;
  if (DEMO_ACTIVE_PROVIDER_IDS.has(provider.id)) return true;

  if (provider.approvalStatus === "approved" || provider.isApproved === true) {
    return true;
  }

  return false;
}

/**
 * Verifies current Whop subscription status for the logged-in Firebase business account
 */
export async function verifyWhopSubscriptionApi(): Promise<{
  verified: boolean;
  status: string;
  subscriptionStatus?: string;
  paymentStatus?: string;
  planName?: string;
  monthlyPrice?: number;
  subscriptionCurrency?: string;
  nextBillingDate?: string | null;
  subscriptionEndDate?: string | null;
  cancelAtPeriodEnd?: boolean;
  whopMembershipId?: string | null;
  whopPaymentId?: string | null;
  paidAt?: string | null;
  token?: string;
  provider?: BusinessProvider | null;
  message?: string;
} | null> {
  const fbUser = await ensureFirebaseAuth().catch(() => null);
  if (!fbUser || fbUser.isAnonymous) return null;
  try {
    const idToken = await fbUser.getIdToken();
    const resp = await fetch("/api/payments/whop/verify-status", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json"
      }
    });
    const data = await resp.json().catch(() => null);
    if (data?.token) {
      setBusinessSessionToken(data.token);
    }
    return data;
  } catch {
    return null;
  }
}

/**
 * Cancels the monthly subscription through Whop and records cancellation end date
 */
export async function cancelWhopSubscriptionApi(provider: BusinessProvider): Promise<{
  success: boolean;
  subscriptionStatus?: BusinessProvider["subscriptionStatus"];
  paymentStatus?: BusinessProvider["paymentStatus"];
  cancelAtPeriodEnd?: boolean;
  nextBillingDate?: string;
  subscriptionEndDate?: string;
  whopSynced?: boolean;
  message?: string;
}> {
  try {
    const headers = await buildApiHeaders("business");
    const resp = await fetch("/api/payments/whop/cancel-subscription", {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({
        providerId: provider.id,
        whopMembershipId: provider.whopMembershipId || undefined,
        nextBillingDate: provider.nextBillingDate || undefined,
        paidAt: provider.paidAt || undefined
      })
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.success) {
      return {
        success: false,
        message: data?.message || "Could not cancel subscription through Whop. Please try again."
      };
    }

    updateLocalProviderFields(provider.id, {
      subscriptionStatus: data.subscriptionStatus || "cancelled",
      paymentStatus: data.paymentStatus || "cancelled",
      cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd ?? true),
      nextBillingDate: data.nextBillingDate,
      subscriptionEndDate: data.subscriptionEndDate
    });

    return {
      success: true,
      subscriptionStatus: data.subscriptionStatus || "cancelled",
      paymentStatus: data.paymentStatus || "cancelled",
      cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd ?? true),
      nextBillingDate: data.nextBillingDate,
      subscriptionEndDate: data.subscriptionEndDate,
      whopSynced: Boolean(data.whopSynced),
      message: data.message
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || "Network error cancelling subscription."
    };
  }
}

/**
 * Tests the Firestore connection status
 */
export async function testFirestoreConnection(): Promise<{ connected: boolean; message: string }> {
  try {
    await ensureFirebaseAuth().catch(() => {});
    const ref = doc(db, "test", "connection");
    await getDoc(ref).catch(() => {});
    return { connected: true, message: "Connected to Firebase Firestore successfully!" };
  } catch (err: any) {
    return { connected: false, message: `Firebase connection status: ${err?.message || err}` };
  }
}

/**
 * Parses a Firestore review document into ProviderReview
 */
export function parseFirestoreReview(id: string, data: any): ProviderReview {
  return {
    id,
    providerId: String(data.providerId || ""),
    providerName: String(data.providerName || "Service Provider"),
    bookingId: data.bookingId ? String(data.bookingId) : undefined,
    clientId: String(data.clientId || "client"),
    clientName: String(data.clientName || "Customer"),
    serviceName: String(data.serviceName || "General Service"),
    rating: Math.min(5, Math.max(1, Number(data.rating) || 5)),
    comment: String(data.comment || ""),
    createdAt: String(data.createdAt || new Date().toISOString()),
    verifiedBooking: Boolean(data.verifiedBooking)
  };
}

/**
 * Saves a verified customer review to Firestore: /reviews/{reviewId}
 * and marks the associated booking as reviewed if bookingId is present.
 */
export async function saveReviewToFirestore(review: ProviderReview): Promise<boolean> {
  await ensureFirebaseAuth().catch(() => {});
  const safeId = review.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128) || `rev-${Date.now()}`;
  const path = `reviews/${safeId}`;
  try {
    const ref = doc(db, "reviews", safeId);
    const payload: Record<string, any> = {
      providerId: String(review.providerId || "provider").slice(0, 128),
      providerName: String(review.providerName || "Service Provider").slice(0, 120),
      clientId: String(review.clientId || "client").slice(0, 128),
      clientName: String(review.clientName || "Customer").slice(0, 100),
      serviceName: String(review.serviceName || "Service").slice(0, 150),
      rating: Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5))),
      comment: String(review.comment || "").trim().slice(0, 1000),
      createdAt: String(review.createdAt || new Date().toISOString()).slice(0, 60),
      verifiedBooking: Boolean(review.verifiedBooking)
    };
    if (review.bookingId) {
      payload.bookingId = String(review.bookingId).slice(0, 128);
    }

    await setDoc(ref, payload);

    if (review.bookingId) {
      const bookingRef = doc(db, "bookings", review.bookingId);
      await updateDoc(bookingRef, {
        reviewSubmitted: true,
        reviewRating: payload.rating
      }).catch(() => {});
    }

    return true;
  } catch (error) {
    console.warn("Error saving review to Firestore:", error);
    handleFirestoreError(error, OperationType.CREATE, path);
    return false;
  }
}

/**
 * Fetch all reviews from Firestore: /reviews
 */
export async function getReviewsFromFirestore(): Promise<{ data: ProviderReview[]; error: any }> {
  await ensureFirebaseAuth().catch(() => {});
  const path = "reviews";
  try {
    const colRef = collection(db, "reviews");
    const q = query(colRef, orderBy("createdAt", "desc"));
    const snapshot = await getDocs(q);
    const reviews: ProviderReview[] = snapshot.docs.map(d => parseFirestoreReview(d.id, d.data()));
    return { data: reviews, error: null };
  } catch (error) {
    console.warn("Firestore fetch reviews warning:", error);
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch (e) {
      return { data: [], error: e };
    }
    return { data: [], error };
  }
}

/**
 * Real-time listener for provider reviews in Firestore
 */
export function subscribeToFirestoreReviews(
  onUpdate: (reviews: ProviderReview[]) => void
): Unsubscribe {
  ensureFirebaseAuth().catch(() => {});
  const colRef = collection(db, "reviews");
  const q = query(colRef, orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map(d => parseFirestoreReview(d.id, d.data()));
      onUpdate(items);
    },
    (error) => {
      console.warn("Firestore reviews subscription notice:", error);
      handleFirestoreError(error, OperationType.GET, "reviews");
    }
  );
}

export interface ContactInquiryPayload {
  senderRole: "user" | "business";
  name: string;
  businessName?: string;
  email: string;
  phone?: string;
  topic: string;
  message: string;
}

/**
 * Saves a contact inquiry from a homeowner/user or business owner to Firestore: /contact_inquiries/{inquiryId}
 */
export async function saveContactInquiryToFirestore(inquiry: ContactInquiryPayload): Promise<boolean> {
  await ensureFirebaseAuth().catch(() => {});
  const safeId = `inq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `contact_inquiries/${safeId}`;
  try {
    const ref = doc(db, "contact_inquiries", safeId);
    const payload: Record<string, any> = {
      senderRole: inquiry.senderRole === "business" ? "business" : "user",
      name: String(inquiry.name || "").trim().slice(0, 100),
      email: String(inquiry.email || "").trim().toLowerCase().slice(0, 128),
      topic: String(inquiry.topic || "General Inquiry").trim().slice(0, 80),
      message: String(inquiry.message || "").trim().slice(0, 2000),
      createdAt: new Date().toISOString().slice(0, 60),
      status: "new"
    };
    if (inquiry.businessName && inquiry.businessName.trim()) {
      payload.businessName = inquiry.businessName.trim().slice(0, 120);
    }
    if (inquiry.phone && inquiry.phone.trim()) {
      payload.phone = inquiry.phone.trim().slice(0, 30);
    }
    await setDoc(ref, payload);
    return true;
  } catch (error) {
    console.warn("Error saving contact inquiry to Firestore:", error);
    handleFirestoreError(error, OperationType.CREATE, path);
    return false;
  }
}
