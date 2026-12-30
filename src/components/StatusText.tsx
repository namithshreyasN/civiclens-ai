import type { IssueSeverity, IssueStatus } from '../../shared/types.ts';

export const STATUS_COLORS: Record<IssueStatus, string> = {
  Pending: '#D97706',
  'In Progress': '#2563EB',
  Resolved: '#16A34A',
};

const STATUS_TEXT_CLASS: Record<IssueStatus, string> = {
  Pending: 'text-amber-800',
  'In Progress': 'text-blue-800',
  Resolved: 'text-emerald-800',
};

const SEVERITY_TEXT_CLASS: Record<IssueSeverity, string> = {
  High: 'text-red-700 font-semibold',
  Medium: 'text-amber-800 font-medium',
  Low: 'text-slate-700 font-medium',
};

export function StatusText({ status }: { status: IssueStatus }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${STATUS_TEXT_CLASS[status]}`}>
      <span
        className="inline-block h-2 w-2 rounded-xs shrink-0"
        style={{ backgroundColor: STATUS_COLORS[status] }}
        aria-hidden="true"
      />
      <span>{status}</span>
    </span>
  );
}

export function SeverityText({ severity }: { severity: IssueSeverity }) {
  return <span className={`text-xs ${SEVERITY_TEXT_CLASS[severity]}`}>{severity} priority</span>;
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
