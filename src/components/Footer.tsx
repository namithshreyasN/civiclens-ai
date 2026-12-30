import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div>
          <span className="font-semibold text-slate-900">CivicLens</span>
          <span className="mx-2 text-slate-300" aria-hidden="true">
            ·
          </span>
          <span>Citizen names and emails are kept strictly private and never displayed publicly.</span>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-sm">
          <Link to="/" className="hover:text-slate-900 transition-colors whitespace-nowrap">
            Home
          </Link>
          <Link to="/report" className="hover:text-slate-900 transition-colors whitespace-nowrap">
            Report
          </Link>
          <Link to="/track" className="hover:text-slate-900 transition-colors whitespace-nowrap">
            Track
          </Link>
          <Link to="/admin" className="hover:text-slate-900 transition-colors whitespace-nowrap">
            Admin
          </Link>
        </div>
      </div>
    </footer>
  );
}
