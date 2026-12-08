export type MembershipPlanBookingBenefitRow = {
  id: number;
  tenant_id: number;
  plan_id: number;
  booking_service_id: number;
  member_only: boolean;
  included_per_period: number | null;
  discount_percent: number;
  created_at: Date;
  updated_at: Date;
};

export type MembershipEnrollmentRow = {
  id: number;
  tenant_id: number;
  customer_id: number | null;
  contact_id: number | null;
  plan_id: number;
  status: string;
  starts_at: Date;
  current_period_start: Date | null;
  current_period_end: Date | null;
  source: string;
  recurring_subscription_id: number | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
  plan_name?: string;
};
