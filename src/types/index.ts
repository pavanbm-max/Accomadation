// =============================================================================
// TYPES: Hostel Accommodation Registration System
// =============================================================================

export type PaymentStatus = 
  | 'pending'
  | 'paid'
  | 'failed'
  | 'expired'
  | 'under_review'
  | 'refunded'
  | 'paid_at_desk';

export type LogicalVerificationStatus = 
  | 'NOT_SUBMITTED'
  | 'PENDING'
  | 'CONFIRMED'
  | 'REJECTED';

export type ImageUploadSource = 'student' | 'admin' | 'staff';
export type ImageType = 'payment_proof' | 'payment_receipt' | 'phonepe_screenshot' | 'profile_image' | 'other';

export interface MealSelections {
  breakfast: boolean;
  lunch: boolean;
  dinner: boolean;
}

export const MEAL_PRICES = {
  breakfast: 50,
  lunch: 60,
  dinner: 60,
} as const;

export interface RegistrationImage {
  id: string;
  student_id?: string | null;
  registration_id: string;
  storage_bucket: string;
  storage_path: string;
  image_type: ImageType;
  upload_source: ImageUploadSource;
  uploaded_by?: string | null;
  original_file_size?: number | null;
  compressed_file_size?: number | null;
  compression_percentage?: number | null;
  image_format?: string | null;
  image_width?: number | null;
  image_height?: number | null;
  sha256_hash?: string | null;
  created_at: string;
  signedUrl?: string;
}

export type UserRole = 'admin' | 'volunteer';

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  created_at: string;
  email?: string;
}

export interface Settings {
  id: number;
  per_night_fee: number;
  flat_fee: number;
  payments_enabled: boolean;
  expiry_minutes: number;
  refund_policy_text: string;
  updated_at: string;
}

export interface PublicSettings {
  per_night_fee: number;
  flat_fee: number;
  payments_enabled: boolean;
  expiry_minutes: number;
  refund_policy_text: string;
}

export interface Registration {
  id: string;
  reference_id: string;
  scan_token: string;
  full_name: string;
  phone: string;
  email: string;
  gender?: string;
  college_or_organisation?: string;
  emergency_contact?: string;
  room_number?: string | null;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  rate_per_night: number;
  flat_fee: number;
  amount: number;
  payment_status: PaymentStatus;
  payment_method?: string | null;
  transaction_id?: string | null;
  gateway_order_id?: string | null;
  paid_at?: string | null;
  admin_note?: string | null;
  refund_reason?: string | null;
  screenshot_path?: string | null;
  screenshot_review_reason?: string | null;
  checked_in_at?: string | null;
  checked_in_by?: string | null;
  meals?: MealSelections;
  meals_total?: number;
  created_at: string;
  expires_at: string;
}

export interface PublicRegistration {
  id?: string;
  referenceId: string;
  scanToken: string;
  fullName: string;
  email: string;
  phone: string;
  gender?: string;
  emergencyContact?: string;
  roomNumber?: string | null;
  collegeOrOrganisation?: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  ratePerNight: number;
  flatFee: number;
  amount: number;
  paymentStatus: PaymentStatus;
  paymentMethod?: string | null;
  transactionId?: string | null;
  paidAt?: string | null;
  createdAt: string;
  expiresAt: string;
  checkedInAt?: string | null;
  checkedInByName?: string | null;
  screenshotPath?: string | null;
  screenshotReviewReason?: string | null;
  refundPolicyText?: string;
  isPaid: boolean;
  teamMembersCount?: number;
  isTeamLeader?: boolean;
  teamBatchId?: string | null;
  adminNote?: string | null;
  meals?: MealSelections;
  mealsTotal?: number;
  teamMembers?: Array<{
    id: string;
    referenceId: string;
    scanToken: string;
    fullName: string;
    email: string;
    phone: string;
    gender?: string;
    roomNumber?: string | null;
    amount?: number;
    paymentStatus?: PaymentStatus;
    isPaid?: boolean;
  }>;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmailOutboxItem {
  id: string;
  registration_id: string;
  to_email: string;
  subject: string;
  body_html: string;
  type: 'confirmation' | 'refund' | 'other';
  status: 'queued' | 'sent' | 'failed';
  created_at: string;
}

export interface DashboardStats {
  total_collected: number;
  paid_count: number;
  unpaid_count: number;
  under_review_count: number;
  refunded_count: number;
}
