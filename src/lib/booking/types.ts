export const BOOKING_APPOINTMENT_STATUSES = [
  'held',
  'confirmed',
  'cancelled',
  'completed',
  'no_show',
] as const;

export type BookingAppointmentStatus = (typeof BOOKING_APPOINTMENT_STATUSES)[number];

export const BOOKING_SOURCES = ['public', 'portal', 'staff'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

/** Statuses that occupy a slot (expired holds do not). */
export const BOOKING_OCCUPYING_STATUSES: readonly BookingAppointmentStatus[] = [
  'held',
  'confirmed',
  'completed',
  'no_show',
];

export type BookingServiceRow = {
  id: number;
  tenant_id: number;
  name: string;
  description: string | null;
  duration_minutes: number;
  buffer_before_min: number;
  buffer_after_min: number;
  capacity: number;
  is_active: boolean;
  sort_order: number;
  resource_ids: number[];
};

export type BookingResourceRow = {
  id: number;
  tenant_id: number;
  name: string;
  user_id: number | null;
  max_consecutive_minutes?: number | null;
  break_minutes?: number | null;
  timezone: string;
  is_active: boolean;
  sort_order: number;
};

export type BookingAvailabilityRuleRow = {
  id: number;
  tenant_id: number;
  resource_id: number;
  weekday: number;
  start_minute: number;
  end_minute: number;
};

export type BookingBlackoutRow = {
  id: number;
  tenant_id: number;
  resource_id: number;
  start_at: Date;
  end_at: Date;
  reason: string | null;
};

export type BookingPageRow = {
  id: number;
  tenant_id: number;
  slug: string;
  title: string;
  description: string | null;
  timezone: string;
  is_active: boolean;
  cancel_policy_minutes: number;
  service_ids: number[];
};

export type BookingAppointmentRow = {
  id: number;
  tenant_id: number;
  service_id: number;
  resource_id: number;
  page_id: number | null;
  assigned_user_id?: number | null;
  status: BookingAppointmentStatus;
  start_at: Date;
  end_at: Date;
  customer_id: number | null;
  contact_id: number | null;
  guest_name: string | null;
  guest_email: string | null;
  guest_phone: string | null;
  source: BookingSource;
  hold_expires_at: Date | null;
  manage_token: string;
  notes: string | null;
  cancelled_at: Date | null;
  created_at: Date;
  updated_at: Date;
  service_name?: string;
  resource_name?: string;
};

export type BookingSlot = {
  start_at: string;
  end_at: string;
  resource_id: number;
};
