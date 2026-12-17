export interface ServiceCategory {
  id: string;
  name: string;
  iconName: string;
  description: string;
  services: string[];
}

export type BookingRestrictionPolicy =
  | 'payment_required'
  | 'arrangement_allowed'
  | 'no_restrictions';

export interface BusinessBankingDetails {
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  accountNumberMasked?: string;
  accountType: string;
  branchCode: string;
  paymentInstructions?: string;
  updatedAt?: string;
}

export interface BusinessProvider {
  id: string;
  name: string;
  category: string;
  rating: number;
  reviewsCount: number;
  priceHour: number;
  responseTime: string;
  phone: string;
  lat: number;
  lng: number;
  featured?: boolean;
  email?: string;
  password?: string;
  ownerName?: string;
  isOffline?: boolean;
  isBusy?: boolean;
  address?: string;
  approvalStatus?: 'pending' | 'pending_review' | 'approved' | 'rejected';
  isApproved?: boolean;
  serviceRadiusKm?: number;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectedBy?: string;
  applicationDate?: string;
  createdAt?: string;
  accessRequestedAt?: string;
  accessRequestedByUid?: string;
  accessRequestedEmail?: string;
  planName?: string;
  planAmount?: number;
  monthlyPrice?: number;
  subscriptionCurrency?: string;
  planId?: string;
  subscriptionStatus?: 'active' | 'pending' | 'failed' | 'cancelled' | 'inactive';
  paymentStatus?: 'paid' | 'unverified' | 'pending' | 'failed' | 'cancelled';
  paymentReference?: string;
  paymentMode?: 'test' | 'live';
  whopPaymentId?: string;
  whopMembershipId?: string;
  paidAt?: string;
  nextBillingDate?: string;
  subscriptionEndDate?: string;
  cancelAtPeriodEnd?: boolean;
  cancellationRequested?: boolean;
  cancellationReason?: string;
  cancellationRequestedAt?: string;
  cancellationRequestedByEmail?: string;
  cancellationRequestStatus?: 'pending' | 'approved' | 'declined';
  updatedAt?: string;
  firebaseUid?: string;
  placeId?: string;
  suburb?: string;
  city?: string;
  postalCode?: string;
  hasBankingDetails?: boolean;
  bookingRestrictionPolicy?: BookingRestrictionPolicy;
  logoUrl?: string;
  profileImageUrl?: string;
  notificationPrefs?: {
    newBookings?: boolean;
    messages?: boolean;
    invoicePayments?: boolean;
    jobReminders?: boolean;
  };
  deletedChatCutoffs?: Record<string, number>;
}

export interface CustomerLocationData {
  address: string;
  lat: number;
  lng: number;
  placeId?: string;
  suburb?: string;
  city?: string;
  postalCode?: string;
  updatedAt?: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export type InvoiceStatus =
  | 'unpaid'
  | 'overdue'
  | 'payment_submitted'
  | 'additional_proof_requested'
  | 'arrangement_approved'
  | 'paid'
  | 'void';

export interface InvoiceBankingSnapshot {
  accountHolderName: string;
  bankName: string;
  accountNumberMasked: string;
  accountNumber?: string;
  accountType: string;
  branchCode: string;
  paymentInstructions?: string;
}

export interface InvoiceProofOfPayment {
  fileName: string;
  fileType: string;
  fileDataUrl?: string;
  hasFile?: boolean;
  message?: string;
  submittedAt: string;
  submittedBy: string;
  verificationStatus?: 'pending' | 'received' | 'not_received' | 'additional_proof_requested';
  verificationNote?: string;
}

export interface InvoicePaymentVerification {
  status: 'received' | 'not_received' | 'additional_proof_requested';
  verifiedAt: string;
  verifiedByUid?: string;
  verifiedByEmail?: string;
  verifiedByName?: string;
  note?: string;
}

export interface InvoicePaymentArrangement {
  status: 'requested' | 'approved' | 'declined';
  requestedAt?: string;
  requestedBy?: string;
  requestedDate?: string;
  requestedAmount?: number;
  requestedNotes?: string;
  agreedDate?: string;
  agreedAmount?: number;
  allowContinuedBookings?: boolean;
  terms?: string;
  decidedAt?: string;
  decidedBy?: string;
}

export interface InvoiceAuditEntry {
  action: string;
  actorName: string;
  actorRole: 'business' | 'customer' | 'system' | 'admin';
  timestamp: string;
  note?: string;
}

export interface BookingInvoice {
  id: string;
  bookingId: string;
  invoiceNumber: string;
  paymentReference?: string;
  providerId?: string;
  providerName?: string;
  providerEmail?: string;
  providerPhone?: string;
  providerAddress?: string;
  clientId?: string;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  clientAddress?: string;
  serviceName?: string;
  serviceDescription?: string;
  createdAt: string;
  updatedAt?: string;
  dueDate?: string;
  sentAt?: string;
  pricingMode?: 'flat' | 'hourly';
  serviceChargeLabel?: string;
  hoursWorked: number;
  hourlyRate: number;
  laborTotal: number;
  items: InvoiceItem[];
  subtotal: number;
  taxRate?: number;
  tax: number;
  total: number;
  notes?: string;
  status: InvoiceStatus;
  paidAt?: string;
  paymentMethod?: string;
  bankingSnapshot?: InvoiceBankingSnapshot;
  proofOfPayment?: InvoiceProofOfPayment;
  paymentVerification?: InvoicePaymentVerification;
  paymentArrangement?: InvoicePaymentArrangement;
  auditTrail?: InvoiceAuditEntry[];
  voidReason?: string;
  voidedAt?: string;
}

export interface Booking {
  id: string;
  serviceName: string;
  providerName: string;
  providerPhone: string;
  priceHour: number;
  status: 'pending' | 'accepted' | 'en_route' | 'in_progress' | 'completed' | 'declined' | 'cancelled';
  scheduledTime: string;
  scheduledAt?: string;
  scheduledAtMs?: number;
  createdAt?: string;
  address: string;
  notes: string;
  etaMinutes?: number;
  clientId?: string;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  clientAddress?: string;
  clientLat?: number;
  clientLng?: number;
  providerId?: string;
  providerLat?: number;
  providerLng?: number;
  completedAt?: string;
  clientNotifiedOfCompletion?: boolean;
  invoice?: BookingInvoice;
  reviewSubmitted?: boolean;
  reviewRating?: number;
}

export interface ChatMessage {
  id: string;
  bookingId: string;
  sender: 'client' | 'provider';
  senderName?: string;
  senderId?: string;
  providerId?: string;
  providerName?: string;
  clientId?: string;
  createdAt?: string;
  text: string;
  timestamp: string;
  isSystemNotice?: boolean;
  messageType?:
    | 'text'
    | 'invoice'
    | 'payment_proof'
    | 'payment_verification'
    | 'arrangement_request'
    | 'arrangement_decision';
  invoiceId?: string;
  arrangementData?: {
    requestedDate?: string;
    requestedAmount?: number;
    agreedDate?: string;
    agreedAmount?: number;
    allowContinuedBookings?: boolean;
    status?: string;
    notes?: string;
  };
}

export interface ProviderReview {
  id: string;
  providerId: string;
  providerName: string;
  bookingId?: string;
  clientId: string;
  clientName: string;
  serviceName: string;
  rating: number;
  comment: string;
  createdAt: string;
  verifiedBooking?: boolean;
}
