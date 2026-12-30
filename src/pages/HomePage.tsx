import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, ImageOff, MapPin } from 'lucide-react';
import { STATUSES } from '../../shared/types.ts';
import type { IssueStats, PublicIssue } from '../../shared/types.ts';
import { IssuesMap } from '../components/IssueMap.tsx';
import {
  formatShortDate,
  SeverityText,
  STATUS_COLORS,
  StatusText,
} from '../components/StatusText.tsx';
import { fetchPublicIssues, fetchStats } from '../lib/api.ts';

export function HomePage() {
  const [stats, setStats] = useState<IssueStats | null>(null);
  const [issues, setIssues] = useState<PublicIssue[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'CivicLens — Report and Track Local Civic Issues';
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      fetchStats(),
      fetchPublicIssues({ status: statusFilter }),
    ])
      .then(([statsData, issuesData]) => {
        if (!active) return;
        setStats(statsData);
        setIssues(issuesData);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load civic issues.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [statusFilter]);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <section className="grid gap-8 lg:grid-cols-12 lg:items-stretch pb-8 border-b border-slate-200">
        <div className="flex flex-col justify-center lg:col-span-7">
          <p className="text-sm font-medium text-blue-700 mb-3">Public Civic Reporting Platform</p>
          <h1
            className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] max-w-2xl"
            style={{ textWrap: 'balance' }}
          >
            Spot a street problem. Report it with a photo and track the fix.
          </h1>
          <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-xl">
            CivicLens helps residents report potholes, overflowing garbage bins, broken
            streetlights, water leaks, and drainage issues. Add a photo to prefill details
            automatically, pin the location, and follow repairs with a complaint ID.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Link
              to="/report"
              className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 min-h-[44px]"
            >
              <span>Report an issue</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/track"
              className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 min-h-[44px]"
            >
              Track a complaint
            </Link>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="relative h-64 sm:h-72 lg:h-full overflow-hidden rounded-lg border border-slate-200 bg-slate-200">
            <img
              src="/src/assets/images/issue_pothole_before_1798619653915.jpg"
              alt="Deep pothole reported next to a neighborhood curb for municipal road repair"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent p-4">
              <p className="text-xs font-medium text-slate-200 font-mono">CL-8K4P2M</p>
              <p className="text-sm font-semibold text-white mt-0.5">
                Road damage resolved with verified repair photo
              </p>
            </div>
          </div>
        </div>
      </section>

      <section
        aria-label="Live issue counts"
        className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200 bg-white"
      >
        <div className="p-5 sm:p-6 border-b border-r border-slate-200 lg:border-b-0">
          <p className="text-xs font-medium text-slate-500">Total reported</p>
          <p className="mt-1.5 text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats ? stats.total : '—'}
          </p>
        </div>
        <div className="p-5 sm:p-6 border-b border-slate-200 lg:border-b-0 lg:border-r">
          <p className="text-xs font-medium text-amber-800">Pending review</p>
          <p className="mt-1.5 text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats ? stats.pending : '—'}
          </p>
        </div>
        <div className="p-5 sm:p-6 border-r border-slate-200">
          <p className="text-xs font-medium text-blue-800">In progress</p>
          <p className="mt-1.5 text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats ? stats.inProgress : '—'}
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-emerald-800">Resolved</p>
          <p className="mt-1.5 text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats ? stats.resolved : '—'}
          </p>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <section className="mt-10" aria-labelledby="map-section-heading">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-4">
          <div>
            <h2 id="map-section-heading" className="text-2xl font-bold text-slate-900 tracking-tight">
              Public Issue Map
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Colored by repair status. Personal reporter details are never displayed.
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter map issues by status"
            className="inline-flex flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white p-1"
          >
            {(['All', ...STATUSES] as const).map((status) => {
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  aria-pressed={active}
                  className={`rounded-sm px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors min-h-[34px] focus-visible:outline-2 focus-visible:outline-blue-700 ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {status}
                </button>
              );
            })}
          </div>
        </div>

        <IssuesMap
          issues={issues}
          selectedIssueId={selectedId}
          onSelectIssue={setSelectedId}
          heightClass="h-[420px] sm:h-[460px]"
        />

        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
          {STATUSES.map((status) => (
            <span key={status} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: STATUS_COLORS[status] }}
                aria-hidden="true"
              />
              <span>{status}</span>
            </span>
          ))}
        </div>
      </section>

      <section className="mt-12" aria-labelledby="recent-issues-heading">
        <div className="flex items-baseline justify-between mb-4">
          <h2 id="recent-issues-heading" className="text-2xl font-bold text-slate-900 tracking-tight">
            Recent Public Reports
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            Showing {issues.length} {issues.length === 1 ? 'report' : 'reports'}
          </span>
        </div>

        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading public reports">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-24 rounded-lg border border-slate-200 bg-white animate-pulse"
              />
            ))}
          </div>
        ) : issues.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm text-slate-600">
              No civic issues match the selected status filter yet.
            </p>
            <Link
              to="/report"
              className="mt-4 inline-flex items-center rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Report the first issue
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {issues.map((issue) => (
              <article
                key={issue.id}
                className={`flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5 transition-colors hover:bg-slate-50/70 ${
                  selectedId === issue.id ? 'bg-blue-50/40' : ''
                }`}
              >
                <div className="h-24 w-full sm:h-20 sm:w-28 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100 flex items-center justify-center">
                  {issue.beforePhotoUrl ? (
                    <img
                      src={issue.beforePhotoUrl}
                      alt={issue.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-slate-400">
                      <ImageOff className="h-5 w-5" aria-hidden="true" />
                      <span className="text-[11px]">No photo</span>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                    <span className="font-mono font-medium text-slate-700">{issue.id}</span>
                    <span aria-hidden="true">·</span>
                    <StatusText status={issue.status} />
                    <span aria-hidden="true">·</span>
                    <span>{issue.category}</span>
                    <span aria-hidden="true">·</span>
                    <SeverityText severity={issue.severity} />
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-slate-900">
                    <Link
                      to={`/track?id=${encodeURIComponent(issue.id)}`}
                      className="hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-700"
                    >
                      {issue.title}
                    </Link>
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      <span>{issue.landmark || `${issue.latitude.toFixed(4)}, ${issue.longitude.toFixed(4)}`}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {issue.supporters} {issue.supporters === 1 ? 'supporter' : 'supporters'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(issue.createdAt)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(issue.id);
                      document
                        .getElementById('map-section-heading')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap min-h-[36px] px-1"
                  >
                    Show on map
                  </button>
                  <Link
                    to={`/track?id=${encodeURIComponent(issue.id)}`}
                    className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap min-h-[36px]"
                  >
                    Track
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
