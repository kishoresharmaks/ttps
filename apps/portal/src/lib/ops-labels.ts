const TICKET_KIND_LABELS: Record<string, string> = {
  MODERATION_APPEAL: 'Farm Listing Appeal',
  SAFETY_INCIDENT: 'Safety Issue',
  CUSTOMER_COMPLAINT: 'Visitor Complaint',
  LISTING_QUALITY: 'Farm Details & Quality',
};

const TICKET_PRIORITY_LABELS: Record<string, string> = {
  LOW: 'Low',
  MEDIUM: 'Normal',
  HIGH: 'High',
  CRITICAL: 'Urgent',
};

const TICKET_STATUS_LABELS: Record<string, string> = {
  OPEN: 'New',
  IN_REVIEW: 'Being Checked',
  RESOLVED: 'Resolved',
  DISMISSED: 'Closed (No Action)',
};

const RISK_ALERT_LABELS: Record<string, string> = {
  DUPLICATE_CONTACT_PHONE: 'Same Phone Number on Another Farm',
  DUPLICATE_FARM_NAME: 'Similar Farm Name Found',
  PROXIMITY_COLLISION: 'Very Close to Another Farm',
  MISSING_COORDINATES: 'Map Location Missing',
};

const REVISION_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Waiting for Admin',
  APPROVED: 'Approved',
  REJECTED: 'Declined',
};

const DDDP_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  SUSPENDED: 'Paused',
};

const BOOKING_STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: 'Waiting for Payment',
  ARRIVAL_RESERVED: 'Arrival Reserved (Pay at Farm)',
  CONFIRMED: 'Confirmed',
  CHECKED_IN: 'Checked In',
  CHECKED_OUT: 'Checked Out',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  REFUNDED: 'Refunded',
  FAILED: 'Payment Failed',
};

const QR_PASS_STATUS_LABELS: Record<string, string> = {
  ISSUED: 'Ready for Entry',
  CHECKED_IN: 'Checked In at Gate',
  CHECKED_OUT: 'Checked Out',
  REVOKED: 'Cancelled',
};

const REVISION_FIELD_LABELS: Record<string, string> = {
  name: 'Farm Name',
  nameTa: 'Farm Name (Tamil)',
  story: 'Farm Story',
  storyTa: 'Farm Story (Tamil)',
  description: 'Description',
  descriptionTa: 'Description (Tamil)',
  address: 'Address',
  villageArea: 'Village / Locality',
  city: 'Town / City',
  taluk: 'Taluk',
  pincode: 'PIN Code',
  latitude: 'Latitude (GPS)',
  longitude: 'Longitude (GPS)',
  roadAccessInfo: 'How to Reach the Farm',
  parkingInfo: 'Parking Information',
  diningAreaInfo: 'Dining Area Details',
  farmStaySummary: 'Stay Details',
  publicContactPhone: 'Public Phone Number',
  publicContactWhatsapp: 'Public WhatsApp Number',
};

export function formatTicketKindLabel(kind: string): string {
  return TICKET_KIND_LABELS[kind] ?? kind;
}

export function formatTicketPriorityLabel(priority: string): string {
  return TICKET_PRIORITY_LABELS[priority] ?? priority;
}

export function formatTicketStatusLabel(status: string): string {
  return TICKET_STATUS_LABELS[status] ?? status;
}

export function formatRiskAlertLabel(code: string): string {
  return RISK_ALERT_LABELS[code] ?? code;
}

export function formatRevisionStatusLabel(status: string): string {
  return REVISION_STATUS_LABELS[status] ?? status;
}

export function formatDddpStatusLabel(status: string): string {
  return DDDP_STATUS_LABELS[status] ?? status;
}

export function formatBookingStatusLabel(status: string): string {
  return BOOKING_STATUS_LABELS[status] ?? status;
}

export function formatQrPassStatusLabel(status: string): string {
  return QR_PASS_STATUS_LABELS[status] ?? status;
}

export function formatRevisionFieldLabel(fieldKey: string): string {
  return REVISION_FIELD_LABELS[fieldKey] ?? fieldKey;
}

export function formatActorRoleLabel(role: string): string {
  if (role === 'STAFF') return 'Operations Staff';
  if (role === 'ADMIN') return 'Administrator';
  return role;
}

export function formatPartnerOwnershipLabel(
  partnerType?: string | null,
  partnerBrandName?: string | null
): string {
  if (partnerType === 'FRANCHISE') return 'TTPS Franchise Partner';
  if (partnerType === 'INDEPENDENT') {
    return partnerBrandName ? `Partner: ${partnerBrandName}` : 'Independent Partner';
  }
  return 'Farmer Homestead';
}

const STAFF_PERMISSION_LABELS: Record<string, string> = {
  'farm.approve': 'Approve Farms',
  'farm.suspend': 'Pause Farms (Urgent)',
  'dddp.assign': 'Assign Field Coordinators',
  'dddp.reassign': 'Change / End Coordinators',
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  DDDP_FIELD_NOTE_ADDED: 'Saved Field Visit Note',
  DDDP_RECOMMENDED_EDIT_SUBMITTED: 'Suggested Farm Details Update',
  DDDP_MEDIA_UPLOADED: 'Uploaded Farm Photo',
};

export function formatStaffPermissionLabel(permissionKey: string): string {
  return STAFF_PERMISSION_LABELS[permissionKey] ?? permissionKey;
}

export function formatAuditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}
