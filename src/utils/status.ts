export const REQUEST_STATUSES = [
  "REQUESTED", "APPROVED", "REJECTED", "SCHEDULED", "COLLECTED",
  "AWAITING_PAYMENT", "PAID", "COMPLETED", "CANCELLED",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const PAYMENT_STATUSES = ["UNPAID", "PENDING", "PAID", "FAILED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PROCESSING_STATUSES = ["PENDING", "PROCESSED"] as const;

// কোন স্ট্যাটাস থেকে কোথায় যাওয়া যাবে
const TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  REQUESTED: ["APPROVED", "REJECTED", "CANCELLED"],
  APPROVED: ["SCHEDULED", "REJECTED", "CANCELLED"],
  SCHEDULED: ["COLLECTED", "CANCELLED"],
  COLLECTED: ["AWAITING_PAYMENT"],
  AWAITING_PAYMENT: ["PAID"],
  PAID: ["COMPLETED"],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

export const canTransition = (from: RequestStatus, to: RequestStatus) =>
  TRANSITIONS[from].includes(to);