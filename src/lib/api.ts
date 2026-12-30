import type {
  AdminIssue,
  AIAnalysisResult,
  IssueCategory,
  IssueSeverity,
  IssueStats,
  IssueStatus,
  NearbyIssue,
  PublicIssue,
} from '../../shared/types.ts';

let inMemoryAdminToken: string | null = null;
let inMemoryAdminEmail: string | null = null;

export function getAdminSession(): { token: string | null; email: string | null } {
  return { token: inMemoryAdminToken, email: inMemoryAdminEmail };
}

export function setAdminSession(token: string | null, email: string | null): void {
  inMemoryAdminToken = token;
  inMemoryAdminEmail = email;
}

export function getSupporterToken(): string {
  const key = 'civiclens_supporter_token';
  try {
    let existing = window.localStorage.getItem(key);
    if (!existing) {
      existing = `sup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(key, existing);
    }
    return existing;
  } catch {
    return 'sup-ephemeral';
  }
}

export function hasSupportedLocally(issueId: string): boolean {
  try {
    const raw = window.localStorage.getItem('civiclens_supported_ids');
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    return list.includes(issueId.toUpperCase());
  } catch {
    return false;
  }
}

export function markSupportedLocally(issueId: string): void {
  try {
    const raw = window.localStorage.getItem('civiclens_supported_ids');
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    const normalized = issueId.toUpperCase();
    if (!list.includes(normalized)) {
      list.push(normalized);
      window.localStorage.setItem('civiclens_supported_ids', JSON.stringify(list));
    }
  } catch {
    // ignore storage errors
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  const payload = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    nearby?: NearbyIssue[];
  };
  if (!res.ok) {
    const err = new Error(payload.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      nearby?: NearbyIssue[];
    };
    err.status = res.status;
    if (payload.nearby) {
      err.nearby = payload.nearby;
    }
    throw err;
  }
  return payload;
}

export async function fetchStats(): Promise<IssueStats> {
  const res = await fetch('/api/stats');
  return parseResponse<IssueStats>(res);
}

export async function fetchPublicIssues(filters?: {
  category?: string;
  status?: string;
  severity?: string;
}): Promise<PublicIssue[]> {
  const params = new URLSearchParams();
  if (filters?.category && filters.category !== 'All') params.set('category', filters.category);
  if (filters?.status && filters.status !== 'All') params.set('status', filters.status);
  if (filters?.severity && filters.severity !== 'All') params.set('severity', filters.severity);
  const qs = params.toString();
  const res = await fetch(`/api/issues${qs ? `?${qs}` : ''}`);
  const data = await parseResponse<{ issues: PublicIssue[] }>(res);
  return data.issues;
}

export async function fetchNearbyIssues(
  lat: number,
  lng: number,
  category: IssueCategory
): Promise<NearbyIssue[]> {
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    category,
  });
  const res = await fetch(`/api/issues/nearby?${params.toString()}`);
  const data = await parseResponse<{ nearby: NearbyIssue[] }>(res);
  return data.nearby;
}

export async function fetchIssueById(id: string): Promise<PublicIssue> {
  const res = await fetch(`/api/issues/${encodeURIComponent(id.trim().toUpperCase())}`);
  const data = await parseResponse<{ issue: PublicIssue }>(res);
  return data.issue;
}

export async function analyzePhotoWithAI(imageDataUrl: string): Promise<AIAnalysisResult> {
  const res = await fetch('/api/analyze-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageDataUrl }),
  });
  const data = await parseResponse<{ analysis: AIAnalysisResult }>(res);
  return data.analysis;
}

export async function submitIssueReport(input: {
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
  confirmDuplicateOverride?: boolean;
}): Promise<PublicIssue> {
  const res = await fetch('/api/issues', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...input,
      supporterToken: getSupporterToken(),
    }),
  });
  const data = await parseResponse<{ issue: PublicIssue }>(res);
  markSupportedLocally(data.issue.id);
  return data.issue;
}

export async function supportExistingIssue(
  issueId: string
): Promise<{ issue: PublicIssue; alreadySupported: boolean }> {
  const res = await fetch(`/api/issues/${encodeURIComponent(issueId)}/support`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ supporterToken: getSupporterToken() }),
  });
  const data = await parseResponse<{ issue: PublicIssue; alreadySupported: boolean }>(res);
  markSupportedLocally(data.issue.id);
  return data;
}

export async function fetchAdminAuthStatus(): Promise<{
  setupRequired: boolean;
  envPasscodeConfigured: boolean;
  emailHint: string;
}> {
  const res = await fetch('/api/admin/auth-status');
  return parseResponse(res);
}

export async function setupAdminPassword(passcode: string): Promise<{
  token: string;
  email: string;
}> {
  const res = await fetch('/api/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await parseResponse<{ token: string; email: string }>(res);
  setAdminSession(data.token, data.email);
  return data;
}

export async function loginAdmin(passcode: string): Promise<{
  token: string;
  email: string;
}> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await parseResponse<{ token: string; email: string }>(res);
  setAdminSession(data.token, data.email);
  return data;
}

export async function logoutAdmin(): Promise<void> {
  await fetch('/api/admin/logout', { method: 'POST' }).catch(() => undefined);
  setAdminSession(null, null);
}

export async function fetchAdminIssues(filters?: {
  category?: string;
  status?: string;
  severity?: string;
}): Promise<AdminIssue[]> {
  const params = new URLSearchParams();
  if (filters?.category && filters.category !== 'All') params.set('category', filters.category);
  if (filters?.status && filters.status !== 'All') params.set('status', filters.status);
  if (filters?.severity && filters.severity !== 'All') params.set('severity', filters.severity);
  const qs = params.toString();

  const headers: Record<string, string> = {};
  if (inMemoryAdminToken) {
    headers.Authorization = `Bearer ${inMemoryAdminToken}`;
  }

  const res = await fetch(`/api/admin/issues${qs ? `?${qs}` : ''}`, { headers });
  const data = await parseResponse<{ issues: AdminIssue[] }>(res);
  return data.issues;
}

export async function updateIssueAsAdmin(
  issueId: string,
  payload: {
    status: IssueStatus;
    note: string;
    afterPhotoDataUrl?: string;
  }
): Promise<AdminIssue> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (inMemoryAdminToken) {
    headers.Authorization = `Bearer ${inMemoryAdminToken}`;
  }

  const res = await fetch(`/api/admin/issues/${encodeURIComponent(issueId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseResponse<{ issue: AdminIssue }>(res);
  return data.issue;
}
