import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImageOff,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Upload,
} from 'lucide-react';
import {
  ALLOWED_STATUS_TRANSITIONS,
  CATEGORIES,
  SEVERITIES,
  STATUSES,
} from '../../shared/types.ts';
import type { AdminIssue, IssueStatus } from '../../shared/types.ts';
import { IssuesMap } from '../components/IssueMap.tsx';
import {
  formatDateTime,
  SeverityText,
  StatusText,
} from '../components/StatusText.tsx';
import {
  fetchAdminAuthStatus,
  fetchAdminIssues,
  getAdminSession,
  loginAdmin,
  logoutAdmin,
  setupAdminPassword,
  updateIssueAsAdmin,
} from '../lib/api.ts';
import { compressPhotoUnderLimit, formatBytes } from '../lib/imageCompress.ts';

export function AdminPage() {
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [emailHint, setEmailHint] = useState('gamerxsochiru@gmail.com');
  const [signedInEmail, setSignedInEmail] = useState<string | null>(
    getAdminSession().token ? getAdminSession().email : null
  );

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [issues, setIssues] = useState<AdminIssue[]>([]);
  const [loadingIssues, setLoadingIssues] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [severityFilter, setSeverityFilter] = useState('All');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nextStatus, setNextStatus] = useState<IssueStatus>('Pending');
  const [adminNote, setAdminNote] = useState('');
  const [afterPhotoDataUrl, setAfterPhotoDataUrl] = useState<string | null>(null);
  const [afterPhotoBytes, setAfterPhotoBytes] = useState(0);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const afterFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.title = 'Admin Dashboard — CivicLens';
  }, []);

  useEffect(() => {
    let active = true;
    fetchAdminAuthStatus()
      .then((res) => {
        if (!active) return;
        setSetupRequired(res.setupRequired);
        setEmailHint(res.emailHint);
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(err instanceof Error ? err.message : 'Unable to check admin status.');
      })
      .finally(() => {
        if (active) setAuthStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadIssues = useCallback(async () => {
    if (!signedInEmail) return;
    setLoadingIssues(true);
    setListError(null);
    try {
      const data = await fetchAdminIssues({
        category: categoryFilter,
        status: statusFilter,
        severity: severityFilter,
      });
      setIssues(data);
      if (data.length > 0) {
        setSelectedId((prev) =>
          prev && data.some((i) => i.id === prev) ? prev : data[0].id
        );
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      const typedErr = err as Error & { status?: number };
      if (typedErr.status === 401) {
        setSignedInEmail(null);
        setAuthError('Your admin session expired. Please sign in again.');
      } else {
        setListError(typedErr.message || 'Unable to load reports.');
      }
    } finally {
      setLoadingIssues(false);
    }
  }, [signedInEmail, categoryFilter, statusFilter, severityFilter]);

  useEffect(() => {
    void loadIssues();
  }, [loadIssues]);

  const selectedIssue = issues.find((i) => i.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedIssue) return;
    setNextStatus(selectedIssue.status);
    setAdminNote('');
    setAfterPhotoDataUrl(null);
    setAfterPhotoBytes(0);
    setUpdateMessage(null);
    setUpdateError(null);
  }, [selectedIssue?.id, selectedIssue?.status]);

  const handleAuthSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthError(null);

    if (setupRequired) {
      if (passcode.length < 8) {
        setAuthError('Please choose a password with at least 8 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setAuthError('Passwords do not match.');
        return;
      }
      setAuthSubmitting(true);
      try {
        const res = await setupAdminPassword(passcode);
        setSetupRequired(false);
        setSignedInEmail(res.email);
        setPasscode('');
        setConfirmPasscode('');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to save admin password.');
      } finally {
        setAuthSubmitting(false);
      }
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await loginAdmin(passcode);
      setSignedInEmail(res.email);
      setPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Incorrect admin password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAfterPhotoChange = async (file: File | undefined) => {
    if (!file) return;
    setUpdateError(null);
    setCompressingPhoto(true);
    try {
      const compressed = await compressPhotoUnderLimit(file);
      setAfterPhotoDataUrl(compressed.dataUrl);
      setAfterPhotoBytes(compressed.sizeBytes);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Could not compress after photo.');
    } finally {
      setCompressingPhoto(false);
    }
  };

  const handleSaveUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedIssue) return;

    setSavingUpdate(true);
    setUpdateMessage(null);
    setUpdateError(null);
    try {
      const updated = await updateIssueAsAdmin(selectedIssue.id, {
        status: nextStatus,
        note: adminNote.trim(),
        afterPhotoDataUrl: afterPhotoDataUrl || undefined,
      });
      setIssues((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      setAdminNote('');
      setAfterPhotoDataUrl(null);
      setAfterPhotoBytes(0);
      setUpdateMessage(`Saved update for ${updated.id} (${updated.status}).`);
      void loadIssues();
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Could not save status update.');
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleSignOut = async () => {
    await logoutAdmin();
    setSignedInEmail(null);
    setIssues([]);
    setSelectedId(null);
  };

  if (authStatusLoading) {
    return (
      <main className="mx-auto flex w-full max-w-md items-center justify-center px-4 py-20">
        <div className="flex items-center gap-2 text-sm text-slate-600" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Checking admin session...</span>
        </div>
      </main>
    );
  }

  if (!signedInEmail) {
    return (
      <main className="mx-auto w-full max-w-md px-4 py-14 sm:px-6">
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-2.5 text-slate-900">
            <Lock className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h1 className="text-xl font-bold">
              {setupRequired ? 'Set up admin access' : 'Admin sign in'}
            </h1>
          </div>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            {setupRequired
              ? `Create the initial administrator password for ${emailHint}. Once saved, this first-run setup locks automatically.`
              : `Sign in to review and update civic reports for ${emailHint}. Admin access is verified on the server.`}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-passcode" className="block text-sm font-medium text-slate-800">
                {setupRequired ? 'Create admin password (min. 8 characters)' : 'Admin password'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                minLength={setupRequired ? 8 : 1}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                autoComplete={setupRequired ? 'new-password' : 'current-password'}
                className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20 min-h-[44px]"
              />
            </div>

            {setupRequired && (
              <div>
                <label
                  htmlFor="admin-passcode-confirm"
                  className="block text-sm font-medium text-slate-800"
                >
                  Confirm admin password
                </label>
                <input
                  id="admin-passcode-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  autoComplete="new-password"
                  className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20 min-h-[44px]"
                />
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 min-h-[44px]"
            >
              {authSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>{setupRequired ? 'Save password and open dashboard' : 'Sign in'}</span>
            </button>
          </form>

          <p className="mt-5 text-xs text-slate-500 leading-relaxed">
            For Google Sign-In with Firestore security rules, connect Firebase and configure{' '}
            <span className="font-mono">ADMIN_PASSCODE</span> in Settings &rarr; Secrets for
            production deployments.
          </p>
        </div>
      </main>
    );
  }

  const pendingCount = issues.filter((i) => i.status === 'Pending').length;
  const inProgressCount = issues.filter((i) => i.status === 'In Progress').length;
  const resolvedCount = issues.filter((i) => i.status === 'Resolved').length;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Admin dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as <span className="font-medium text-slate-800">{signedInEmail}</span> · Sorted
            by severity, then supporters
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 self-start sm:self-auto min-h-[40px]"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </header>

      <section
        aria-label="Filtered summary counts"
        className="mt-6 grid grid-cols-2 lg:grid-cols-4 rounded-lg border border-slate-200 bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
      >
        <div className="p-4 border-r border-slate-200 lg:border-r-0">
          <p className="text-xs text-slate-500">Matching issues</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {issues.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-amber-800">Pending</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {pendingCount}
          </p>
        </div>
        <div className="p-4 border-r border-slate-200 lg:border-r-0">
          <p className="text-xs text-blue-800">In progress</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {inProgressCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-emerald-800">Resolved</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {resolvedCount}
          </p>
        </div>
      </section>

      <section
        aria-label="Filter reports"
        className="mt-6 grid gap-3 sm:grid-cols-3 rounded-lg border border-slate-200 bg-white p-4"
      >
        <div>
          <label htmlFor="filter-category" className="block text-xs font-medium text-slate-600">
            Category
          </label>
          <select
            id="filter-category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 min-h-[40px]"
          >
            <option value="All">All categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-status" className="block text-xs font-medium text-slate-600">
            Status
          </label>
          <select
            id="filter-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 min-h-[40px]"
          >
            <option value="All">All statuses</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-severity" className="block text-xs font-medium text-slate-600">
            Severity
          </label>
          <select
            id="filter-severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 min-h-[40px]"
          >
            <option value="All">All severities</option>
            {SEVERITIES.map((sev) => (
              <option key={sev} value={sev}>
                {sev}
              </option>
            ))}
          </select>
        </div>
      </section>

      {listError && (
        <div
          role="alert"
          className="mt-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {listError}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-7 space-y-6">
          <IssuesMap
            issues={issues}
            selectedIssueId={selectedId}
            onSelectIssue={setSelectedId}
            heightClass="h-[320px]"
          />

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Priority queue</h2>
              <span className="text-xs text-slate-500">Severity &rarr; supporters</span>
            </div>

            {loadingIssues ? (
              <div className="p-6 text-center text-sm text-slate-500">Loading reports...</div>
            ) : issues.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                No issues match the current filters.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {issues.map((issue) => {
                  const isSelected = selectedId === issue.id;
                  return (
                    <button
                      key={issue.id}
                      type="button"
                      onClick={() => setSelectedId(issue.id)}
                      className={`w-full text-left px-4 py-3.5 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-700 ${
                        isSelected ? 'bg-blue-50/70' : 'bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-800">{issue.id}</span>
                          <span aria-hidden="true">·</span>
                          <StatusText status={issue.status} />
                          <span aria-hidden="true">·</span>
                          <SeverityText severity={issue.severity} />
                        </div>
                        <span className="text-xs font-medium text-slate-700 tabular-nums">
                          {issue.supporters} {issue.supporters === 1 ? 'supporter' : 'supporters'}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-900">{issue.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {issue.category} · {issue.landmark || 'Pinned location'}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <aside className="lg:col-span-5">
          {selectedIssue ? (
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-800">{selectedIssue.id}</span>
                  <span aria-hidden="true">·</span>
                  <StatusText status={selectedIssue.status} />
                  <span aria-hidden="true">·</span>
                  <span>{selectedIssue.category}</span>
                </div>
                <h2 className="mt-1.5 text-lg font-bold text-slate-900">{selectedIssue.title}</h2>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  {selectedIssue.description}
                </p>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                  <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {selectedIssue.landmark ||
                      `${selectedIssue.latitude.toFixed(5)}, ${selectedIssue.longitude.toFixed(5)}`}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-xs">
                <div>
                  <p className="text-slate-500">Reported by (private)</p>
                  <p className="mt-0.5 font-medium text-slate-900">{selectedIssue.reporterName}</p>
                </div>
                <div>
                  <p className="text-slate-500">Email (private)</p>
                  <p className="mt-0.5 font-medium text-slate-900 truncate">
                    {selectedIssue.reporterEmail || 'Not provided'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-1.5">Before photo</p>
                  <div className="aspect-[4/3] overflow-hidden rounded-md border border-slate-200 bg-slate-100 flex items-center justify-center">
                    {selectedIssue.beforePhotoUrl ? (
                      <img
                        src={selectedIssue.beforePhotoUrl}
                        alt={`Before photo for ${selectedIssue.id}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImageOff className="h-5 w-5 text-slate-400" aria-hidden="true" />
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-1.5">After photo</p>
                  <div className="aspect-[4/3] overflow-hidden rounded-md border border-slate-200 bg-slate-100 flex items-center justify-center">
                    {afterPhotoDataUrl ? (
                      <img
                        src={afterPhotoDataUrl}
                        alt="New after repair photo preview"
                        className="h-full w-full object-cover"
                      />
                    ) : selectedIssue.afterPhotoUrl ? (
                      <img
                        src={selectedIssue.afterPhotoUrl}
                        alt={`After photo for ${selectedIssue.id}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400 text-center px-2">
                        None yet
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveUpdate} className="space-y-4 border-t border-slate-200 pt-4">
                <div>
                  <label htmlFor="admin-next-status" className="block text-sm font-medium text-slate-800">
                    Update status
                  </label>
                  <select
                    id="admin-next-status"
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as IssueStatus)}
                    className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 min-h-[42px]"
                  >
                    {ALLOWED_STATUS_TRANSITIONS[selectedIssue.status].map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="admin-note-input" className="block text-sm font-medium text-slate-800">
                    Admin note
                  </label>
                  <textarea
                    id="admin-note-input"
                    rows={3}
                    maxLength={500}
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                    placeholder="Add inspection findings, crew dispatch info, or repair summary..."
                    className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
                  />
                </div>

                <div>
                  <span className="block text-sm font-medium text-slate-800 mb-1.5">
                    After repair photo (optional)
                  </span>
                  <input
                    ref={afterFileRef}
                    id="admin-after-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      void handleAfterPhotoChange(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={compressingPhoto}
                    onClick={() => afterFileRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 min-h-[40px]"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {compressingPhoto
                        ? 'Compressing...'
                        : afterPhotoDataUrl
                          ? `Selected (${formatBytes(afterPhotoBytes)})`
                          : 'Upload after photo'}
                    </span>
                  </button>
                </div>

                {updateError && (
                  <p role="alert" className="text-xs text-red-700">
                    {updateError}
                  </p>
                )}

                {updateMessage && (
                  <p role="status" className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{updateMessage}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={savingUpdate || compressingPhoto}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 min-h-[44px]"
                >
                  {savingUpdate ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  <span>{savingUpdate ? 'Saving update...' : 'Save status update'}</span>
                </button>
              </form>

              <div className="border-t border-slate-200 pt-4">
                <h3 className="text-xs font-semibold text-slate-800 mb-2">History</h3>
                <ol className="space-y-2.5 text-xs">
                  {selectedIssue.history.map((entry, idx) => (
                    <li key={`${entry.updatedAt}-${idx}`} className="text-slate-600">
                      <span className="font-semibold text-slate-800">{entry.status}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="font-mono text-slate-500">{formatDateTime(entry.updatedAt)}</span>
                      <p className="mt-0.5 text-slate-600">{entry.note}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              Select a report from the list or map to inspect and update its status.
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
