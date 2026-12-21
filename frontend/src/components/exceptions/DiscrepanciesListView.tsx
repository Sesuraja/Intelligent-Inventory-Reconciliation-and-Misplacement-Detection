import React, { useState, useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Search,
  X,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  HelpCircle,
  Eye
} from 'lucide-react';
import { DiscrepancyItem } from '../../types';
import { StatusBadge } from '../common/StatusBadge';
import { LoadingState } from '../common/LoadingState';

interface DiscrepanciesListViewProps {
  exceptions: DiscrepancyItem[];
  loading: boolean;
  selectedException: DiscrepancyItem | null;
  onSelectException: (exc: DiscrepancyItem) => void;
  onNavigateDetail?: (tabId: string) => void;
  initialFilter?: string;
}

export const DiscrepanciesListView: React.FC<DiscrepanciesListViewProps> = ({
  exceptions,
  loading,
  selectedException,
  onSelectException,
  onNavigateDetail,
  initialFilter
}) => {
  const [filterType, setFilterType] = useState(initialFilter || 'ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [shelfFilter, setShelfFilter] = useState('ALL');
  const [evidence, setEvidence] = useState<DiscrepancyItem | null>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (initialFilter) setFilterType(initialFilter); }, [initialFilter]);
  useEffect(() => { if (evidence && !drawer.current?.open) drawer.current?.showModal(); }, [evidence]);
  const availableShelves = Array.from(
    new Set(exceptions.map((e) => e.expected_shelf_code).filter((s): s is string => Boolean(s)))
  ).sort();
  const query = searchQuery.trim().toLowerCase();
  const matchesType = (exc: DiscrepancyItem, pillId: string) => {
    if (pillId === 'ALL') return true;
    const t = (exc.discrepancy_type || '').toUpperCase();
    const ps = (exc.predicted_state || '').toUpperCase();
    if (pillId === 'NEEDS_VERIFICATION') {
      return t === 'UNCERTAIN_VERIFY' || t === 'NEEDS_VERIFICATION' || (ps === 'UNCERTAIN_VERIFY' && !['MISPLACED', 'LIKELY_MISSING', 'AMBIGUOUS', 'POSSIBLE_UNREAD'].includes(t));
    }
    return t === pillId;
  };
  const filteredExceptions = exceptions.filter(exc =>
    matchesType(exc, filterType) &&
    (shelfFilter === 'ALL' || exc.expected_shelf_code === shelfFilter) &&
    [exc.epc, exc.product_name, exc.product_sku, exc.expected_shelf_code, exc.observed_shelf_code].some(value => value?.toLowerCase().includes(query))
  );
  const countFor = (type: string) => exceptions.filter(exc => matchesType(exc, type)).length;

  return (
    <div className="space-y-6 text-xs text-slate-800">

      {/* Top Banner */}
      <div className="work-panel p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold text-slate-900">Discrepancy Queue</h3>
          </div>
          <p className="text-slate-500 text-[13px] mt-1">
            Compare the expected shelf with reader observations. Open an EPC to inspect its evidence.
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs font-mono">
          <span className="text-slate-500">Unresolved</span>
          <span className="font-bold text-white bg-[var(--action)] px-2.5 py-0.5 rounded-full">
            {exceptions.length} Active
          </span>
        </div>
      </div>

      {/* Filter Pills & Search */}
      <div className="work-panel work-toolbar">
        <div className="subnav">
          {[
            { id: 'ALL', label: 'All Exceptions' },
            { id: 'MISPLACED', label: 'Misplaced' },
            { id: 'LIKELY_MISSING', label: 'Missing' },
            { id: 'AMBIGUOUS', label: 'Ambiguous' },
            { id: 'POSSIBLE_UNREAD', label: 'Possible unread' },
            { id: 'NEEDS_VERIFICATION', label: 'Needs verification' },
          ].map((pill) => {
            const count = countFor(pill.id);
            const active = filterType === pill.id;
            return (
              <button
                key={pill.id}
                aria-pressed={active}
                onClick={() => setFilterType(pill.id)}
              >
                <span>{pill.label}</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[12px] ${active ? 'bg-slate-100 text-slate-800' : 'text-slate-400'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[min(100%,220px)] flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
            <input
              type="text"
              aria-label="Search exceptions by EPC, SKU or product"
              placeholder="Search EPC, SKU, product or shelf"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white border border-slate-200/90 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[var(--utility)] shadow-xs"
            />
          </div>

          <select
            aria-label="Filter exceptions by expected shelf"
            value={shelfFilter}
            onChange={(e) => setShelfFilter(e.target.value)}
            className="bg-white border border-slate-200/90 rounded-xl px-3 py-1.5 text-xs text-slate-700 focus:outline-none shadow-xs"
          >
            <option value="ALL">All Shelves ({availableShelves.length})</option>
            {availableShelves.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {(filterType !== 'ALL' || searchQuery !== '' || shelfFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setFilterType('ALL');
                setSearchQuery('');
                setShelfFilter('ALL');
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200/90 bg-white text-slate-600 hover:text-[var(--utility)] hover:border-[var(--utility)] transition shadow-xs"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Discrepancy Table */}
      <div className="work-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="work-table exception-table">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                <th className="py-3 px-4">Tag EPC</th>
                <th className="py-3 px-4">Product / SKU</th>
                <th className="py-3 px-4">Discrepancy Type</th>
                <th className="py-3 px-4">Antenna</th>
                <th className="py-3 px-4">Expected</th>
                <th className="py-3 px-4">Observed</th>
                <th className="py-3 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12">
                    <LoadingState message="Fetching active inventory discrepancies..." />
                  </td>
                </tr>
              ) : filteredExceptions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 font-sans">
                    {exceptions.length ? 'No items match these filters.' : 'No open discrepancies.'}
                  </td>
                </tr>
              ) : (
                filteredExceptions.map((exc) => {
                  const isSelected = selectedException?.id === exc.id;
                  const isMisplaced = exc.discrepancy_type === 'MISPLACED';
                  return (
                    <tr
                      key={exc.id}
                      onClick={() => onSelectException(exc)}
                      className={`cursor-pointer transition ${
                        isMisplaced
                          ? isSelected
                            ? 'bg-rose-100/90 hover:bg-rose-100 border-l-4 border-l-rose-600 font-semibold'
                            : 'bg-rose-50/85 hover:bg-rose-100/75 border-l-4 border-l-rose-600'
                          : isSelected
                            ? 'bg-[var(--brand-tint)]/70 hover:bg-[var(--brand-tint)]/40 font-semibold'
                            : 'hover:bg-[var(--brand-tint)]/40'
                      }`}
                    >
                      <td className={`py-3 px-4 font-mono font-bold ${isMisplaced ? 'text-rose-900' : 'text-slate-900'}`}>
                        <div className="flex items-center space-x-2">
                          {isMisplaced && (
                            <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0 animate-pulse" />
                          )}
                          <span>{exc.epc}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-900 block">{exc.product_name}</span>
                        <span className="text-[12px] text-slate-400 font-mono">{exc.product_sku}</span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col space-y-1">
                          <StatusBadge status={exc.discrepancy_type} />
                          <span className="text-[12px] text-slate-500 font-mono">
                            Workflow: <strong className="uppercase text-slate-700">{exc.workflow_status || exc.status}</strong>
                          </span>
                          {exc.is_simulated && (
                            <span className="inline-block bg-[var(--brand-tint)] text-[var(--action-pressed)] text-[12px] font-bold px-1.5 py-0.2 rounded w-max">
                              SIMULATED
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-blue-600 font-semibold">
                        {exc.observed_antenna_id ? 'ANT-' + String(exc.observed_antenna_id).padStart(2, '0') : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-700">
                        {exc.expected_shelf_code}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        {exc.observed_shelf_code ? (
                          <span className={
                            exc.observed_shelf_code === exc.expected_shelf_code
                              ? 'text-emerald-700 font-bold'
                              : isMisplaced
                                ? 'text-rose-700 font-bold'
                                : 'text-amber-700 font-bold'
                          }>
                            {exc.observed_shelf_code}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Unread</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectException(exc);
                            setEvidence(exc);
                          }}
                          className="action-secondary evidence-action whitespace-nowrap"
                        >
                          View Evidence
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="py-3 px-4 border-t border-slate-200/80 bg-slate-50/50 flex justify-between items-center text-xs text-slate-500">
          <span>Showing {filteredExceptions.length} of {exceptions.length} exceptions</span>
          <span className="font-mono text-blue-700 font-medium"></span>
        </div>
      </div>

      <dialog ref={drawer} className="evidence-drawer" aria-labelledby="evidence-title" onClose={() => setEvidence(null)}>
        {evidence && <>
          <div className="flex items-center justify-between gap-3"><h2 id="evidence-title" className="text-xl font-semibold">Shelf Evidence</h2>
            <button className="action-secondary" aria-label="Close evidence" onClick={() => drawer.current?.close()}><X size={16} /></button></div>
          <div className="my-6"><p className="break-all font-mono text-base font-semibold">{evidence.epc}</p><p className="mb-3 text-sm text-slate-500">{evidence.product_name}</p><StatusBadge status={evidence.discrepancy_type} /></div>
          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-[var(--inset)] p-4 text-sm">
            <div><dt>Expected shelf</dt><dd>{evidence.expected_shelf_code || 'Unassigned'}</dd></div>
            <div><dt>Observed shelf</dt><dd>{evidence.observed_shelf_code || 'Unread'}</dd></div>
            <div><dt>Reported</dt><dd>{new Date(evidence.created_at).toLocaleString()}</dd></div>
            <div><dt>Workflow</dt><dd><StatusBadge status={evidence.workflow_status || evidence.status} /></dd></div>
          </dl>
          {evidence.root_cause && <p className="my-4 text-sm">{evidence.root_cause}</p>}
          {!!evidence.ai_evidence?.length && <ul className="my-4 list-disc space-y-2 pl-5 text-sm">{evidence.ai_evidence.map((line, i) => <li key={i}>{line}</li>)}</ul>}
          {!!evidence.candidate_locations?.length && <div className="my-4 text-sm"><h3 className="font-semibold">Candidate Shelves</h3>{evidence.candidate_locations.map(c => <p key={c.shelf_code}>{c.shelf_code} · {Math.round(c.probability * 100)}%</p>)}</div>}
          {evidence.recommended_action && <p className="my-4 text-sm">{evidence.recommended_action}</p>}
          <button className="action-primary mt-6" onClick={() => { onSelectException(evidence); drawer.current?.close(); onNavigateDetail?.('exceptions-actions'); }}>Open verification <ArrowRight size={16} /></button>
        </>}
      </dialog>
    </div>
  );
};
