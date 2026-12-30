import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  CATEGORIES,
  DUPLICATE_RADIUS_METERS,
  estimateDataUrlBytes,
  haversineDistanceMeters,
  isValidDataUrlImage,
  MAX_PHOTO_BYTES,
  severityRank,
} from '../shared/types.ts';
import type {
  AdminIssue,
  IssueCategory,
  IssueSeverity,
  IssueStats,
  IssueStatus,
  NearbyIssue,
  PublicIssue,
  StatusHistoryEntry,
} from '../shared/types.ts';

interface StoredIssue {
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
  supporterTokens: string[];
  createdAt: string;
  updatedAt: string;
  hasBeforePhoto: boolean;
  hasAfterPhoto: boolean;
  beforeAssetPath?: string;
  afterAssetPath?: string;
  history: StatusHistoryEntry[];
  aiAssisted: boolean;
}

interface ContactRecord {
  reporterName: string;
  reporterEmail: string;
}

interface StoredPhotoDocument {
  issueId: string;
  kind: 'before' | 'after';
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
  savedAt: string;
}

export interface AdminCredentialRecord {
  salt: string;
  hash: string;
  createdAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PHOTOS_DIR = path.resolve(DATA_DIR, 'photos');
const ISSUES_FILE = path.resolve(DATA_DIR, 'issues.json');
const CONTACTS_FILE = path.resolve(DATA_DIR, 'contacts.json');
const ADMIN_FILE = path.resolve(DATA_DIR, 'admin.json');

const SAFE_ID_PATTERN = /^CL-[A-Z0-9]{6}$/;

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PHOTOS_DIR, { recursive: true });
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureDirs();
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function generateComplaintId(existingIds: Set<string>): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = 'CL-';
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    if (!existingIds.has(code)) {
      return code;
    }
  }
  return `CL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function safePhotoPath(issueId: string, kind: 'before' | 'after'): string {
  if (!SAFE_ID_PATTERN.test(issueId)) {
    throw new Error('Invalid issue identifier.');
  }
  const fileName = `${issueId}-${kind}.json`;
  const resolved = path.resolve(PHOTOS_DIR, fileName);
  if (!resolved.startsWith(PHOTOS_DIR + path.sep)) {
    throw new Error('Invalid photo storage path.');
  }
  return resolved;
}

function buildSeedData(): { issues: StoredIssue[]; contacts: Record<string, ContactRecord> } {
  const now = Date.now();
  const daysAgo = (days: number) => new Date(now - days * 86400_000).toISOString();

  const issues: StoredIssue[] = [
    {
      id: 'CL-8K4P2M',
      title: 'Deep pothole near Elm Street curb',
      description:
        'A wide, deep pothole with crumbling asphalt sits in the southbound lane near the storm grate. Drivers swerve to avoid it, creating a hazard for cyclists and compact vehicles.',
      category: 'Road Damage',
      severity: 'High',
      status: 'Resolved',
      latitude: 51.5082,
      longitude: -0.1258,
      landmark: 'Outside 42 Elm Street, south of the bus shelter',
      supporters: 19,
      supporterTokens: [],
      createdAt: daysAgo(9),
      updatedAt: daysAgo(2),
      hasBeforePhoto: true,
      hasAfterPhoto: true,
      beforeAssetPath: '/src/assets/images/issue_pothole_before_1798619653915.jpg',
      afterAssetPath: '/src/assets/images/issue_pothole_after_1798619654056.jpg',
      aiAssisted: true,
      history: [
        {
          status: 'Pending',
          note: 'Report submitted by citizen with photo and GPS location.',
          updatedAt: daysAgo(9),
          updatedBy: 'Citizen',
        },
        {
          status: 'In Progress',
          note: 'Road crew inspected site and scheduled cold-mix excavation and asphalt patching.',
          updatedAt: daysAgo(5),
          updatedBy: 'Admin',
        },
        {
          status: 'Resolved',
          note: 'Full asphalt patch completed and compacted flush with the curb. Lane reopened.',
          updatedAt: daysAgo(2),
          updatedBy: 'Admin',
        },
      ],
    },
    {
      id: 'CL-5N9R3T',
      title: 'Overflowing sidewalk garbage bin',
      description:
        'Municipal metal refuse bin is completely full with multiple black trash bags piled around the base on the corner pavement, obstructing pedestrian access.',
      category: 'Garbage',
      severity: 'Medium',
      status: 'Pending',
      latitude: 51.5056,
      longitude: -0.1221,
      landmark: 'Corner of Market Street beside the bakery entrance',
      supporters: 14,
      supporterTokens: [],
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
      hasBeforePhoto: true,
      hasAfterPhoto: false,
      beforeAssetPath: '/src/assets/images/issue_garbage_overflow_1798619654921.jpg',
      aiAssisted: true,
      history: [
        {
          status: 'Pending',
          note: 'Report submitted by citizen with photo and GPS location.',
          updatedAt: daysAgo(3),
          updatedBy: 'Citizen',
        },
      ],
    },
    {
      id: 'CL-2V7W6H',
      title: 'Tilted streetlight with broken glass housing',
      description:
        'Corner streetlight pole is leaning sharply over the curb with shattered glass in the lamp casing and no illumination after dusk.',
      category: 'Streetlight',
      severity: 'High',
      status: 'In Progress',
      latitude: 51.5098,
      longitude: -0.1304,
      landmark: 'Marktstraße & Regent Lane crosswalk',
      supporters: 27,
      supporterTokens: [],
      createdAt: daysAgo(4),
      updatedAt: daysAgo(1),
      hasBeforePhoto: true,
      hasAfterPhoto: false,
      beforeAssetPath: '/src/assets/images/issue_streetlight_damaged_1798619655015.jpg',
      aiAssisted: true,
      history: [
        {
          status: 'Pending',
          note: 'Report submitted by citizen with dusk photograph.',
          updatedAt: daysAgo(4),
          updatedBy: 'Citizen',
        },
        {
          status: 'In Progress',
          note: 'Electrical maintenance team cordoned off the pole base and ordered a replacement mast head.',
          updatedAt: daysAgo(1),
          updatedBy: 'Admin',
        },
      ],
    },
    {
      id: 'CL-7C3M9Q',
      title: 'Blocked roadside drainage grate pooling rainwater',
      description:
        'Storm drain grate is clogged with compacted leaves and silt, causing rainwater to pool across half of the pedestrian crossing.',
      category: 'Drainage',
      severity: 'Medium',
      status: 'Pending',
      latitude: 51.5038,
      longitude: -0.1286,
      landmark: 'Opposite Southgate Library entrance',
      supporters: 9,
      supporterTokens: [],
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
      hasBeforePhoto: false,
      hasAfterPhoto: false,
      aiAssisted: false,
      history: [
        {
          status: 'Pending',
          note: 'Report submitted by citizen.',
          updatedAt: daysAgo(2),
          updatedBy: 'Citizen',
        },
      ],
    },
    {
      id: 'CL-4J6D8B',
      title: 'Continuous clean water leak near valve box',
      description:
        'Clear water is steadily seeping up from a cracked pavement joint beside the utility valve cover and running down the gutter.',
      category: 'Water Leakage',
      severity: 'High',
      status: 'In Progress',
      latitude: 51.5071,
      longitude: -0.1195,
      landmark: 'Junction of River Walk and Oak Avenue',
      supporters: 16,
      supporterTokens: [],
      createdAt: daysAgo(1),
      updatedAt: daysAgo(0.5),
      hasBeforePhoto: false,
      hasAfterPhoto: false,
      aiAssisted: false,
      history: [
        {
          status: 'Pending',
          note: 'Report submitted by citizen.',
          updatedAt: daysAgo(1),
          updatedBy: 'Citizen',
        },
        {
          status: 'In Progress',
          note: 'Water utility leak-detection crew dispatched to isolate the service line.',
          updatedAt: daysAgo(0.5),
          updatedBy: 'Admin',
        },
      ],
    },
  ];

  const contacts: Record<string, ContactRecord> = {
    'CL-8K4P2M': { reporterName: 'Sample Citizen A', reporterEmail: 'sample-a@example.com' },
    'CL-5N9R3T': { reporterName: 'Sample Citizen B', reporterEmail: '' },
    'CL-2V7W6H': { reporterName: 'Sample Citizen C', reporterEmail: 'sample-c@example.com' },
    'CL-7C3M9Q': { reporterName: 'Sample Citizen D', reporterEmail: '' },
    'CL-4J6D8B': { reporterName: 'Sample Citizen E', reporterEmail: 'sample-e@example.com' },
  };

  return { issues, contacts };
}

export function initStore(): void {
  ensureDirs();
  if (!fs.existsSync(ISSUES_FILE)) {
    const seed = buildSeedData();
    writeJsonAtomic(ISSUES_FILE, seed.issues);
    writeJsonAtomic(CONTACTS_FILE, seed.contacts);
  }
}

function toPublicIssue(issue: StoredIssue): PublicIssue {
  return {
    id: issue.id,
    title: issue.title,
    description: issue.description,
    category: issue.category,
    severity: issue.severity,
    status: issue.status,
    latitude: issue.latitude,
    longitude: issue.longitude,
    landmark: issue.landmark,
    supporters: issue.supporters,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
    hasBeforePhoto: issue.hasBeforePhoto,
    hasAfterPhoto: issue.hasAfterPhoto,
    beforePhotoUrl: issue.hasBeforePhoto ? `/api/photos/${issue.id}/before` : null,
    afterPhotoUrl: issue.hasAfterPhoto ? `/api/photos/${issue.id}/after` : null,
    history: issue.history,
    aiAssisted: issue.aiAssisted,
  };
}

function loadIssues(): StoredIssue[] {
  initStore();
  return readJsonFile<StoredIssue[]>(ISSUES_FILE, []);
}

function loadContacts(): Record<string, ContactRecord> {
  initStore();
  return readJsonFile<Record<string, ContactRecord>>(CONTACTS_FILE, {});
}

export function savePhotoDocument(
  issueId: string,
  kind: 'before' | 'after',
  dataUrl: string
): void {
  if (!isValidDataUrlImage(dataUrl)) {
    throw new Error('Photo must be a valid JPEG, PNG, or WebP image.');
  }
  const sizeBytes = estimateDataUrlBytes(dataUrl);
  if (sizeBytes > MAX_PHOTO_BYTES) {
    throw new Error('Compressed photo must be under 500 KB.');
  }
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,/.exec(dataUrl);
  const mimeType = match ? match[1].replace('image/jpg', 'image/jpeg') : 'image/jpeg';
  const doc: StoredPhotoDocument = {
    issueId,
    kind,
    mimeType,
    dataUrl,
    sizeBytes,
    savedAt: new Date().toISOString(),
  };
  writeJsonAtomic(safePhotoPath(issueId, kind), doc);
}

export function getPhotoAsset(
  issueId: string,
  kind: 'before' | 'after'
): { redirectUrl?: string; mimeType?: string; buffer?: Buffer } | null {
  if (!SAFE_ID_PATTERN.test(issueId)) return null;
  const issues = loadIssues();
  const issue = issues.find((item) => item.id === issueId);
  if (!issue) return null;

  const assetPath = kind === 'before' ? issue.beforeAssetPath : issue.afterAssetPath;
  if (assetPath) {
    return { redirectUrl: assetPath };
  }

  const filePath = safePhotoPath(issueId, kind);
  const doc = readJsonFile<StoredPhotoDocument | null>(filePath, null);
  if (!doc || !doc.dataUrl) return null;
  const commaIdx = doc.dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const buffer = Buffer.from(doc.dataUrl.slice(commaIdx + 1), 'base64');
  return { mimeType: doc.mimeType || 'image/jpeg', buffer };
}

export function getIssueStats(): IssueStats {
  const issues = loadIssues();
  const byCategory: Record<IssueCategory, number> = {
    'Road Damage': 0,
    Garbage: 0,
    Streetlight: 0,
    'Water Leakage': 0,
    Drainage: 0,
    Other: 0,
  };
  let pending = 0;
  let inProgress = 0;
  let resolved = 0;
  let totalSupporters = 0;

  for (const issue of issues) {
    if (issue.status === 'Pending') pending++;
    else if (issue.status === 'In Progress') inProgress++;
    else if (issue.status === 'Resolved') resolved++;
    totalSupporters += issue.supporters;
    if ((CATEGORIES as readonly string[]).includes(issue.category)) {
      byCategory[issue.category]++;
    }
  }

  return {
    total: issues.length,
    pending,
    inProgress,
    resolved,
    totalSupporters,
    byCategory,
  };
}

export function listPublicIssues(filters?: {
  category?: string;
  status?: string;
  severity?: string;
}): PublicIssue[] {
  const issues = loadIssues();
  return issues
    .filter((issue) => {
      if (filters?.category && filters.category !== 'All' && issue.category !== filters.category) {
        return false;
      }
      if (filters?.status && filters.status !== 'All' && issue.status !== filters.status) {
        return false;
      }
      if (filters?.severity && filters.severity !== 'All' && issue.severity !== filters.severity) {
        return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(toPublicIssue);
}

export function listAdminIssues(filters?: {
  category?: string;
  status?: string;
  severity?: string;
}): AdminIssue[] {
  const issues = loadIssues();
  const contacts = loadContacts();

  return issues
    .filter((issue) => {
      if (filters?.category && filters.category !== 'All' && issue.category !== filters.category) {
        return false;
      }
      if (filters?.status && filters.status !== 'All' && issue.status !== filters.status) {
        return false;
      }
      if (filters?.severity && filters.severity !== 'All' && issue.severity !== filters.severity) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const sevDiff = severityRank(b.severity) - severityRank(a.severity);
      if (sevDiff !== 0) return sevDiff;
      const supDiff = b.supporters - a.supporters;
      if (supDiff !== 0) return supDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    })
    .map((issue) => {
      const contact = contacts[issue.id];
      return {
        ...toPublicIssue(issue),
        reporterName: contact?.reporterName || 'Anonymous',
        reporterEmail: contact?.reporterEmail || '',
      };
    });
}

export function getPublicIssueById(id: string): PublicIssue | null {
  const normalized = id.trim().toUpperCase();
  if (!SAFE_ID_PATTERN.test(normalized)) return null;
  const issues = loadIssues();
  const found = issues.find((item) => item.id === normalized);
  return found ? toPublicIssue(found) : null;
}

export function findNearbyOpenIssues(
  lat: number,
  lng: number,
  category: IssueCategory,
  radiusMeters = DUPLICATE_RADIUS_METERS
): NearbyIssue[] {
  const issues = loadIssues();
  const nearby: NearbyIssue[] = [];

  for (const issue of issues) {
    if (issue.status === 'Resolved') continue;
    if (issue.category !== category) continue;
    const distanceMeters = haversineDistanceMeters(lat, lng, issue.latitude, issue.longitude);
    if (distanceMeters <= radiusMeters) {
      nearby.push({
        ...toPublicIssue(issue),
        distanceMeters,
      });
    }
  }

  return nearby.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function createIssue(input: {
  title: string;
  description: string;
  category: IssueCategory;
  severity: IssueSeverity;
  latitude: number;
  longitude: number;
  landmark: string;
  reporterName: string;
  reporterEmail: string;
  beforePhotoDataUrl: string;
  aiAssisted: boolean;
  supporterToken?: string;
}): PublicIssue {
  const issues = loadIssues();
  const contacts = loadContacts();
  const existingIds = new Set(issues.map((i) => i.id));
  const id = generateComplaintId(existingIds);

  savePhotoDocument(id, 'before', input.beforePhotoDataUrl);

  const now = new Date().toISOString();
  const stored: StoredIssue = {
    id,
    title: input.title,
    description: input.description,
    category: input.category,
    severity: input.severity,
    status: 'Pending',
    latitude: input.latitude,
    longitude: input.longitude,
    landmark: input.landmark,
    supporters: 1,
    supporterTokens: input.supporterToken ? [input.supporterToken] : [],
    createdAt: now,
    updatedAt: now,
    hasBeforePhoto: true,
    hasAfterPhoto: false,
    aiAssisted: input.aiAssisted,
    history: [
      {
        status: 'Pending',
        note: 'Report submitted by citizen with photo and GPS location.',
        updatedAt: now,
        updatedBy: 'Citizen',
      },
    ],
  };

  issues.unshift(stored);
  contacts[id] = {
    reporterName: input.reporterName,
    reporterEmail: input.reporterEmail,
  };

  writeJsonAtomic(ISSUES_FILE, issues);
  writeJsonAtomic(CONTACTS_FILE, contacts);
  return toPublicIssue(stored);
}

export function supportIssue(
  id: string,
  supporterToken: string
): { issue: PublicIssue; alreadySupported: boolean } | null {
  const normalized = id.trim().toUpperCase();
  if (!SAFE_ID_PATTERN.test(normalized)) return null;

  const issues = loadIssues();
  const target = issues.find((item) => item.id === normalized);
  if (!target) return null;

  const cleanToken = supporterToken.trim().slice(0, 80);
  if (cleanToken && target.supporterTokens.includes(cleanToken)) {
    return { issue: toPublicIssue(target), alreadySupported: true };
  }

  target.supporters += 1;
  if (cleanToken) {
    target.supporterTokens.push(cleanToken);
    if (target.supporterTokens.length > 500) {
      target.supporterTokens = target.supporterTokens.slice(-500);
    }
  }
  target.updatedAt = new Date().toISOString();
  writeJsonAtomic(ISSUES_FILE, issues);
  return { issue: toPublicIssue(target), alreadySupported: false };
}

export function adminUpdateIssue(
  id: string,
  update: {
    status: IssueStatus;
    note: string;
    afterPhotoDataUrl?: string;
  }
): AdminIssue | null {
  const normalized = id.trim().toUpperCase();
  if (!SAFE_ID_PATTERN.test(normalized)) return null;

  const issues = loadIssues();
  const contacts = loadContacts();
  const target = issues.find((item) => item.id === normalized);
  if (!target) return null;

  if (update.afterPhotoDataUrl) {
    savePhotoDocument(normalized, 'after', update.afterPhotoDataUrl);
    target.hasAfterPhoto = true;
    target.afterAssetPath = undefined;
  }

  const now = new Date().toISOString();
  target.status = update.status;
  target.updatedAt = now;
  target.history.push({
    status: update.status,
    note: update.note || `Status updated to ${update.status}.`,
    updatedAt: now,
    updatedBy: 'Admin',
  });

  writeJsonAtomic(ISSUES_FILE, issues);

  const contact = contacts[normalized];
  return {
    ...toPublicIssue(target),
    reporterName: contact?.reporterName || 'Anonymous',
    reporterEmail: contact?.reporterEmail || '',
  };
}

export function getAdminCredential(): AdminCredentialRecord | null {
  ensureDirs();
  return readJsonFile<AdminCredentialRecord | null>(ADMIN_FILE, null);
}

export function saveAdminCredentialOnce(record: AdminCredentialRecord): boolean {
  ensureDirs();
  if (fs.existsSync(ADMIN_FILE)) {
    return false;
  }
  writeJsonAtomic(ADMIN_FILE, record);
  return true;
}
