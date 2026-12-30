export const CATEGORIES = [
  'Road Damage',
  'Garbage',
  'Streetlight',
  'Water Leakage',
  'Drainage',
  'Other',
] as const;

export type IssueCategory = (typeof CATEGORIES)[number];

export const SEVERITIES = ['Low', 'Medium', 'High'] as const;
export type IssueSeverity = (typeof SEVERITIES)[number];

export const STATUSES = ['Pending', 'In Progress', 'Resolved'] as const;
export type IssueStatus = (typeof STATUSES)[number];

export const MAX_PHOTO_BYTES = 500 * 1024;
export const DUPLICATE_RADIUS_METERS = 100;

export const ALLOWED_STATUS_TRANSITIONS: Record<IssueStatus, readonly IssueStatus[]> = {
  Pending: ['Pending', 'In Progress', 'Resolved'],
  'In Progress': ['In Progress', 'Resolved'],
  Resolved: ['Resolved'],
};

export interface StatusHistoryEntry {
  status: IssueStatus;
  note: string;
  updatedAt: string;
  updatedBy: 'Citizen' | 'Admin';
}

export interface PublicIssue {
  id: string;
  title: string;
  description: string;
  category: IssueCategory;
  severity: IssueSeverity;
  status: IssueStatus;
  latitude: number;
  longitude: number;
  landmark: string;
  supporters: number;
  createdAt: string;
  updatedAt: string;
  hasBeforePhoto: boolean;
  hasAfterPhoto: boolean;
  beforePhotoUrl: string | null;
  afterPhotoUrl: string | null;
  history: StatusHistoryEntry[];
  aiAssisted: boolean;
}

export interface AdminIssue extends PublicIssue {
  reporterName: string;
  reporterEmail: string;
}

export interface IssueStats {
  total: number;
  pending: number;
  inProgress: number;
  resolved: number;
  totalSupporters: number;
  byCategory: Record<IssueCategory, number>;
}

export interface AIAnalysisResult {
  isCivicIssue: boolean;
  warning: string;
  category: IssueCategory;
  severity: IssueSeverity;
  title: string;
  description: string;
  confidenceNote: string;
}

export interface NearbyIssue extends PublicIssue {
  distanceMeters: number;
}

export function isValidCategory(val: unknown): val is IssueCategory {
  return typeof val === 'string' && (CATEGORIES as readonly string[]).includes(val);
}

export function isValidSeverity(val: unknown): val is IssueSeverity {
  return typeof val === 'string' && (SEVERITIES as readonly string[]).includes(val);
}

export function isValidStatus(val: unknown): val is IssueStatus {
  return typeof val === 'string' && (STATUSES as readonly string[]).includes(val);
}

export function severityRank(severity: IssueSeverity): number {
  if (severity === 'High') return 3;
  if (severity === 'Medium') return 2;
  return 1;
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function isValidDataUrlImage(dataUrl: string): boolean {
  if (typeof dataUrl !== 'string') return false;
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl);
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return Infinity;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}
