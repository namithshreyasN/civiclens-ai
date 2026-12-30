import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin,
  Navigation,
  ThumbsUp,
  Upload,
} from 'lucide-react';
import {
  CATEGORIES,
  DUPLICATE_RADIUS_METERS,
  SEVERITIES,
} from '../../shared/types.ts';
import type {
  IssueCategory,
  IssueSeverity,
  NearbyIssue,
  PublicIssue,
} from '../../shared/types.ts';
import { LocationPickerMap } from '../components/IssueMap.tsx';
import { StatusText } from '../components/StatusText.tsx';
import {
  analyzePhotoWithAI,
  fetchNearbyIssues,
  submitIssueReport,
  supportExistingIssue,
} from '../lib/api.ts';
import { compressPhotoUnderLimit, formatBytes } from '../lib/imageCompress.ts';

const DEFAULT_LAT = 51.5068;
const DEFAULT_LNG = -0.1255;

export function ReportPage() {
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoBytes, setPhotoBytes] = useState<number>(0);
  const [compressing, setCompressing] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiWarning, setAiWarning] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiAssisted, setAiAssisted] = useState(false);

  const [category, setCategory] = useState<IssueCategory>('Road Damage');
  const [severity, setSeverity] = useState<IssueSeverity>('Medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const [latitude, setLatitude] = useState(DEFAULT_LAT);
  const [longitude, setLongitude] = useState(DEFAULT_LNG);
  const [landmark, setLandmark] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);

  const [nearbyIssues, setNearbyIssues] = useState<NearbyIssue[]>([]);
  const [checkingNearby, setCheckingNearby] = useState(false);
  const [supportingId, setSupportingId] = useState<string | null>(null);
  const [supportedResult, setSupportedResult] = useState<{ id: string; supporters: number } | null>(
    null
  );
  const [overrideDuplicate, setOverrideDuplicate] = useState(false);

  const [reporterName, setReporterName] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedIssue, setSubmittedIssue] = useState<PublicIssue | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.title = 'Report an Issue — CivicLens';
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setCheckingNearby(true);
      fetchNearbyIssues(latitude, longitude, category)
        .then((list) => {
          if (!active) return;
          setNearbyIssues(list);
          if (list.length === 0) {
            setOverrideDuplicate(false);
          }
        })
        .catch(() => {
          if (active) setNearbyIssues([]);
        })
        .finally(() => {
          if (active) setCheckingNearby(false);
        });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [latitude, longitude, category]);

  const handlePhotoSelected = async (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    setAiError(null);
    setAiWarning(null);
    setAiNote(null);
    setAiAssisted(false);
    setCompressing(true);

    try {
      const compressed = await compressPhotoUnderLimit(file);
      setPhotoDataUrl(compressed.dataUrl);
      setPhotoBytes(compressed.sizeBytes);
      setCompressing(false);

      setAnalyzing(true);
      try {
        const result = await analyzePhotoWithAI(compressed.dataUrl);
        if (!result.isCivicIssue) {
          setAiWarning(
            result.warning ||
              'This photo does not appear to show a public civic issue. Please retake or upload a clear photo of the problem before submitting.'
          );
          setAiNote(null);
          setAiAssisted(false);
        } else {
          setCategory(result.category);
          setSeverity(result.severity);
          setTitle(result.title);
          setDescription(result.description);
          setAiNote(
            result.confidenceNote ||
              'AI suggested these details from your photo. Please review and edit anything before submitting.'
          );
          setAiAssisted(true);
        }
      } catch (err) {
        setAiError(
          err instanceof Error
            ? `AI analysis unavailable (${err.message}). You can fill in the details manually below.`
            : 'AI analysis unavailable right now. Please enter the details manually below.'
        );
      } finally {
        setAnalyzing(false);
      }
    } catch (err) {
      setCompressing(false);
      setFormError(err instanceof Error ? err.message : 'Unable to process the selected photo.');
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setLocationMessage('GPS location is not supported in this browser. Click or drag the map pin manually.');
      return;
    }
    setLocating(true);
    setLocationMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setLatitude(lat);
        setLongitude(lng);
        setLocationMessage('Location updated from GPS. Drag the pin to fine-tune the exact spot.');
        setLocating(false);
      },
      () => {
        setLocationMessage(
          'Location access was denied or unavailable. Click anywhere on the map or drag the pin to place it manually.'
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleMapChange = useCallback((lat: number, lng: number) => {
    setLatitude(lat);
    setLongitude(lng);
  }, []);

  const handleSupportNearby = async (issueId: string) => {
    setSupportingId(issueId);
    setFormError(null);
    try {
      const res = await supportExistingIssue(issueId);
      setSupportedResult({ id: res.issue.id, supporters: res.issue.supporters });
      setNearbyIssues((prev) =>
        prev.map((item) =>
          item.id === issueId ? { ...item, supporters: res.issue.supporters } : item
        )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not add support right now.');
    } finally {
      setSupportingId(null);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!photoDataUrl) {
      setFormError('Please take or upload a photo of the civic issue.');
      return;
    }
    if (nearbyIssues.length > 0 && !overrideDuplicate) {
      setFormError(
        `An open ${category} issue already exists within ${DUPLICATE_RADIUS_METERS} m. Support it instead or confirm you want to file a separate report.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const issue = await submitIssueReport({
        title,
        description,
        category,
        severity,
        latitude,
        longitude,
        landmark,
        reporterName,
        reporterEmail,
        beforePhotoDataUrl: photoDataUrl,
        aiAssisted,
        confirmDuplicateOverride: overrideDuplicate,
      });
      setSubmittedIssue(issue);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const typedErr = err as Error & { nearby?: NearbyIssue[] };
      if (typedErr.nearby && typedErr.nearby.length > 0) {
        setNearbyIssues(typedErr.nearby);
      }
      setFormError(typedErr.message || 'Unable to submit report. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyId = () => {
    if (!submittedIssue) return;
    navigator.clipboard?.writeText(submittedIssue.id).then(() => {
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 2000);
    });
  };

  if (submittedIssue) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-3 text-emerald-700">
            <CheckCircle2 className="h-7 w-7 shrink-0" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-slate-900">Report submitted</h1>
          </div>
          <p className="mt-3 text-sm text-slate-600 leading-relaxed">
            Save your complaint ID to check status updates, municipal notes, and before/after
            repair photos at any time. Your name and email remain strictly private.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Complaint ID</p>
              <p className="mt-0.5 text-2xl font-bold font-mono tracking-wider text-slate-900">
                {submittedIssue.id}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyId}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 min-h-[40px]"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
            </button>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-200 pt-5 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Category</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{submittedIssue.category}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Severity</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{submittedIssue.severity}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-slate-500">Title</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{submittedIssue.title}</dd>
            </div>
          </dl>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              to={`/track?id=${encodeURIComponent(submittedIssue.id)}`}
              className="inline-flex items-center justify-center rounded-md bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 min-h-[44px]"
            >
              Track this complaint
            </Link>
            <button
              type="button"
              onClick={() => {
                setSubmittedIssue(null);
                setPhotoDataUrl(null);
                setTitle('');
                setDescription('');
                setLandmark('');
                setAiWarning(null);
                setAiNote(null);
                setAiError(null);
                setAiAssisted(false);
                setOverrideDuplicate(false);
              }}
              className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 min-h-[44px]"
            >
              Submit another issue
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Report a civic issue</h1>
        <p className="mt-2 text-sm sm:text-base text-slate-600">
          Add a photo to automatically suggest the category, severity, title, and description. You
          can review and edit every field before submitting.
        </p>
      </header>

      <form onSubmit={handleSubmit} className="space-y-8" noValidate>
        <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">1. Issue photograph (required)</h2>
          <p className="mt-1 text-sm text-slate-600">
            Photos are compressed under 500 KB on your device and stored separately from report text.
          </p>

          <input
            ref={cameraInputRef}
            id="photo-camera"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              void handlePhotoSelected(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <input
            ref={uploadInputRef}
            id="photo-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              void handlePhotoSelected(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={compressing || analyzing}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 min-h-[44px]"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Take photo</span>
            </button>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              disabled={compressing || analyzing}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 min-h-[44px]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload photo</span>
            </button>
          </div>

          {compressing && (
            <div className="mt-4 flex items-center gap-2 text-sm text-slate-600" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Compressing image under 500 KB...</span>
            </div>
          )}

          {photoDataUrl && (
            <div className="mt-5 space-y-3">
              <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-100">
                <img
                  src={photoDataUrl}
                  alt="Preview of the civic issue photograph to be submitted"
                  className="max-h-80 w-full object-cover"
                />
              </div>
              <p className="text-xs text-slate-500 font-mono">
                Compressed size: {formatBytes(photoBytes)} (limit 500 KB)
              </p>
            </div>
          )}

          {analyzing && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2.5 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"
            >
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              <span>Analyzing photo with AI to suggest category, severity, and description...</span>
            </div>
          )}

          {aiWarning && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">No civic issue detected in this photo</p>
                <p className="mt-0.5">{aiWarning}</p>
              </div>
            </div>
          )}

          {aiNote && (
            <div
              role="status"
              className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              <p className="font-semibold">AI suggestions filled below</p>
              <p className="mt-0.5">{aiNote}</p>
            </div>
          )}

          {aiError && (
            <div
              role="alert"
              className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              {aiError}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">2. Issue details</h2>
            <p className="mt-1 text-sm text-slate-600">
              All fields can be edited manually before submitting.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="issue-category" className="block text-sm font-medium text-slate-800">
                Category
              </label>
              <select
                id="issue-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategory)}
                className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20 min-h-[44px]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="issue-severity" className="block text-sm font-medium text-slate-800">
                Severity
              </label>
              <select
                id="issue-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
                className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20 min-h-[44px]"
              >
                {SEVERITIES.map((sev) => (
                  <option key={sev} value={sev}>
                    {sev}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="issue-title" className="block text-sm font-medium text-slate-800">
              Short title
            </label>
            <input
              id="issue-title"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Large pothole near Main Street crosswalk"
              className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20 min-h-[44px]"
            />
          </div>

          <div>
            <label htmlFor="issue-description" className="block text-sm font-medium text-slate-800">
              Description
            </label>
            <textarea
              id="issue-description"
              required
              rows={4}
              maxLength={800}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the size, exact hazard, and any helpful context for repair crews."
              className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20"
            />
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">3. Location</h2>
              <p className="mt-1 text-sm text-slate-600">
                Use GPS or click anywhere on the map and drag the pin to the exact spot.
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locating}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 min-h-[44px]"
            >
              {locating ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Navigation className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{locating ? 'Locating...' : 'Use my location'}</span>
            </button>
          </div>

          {locationMessage && (
            <p role="status" className="text-xs text-slate-600">
              {locationMessage}
            </p>
          )}

          <LocationPickerMap
            latitude={latitude}
            longitude={longitude}
            onChange={handleMapChange}
            heightClass="h-[320px]"
          />

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-mono">
            <MapPin className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            <span>
              Pin: {latitude.toFixed(6)}, {longitude.toFixed(6)}
            </span>
            {checkingNearby && (
              <span className="font-sans text-slate-500">· Checking nearby open reports...</span>
            )}
          </div>

          <div>
            <label htmlFor="issue-landmark" className="block text-sm font-medium text-slate-800">
              Nearby landmark or cross street
            </label>
            <input
              id="issue-landmark"
              type="text"
              maxLength={180}
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="e.g., Outside 42 Elm Street, south of the bus shelter"
              className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20 min-h-[44px]"
            />
          </div>

          {nearbyIssues.length > 0 && (
            <div
              role="alert"
              className="rounded-md border border-amber-300 bg-amber-50 p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-semibold text-amber-950">
                    Possible duplicate within {DUPLICATE_RADIUS_METERS} meters
                  </h3>
                  <p className="mt-0.5 text-xs text-amber-900">
                    An open {category} report is already pinned nearby. Supporting it helps crews
                    prioritize the issue without filing duplicates.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {nearbyIssues.map((near) => (
                  <div
                    key={near.id}
                    className="flex flex-col gap-3 rounded-md border border-amber-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-medium text-slate-700">{near.id}</span>
                        <span aria-hidden="true">·</span>
                        <StatusText status={near.status} />
                        <span aria-hidden="true">·</span>
                        <span>{near.distanceMeters} m away</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{near.supporters} supporters</span>
                      </div>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">{near.title}</p>
                    </div>
                    <button
                      type="button"
                      disabled={supportingId === near.id}
                      onClick={() => void handleSupportNearby(near.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[38px]"
                    >
                      <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {supportingId === near.id ? 'Adding...' : 'Support this issue'}
                      </span>
                    </button>
                  </div>
                ))}
              </div>

              {supportedResult && (
                <p className="text-xs font-medium text-emerald-800">
                  Added your support to <span className="font-mono">{supportedResult.id}</span> (now{' '}
                  {supportedResult.supporters} supporters).{' '}
                  <Link
                    to={`/track?id=${encodeURIComponent(supportedResult.id)}`}
                    className="underline font-semibold"
                  >
                    View this report
                  </Link>
                </p>
              )}

              <label className="flex items-start gap-2 text-xs text-amber-950 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={overrideDuplicate}
                  onChange={(e) => setOverrideDuplicate(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-amber-400 text-blue-700"
                />
                <span>This is a different issue at the same location. Let me file a new report.</span>
              </label>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">4. Your contact details (private)</h2>
            <p className="mt-1 text-sm text-slate-600">
              Your name and email are stored separately and never shown publicly on maps or tracking
              pages.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reporter-name" className="block text-sm font-medium text-slate-800">
                Your name (required)
              </label>
              <input
                id="reporter-name"
                type="text"
                required
                maxLength={100}
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="Full name"
                autoComplete="name"
                className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20 min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="reporter-email" className="block text-sm font-medium text-slate-800">
                Email address (optional)
              </label>
              <input
                id="reporter-email"
                type="email"
                maxLength={160}
                value={reporterEmail}
                onChange={(e) => setReporterEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-2 focus:outline-blue-700/20 min-h-[44px]"
              />
            </div>
          </div>
        </section>

        {formError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {formError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <p className="text-xs text-slate-500">
            Submitting creates a random complaint ID so you can track repairs publicly.
          </p>
          <button
            type="submit"
            disabled={submitting || compressing || analyzing}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 min-h-[46px]"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Submitting report...</span>
              </>
            ) : (
              <span>Submit issue report</span>
            )}
          </button>
        </div>
      </form>
    </main>
  );
}
