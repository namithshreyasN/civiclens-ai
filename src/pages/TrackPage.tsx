import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, ImageOff, Loader2, MapPin, Search, ThumbsUp } from 'lucide-react';
import { STATUSES } from '../../shared/types.ts';
import type { PublicIssue } from '../../shared/types.ts';
import {
  formatDateTime,
  SeverityText,
  StatusText,
} from '../components/StatusText.tsx';
import {
  fetchIssueById,
  hasSupportedLocally,
  supportExistingIssue,
} from '../lib/api.ts';

const SAMPLE_IDS = [
  { id: 'CL-8K4P2M', label: 'Resolved road repair' },
  { id: 'CL-2V7W6H', label: 'In progress streetlight' },
  { id: 'CL-5N9R3T', label: 'Pending garbage bin' },
];

export function TrackPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('id')?.toUpperCase() || '';

  const [queryId, setQueryId] = useState(initialQuery);
  const [issue, setIssue] = useState<PublicIssue | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [supporting, setSupporting] = useState(false);
  const [supported, setSupported] = useState(false);
  const [supportNote, setSupportNote] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Track a Complaint — CivicLens';
  }, []);

  const performLookup = async (rawId: string) => {
    const normalized = rawId.trim().toUpperCase();
    if (!normalized) {
      setError('Please enter a complaint ID (for example, CL-8K4P2M).');
      return;
    }
    setLoading(true);
    setError(null);
    setSupportNote(null);
    setSearchParams({ id: normalized }, { replace: true });
    try {
      const found = await fetchIssueById(normalized);
      setIssue(found);
      setSupported(hasSupportedLocally(found.id));
    } catch (err) {
      setIssue(null);
      setError(err instanceof Error ? err.message : 'Complaint ID not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery) {
      void performLookup(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void performLookup(queryId);
  };

  const handleSupport = async () => {
    if (!issue) return;
    setSupporting(true);
    setSupportNote(null);
    try {
      const result = await supportExistingIssue(issue.id);
      setIssue(result.issue);
      setSupported(true);
      setSupportNote(
        result.alreadySupported
          ? 'You have already supported this issue.'
          : 'Thanks for supporting this report.'
      );
    } catch (err) {
      setSupportNote(err instanceof Error ? err.message : 'Could not add support right now.');
    } finally {
      setSupporting(false);
    }
  };

  const currentStageIndex = issue ? STATUSES.indexOf(issue.status) : -1;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <header className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Track a complaint</h1>
        <p className="mt-2 text-sm sm:text-base text-slate-600">
          Enter your complaint ID to view current status, dated history, admin notes, and
          before/after photos.
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5"
      >
        <label htmlFor="complaint-id-input" className="block text-sm font-medium text-slate-800">
          Complaint ID
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="complaint-id-input"
              type="text"
              value={queryId}
              onChange={(e) => setQueryId(e.target.value.toUpperCase())}
              placeholder="CL-8K4P2M"
              autoComplete="off"
              className="block w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-3 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20 min-h-[44px]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 min-h-[44px] whitespace-nowrap"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            <span>{loading ? 'Searching...' : 'Look up status'}</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
          <span>Try sample IDs:</span>
          {SAMPLE_IDS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => {
                setQueryId(sample.id);
                void performLookup(sample.id);
              }}
              className="font-mono text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              {sample.id} ({sample.label})
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {issue && (
        <article className="mt-8 space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-800">{issue.id}</span>
                  <span aria-hidden="true">·</span>
                  <StatusText status={issue.status} />
                  <span aria-hidden="true">·</span>
                  <span>{issue.category}</span>
                  <span aria-hidden="true">·</span>
                  <SeverityText severity={issue.severity} />
                </div>
                <h2 className="mt-2 text-2xl font-bold text-slate-900">{issue.title}</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
                  {issue.description}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>{issue.landmark || `${issue.latitude.toFixed(5)}, ${issue.longitude.toFixed(5)}`}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">
                    {issue.latitude.toFixed(5)}, {issue.longitude.toFixed(5)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                <p className="text-xs text-slate-500 tabular-nums">
                  {issue.supporters} {issue.supporters === 1 ? 'supporter' : 'supporters'}
                </p>
                {issue.status !== 'Resolved' && (
                  <button
                    type="button"
                    onClick={() => void handleSupport()}
                    disabled={supporting || supported}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 min-h-[40px]"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {supported
                        ? 'Supported'
                        : supporting
                          ? 'Saving...'
                          : 'Support this issue'}
                    </span>
                  </button>
                )}
                {supportNote && <p className="text-xs text-emerald-700">{supportNote}</p>}
              </div>
            </div>

            <div className="mt-6 border-t border-slate-200 pt-5" aria-label="Resolution progress">
              <ol className="grid grid-cols-3 gap-3">
                {STATUSES.map((stage, idx) => {
                  const completed = idx <= currentStageIndex;
                  return (
                    <li key={stage} className="space-y-1.5">
                      <div
                        className={`h-1.5 w-full rounded-full ${
                          completed ? 'bg-blue-700' : 'bg-slate-200'
                        }`}
                        aria-hidden="true"
                      />
                      <p
                        className={`text-xs font-semibold ${
                          completed ? 'text-slate-900' : 'text-slate-400'
                        }`}
                      >
                        {stage}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>

          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <h3 className="text-lg font-semibold text-slate-900">Before and after photos</h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-600 mb-2">Before (reported)</p>
                <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-100 aspect-[4/3] flex items-center justify-center">
                  {issue.beforePhotoUrl ? (
                    <img
                      src={issue.beforePhotoUrl}
                      alt={`Before repair photo for ${issue.title}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-slate-400">
                      <ImageOff className="h-6 w-6" aria-hidden="true" />
                      <span className="text-xs">No photo attached</span>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-600 mb-2">After (repair update)</p>
                <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-100 aspect-[4/3] flex items-center justify-center">
                  {issue.afterPhotoUrl ? (
                    <img
                      src={issue.afterPhotoUrl}
                      alt={`After repair completion photo for ${issue.title}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-slate-400 px-4 text-center">
                      <ImageOff className="h-6 w-6" aria-hidden="true" />
                      <span className="text-xs">
                        {issue.status === 'Resolved'
                          ? 'No completion photo was uploaded.'
                          : 'An after photo will appear here once repairs are completed.'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <h3 className="text-lg font-semibold text-slate-900">Dated history and notes</h3>
            <ol className="mt-4 divide-y divide-slate-200">
              {issue.history.map((entry, idx) => (
                <li key={`${entry.updatedAt}-${idx}`} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <StatusText status={entry.status} />
                      <span className="text-xs text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-slate-600">{entry.updatedBy}</span>
                    </div>
                    <time className="text-xs text-slate-500 font-mono">
                      {formatDateTime(entry.updatedAt)}
                    </time>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">{entry.note}</p>
                </li>
              ))}
            </ol>
          </section>
        </article>
      )}
    </main>
  );
}
