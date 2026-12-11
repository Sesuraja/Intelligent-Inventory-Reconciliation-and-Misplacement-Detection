import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  History,
  Search,
  RotateCw,
  RotateCcw,
  SlidersHorizontal,
  Calendar,
  Columns3,
  ArrowRight
} from 'lucide-react';
import { ExportMenu } from '../common/ExportMenu';
import { api, subscribeRealtimeSync } from '../../services/api';
import { useAppSettings } from '../../context/SettingsContext';
import { escapeHtml, downloadBlobFile, openPrintPdfWindow } from '../../utils/exportUtils';

type HistoryCategory = 'all' | 'reconciliation' | 'movements' | 'tag_assignments' | 'verifications' | 'audit';

const HISTORY_COLUMNS = [
  { key: 'timestamp', label: 'Timestamp', defaultOn: true },
  { key: 'category', label: 'Category', defaultOn: true },
  { key: 'epc', label: 'Tag EPC', defaultOn: true },
  { key: 'box_id', label: 'Box ID', defaultOn: false },
  { key: 'sku', label: 'SKU', defaultOn: true },
  { key: 'product_name', label: 'Product / Entity', defaultOn: true },
  { key: 'from_location', label: 'From / Expected', defaultOn: true },
  { key: 'to_location', label: 'To / Observed', defaultOn: true },
  { key: 'status_or_action', label: 'Status / Action', defaultOn: true },
  { key: 'actor', label: 'Actor / Source', defaultOn: true },
] as const;

type HistoryColumnKey = (typeof HISTORY_COLUMNS)[number]['key'];

const CATEGORY_LABELS: Record<HistoryCategory, string> = {
  all: 'All History',
  reconciliation: 'Reconciliation',
  movements: 'Movements',
  tag_assignments: 'Tag Assignments',
  verifications: 'Verifications',
  audit: 'Audit Logs',
};

const CATEGORY_BADGE_CLASS: Record<string, string> = {
  reconciliation: 'bg-blue-50 text-blue-700 border-blue-200',
  movements: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  tag_assignments: 'bg-[#fff3eb] text-[#b83b00] border-[#ffd1b3]',
  verifications: 'bg-amber-50 text-amber-700 border-amber-200',
  audit: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const HistoryTab: React.FC = () => {
  const { settings } = useAppSettings();
  const [records, setRecords] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [category, setCategory] = useState<HistoryCategory>('all');
  const [days, setDays] = useState<number>(7);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [shelfFilter, setShelfFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [actorFilter, setActorFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [selectedColumns, setSelectedColumns] = useState<HistoryColumnKey[]>(
    HISTORY_COLUMNS.filter((c) => c.defaultOn).map((c) => c.key)
  );

  const loadHistory = useCallback(async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.getUnifiedHistory({
        category,
        days,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        limit: 1500,
      });
      setRecords(res.records || []);
      setCounts(res.counts || {});
    } catch (err) {
      console.error('Error fetching history:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [category, days, startDate, endDate]);

  useEffect(() => {
    loadHistory(false);
    const timer = setInterval(() => loadHistory(true), 5000);
    const unsubscribe = subscribeRealtimeSync(() => loadHistory(true));
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [loadHistory]);

  const toggleColumn = (key: HistoryColumnKey) => {
    setSelectedColumns((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      return HISTORY_COLUMNS.map((c) => c.key).filter((k) => k === key || prev.includes(k));
    });
  };

  const activeColumnDefs = HISTORY_COLUMNS.filter((c) => selectedColumns.includes(c.key));

  const shelfOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      [r.from_location, r.to_location].forEach((loc) => {
        if (loc && loc !== '—' && loc !== 'N/A' && loc !== 'Unread') {
          set.add(String(loc));
        }
      });
    });
    return Array.from(set).sort();
  }, [records]);

  const statusOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.status_or_action) set.add(String(r.status_or_action));
    });
    return Array.from(set).sort();
  }, [records]);

  const actorOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.actor) set.add(String(r.actor));
    });
    return Array.from(set).sort();
  }, [records]);

  const hasActiveFilters =
    category !== 'all' ||
    days !== 7 ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    shelfFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    actorFilter !== 'ALL' ||
    Boolean(searchTerm.trim());

  const resetFilters = () => {
    setCategory('all');
    setDays(7);
    setStartDate('');
    setEndDate('');
    setShelfFilter('ALL');
    setStatusFilter('ALL');
    setActorFilter('ALL');
    setSearchTerm('');
  };

  const filteredRecords = records.filter((r) => {
    if (shelfFilter !== 'ALL' && r.from_location !== shelfFilter && r.to_location !== shelfFilter) {
      return false;
    }
    if (statusFilter !== 'ALL' && String(r.status_or_action || '') !== statusFilter) {
      return false;
    }
    if (actorFilter !== 'ALL' && String(r.actor || '') !== actorFilter) {
      return false;
    }
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      String(r.epc || '').toLowerCase().includes(q) ||
      String(r.box_id || '').toLowerCase().includes(q) ||
      String(r.sku || '').toLowerCase().includes(q) ||
      String(r.product_name || '').toLowerCase().includes(q) ||
      String(r.from_location || '').toLowerCase().includes(q) ||
      String(r.to_location || '').toLowerCase().includes(q) ||
      String(r.status_or_action || '').toLowerCase().includes(q) ||
      String(r.actor || '').toLowerCase().includes(q)
    );
  });

  const buildExportQuery = (fmt: string) => {
    const qs = new URLSearchParams();
    qs.set('format', fmt);
    qs.set('category', category);
    qs.set('days', String(days));
    if (startDate) qs.set('start_date', startDate);
    if (endDate) qs.set('end_date', endDate);
    if (searchTerm.trim()) qs.set('search', searchTerm.trim());
    if (selectedColumns.length > 0) qs.set('columns', selectedColumns.join(','));
    if (settings.currentUser?.name) qs.set('prepared_by', settings.currentUser.name);
    return qs.toString();
  };

  const handleDownloadFile = async (fmt: 'json' | 'csv' | 'xlsx') => {
    setExporting(true);
    try {
      await downloadBlobFile(
        `/api/v1/reports/export/history?${buildExportQuery(fmt)}`,
        `rfid_history_${category}_${new Date().toISOString().slice(0, 10)}.${fmt}`
      );
    } catch (err) {
      console.error('History export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  const handleExportPDF = () => {
    setExporting(true);
    try {
      const headersHtml = activeColumnDefs.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('');
      const rowsHtml = filteredRecords
        .map((r) => {
          const cells = activeColumnDefs
            .map((c) => {
              const raw = r[c.key];
              if (c.key === 'timestamp') {
                return `<td class="mono">${escapeHtml(raw ? new Date(raw).toLocaleString() : '—')}</td>`;
              }
              if (c.key === 'epc' || c.key === 'sku' || c.key === 'box_id' || c.key === 'from_location' || c.key === 'to_location') {
                return `<td class="mono">${escapeHtml(raw || '—')}</td>`;
              }
              return `<td>${escapeHtml(raw || '—')}</td>`;
            })
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');

      openPrintPdfWindow({
        docTitle: `${settings.brandName || 'Inventory AIoT'} - System History Audit Report`,
        companyName: settings.companyName,
        brandName: settings.brandName,
        facilityCode: settings.facilityCode,
        logoUrl: settings.logoUrl,
        heading: 'Real-Time Inventory, Movement & Audit History Ledger',
        metaLines: [
          `<strong>Category:</strong> ${escapeHtml(CATEGORY_LABELS[category])}`,
          `<strong>Records:</strong> ${filteredRecords.length} • <strong>Window:</strong> ${startDate || `Last ${days}d`}${endDate ? ` → ${endDate}` : ''}`,
          `<strong>Generated:</strong> ${escapeHtml(new Date().toLocaleString())} by ${escapeHtml(settings.currentUser?.name || 'Operator')}`,
        ],
        bodyHtml: `<table><thead><tr>${headersHtml}</tr></thead><tbody>${rowsHtml}</tbody></table>`,
      });
    } finally {
      setExporting(false);
    }
  };

  const totalAllCount = Object.values(counts).reduce((acc, n) => acc + (n || 0), 0);

  return (
    <div className="space-y-6 text-xs text-slate-800">
      {/* Top Banner + Export Actions */}
      <div className="work-panel p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <History className="w-5 h-5 text-[#ff5500]" />
            <h3 className="text-base font-bold text-slate-900">Activity log</h3>
          </div>
          <p className="text-slate-500 text-[11px] mt-1">
            Filter by event type and date to trace a tag, shelf or operator action.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportMenu label="Export history" busy={exporting} onPdf={handleExportPDF} onFile={handleDownloadFile} />
          <button
            onClick={() => loadHistory(false)}
            className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-xl transition cursor-pointer"
            title="Refresh History"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Category Summary Pills */}
      <div className="work-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="subnav module-nav">
            {(Object.keys(CATEGORY_LABELS) as HistoryCategory[]).map((cat) => {
              const count = cat === 'all' ? totalAllCount : (counts[cat] || 0);
              return (
                <button
                  key={cat}
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat)}
                >
                  {CATEGORY_LABELS[cat]} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="subnav">
              {[1, 7, 30].map((d) => (
                <button
                  key={d}
                  aria-pressed={!startDate && !endDate && days === d}
                  onClick={() => {
                    setDays(d);
                    setStartDate('');
                    setEndDate('');
                  }}
                >
                  {d === 1 ? '24h' : `${d}d`}
                </button>
              ))}
            </div>

            <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-[11px] text-slate-700 focus:outline-none"
                title="Start Date"
              />
              <span className="text-slate-400">→</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-transparent text-[11px] text-slate-700 focus:outline-none"
                title="End Date"
              />
            </div>

            <button
              aria-expanded={showColumnPicker}
              onClick={() => setShowColumnPicker((v) => !v)}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                showColumnPicker
                  ? 'bg-[#fff3eb] border-[#ffd1b3] text-[#b83b00]'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Columns ({selectedColumns.length}/{HISTORY_COLUMNS.length})</span>
            </button>
          </div>
        </div>

        {/* Attribute Filters Bar */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center space-x-1.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider mr-1">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#ff5500]" />
              <span>Filters</span>
            </span>

            <select
              aria-label="Filter history by shelf or location"
              value={shelfFilter}
              onChange={(e) => setShelfFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-[#ff5500]"
            >
              <option value="ALL">All Shelves / Locations</option>
              {shelfOptions.map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>

            <select
              aria-label="Filter history by status or action"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-[#ff5500]"
            >
              <option value="ALL">All Statuses / Actions</option>
              {statusOptions.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>

            <select
              aria-label="Filter history by actor or source"
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-[#ff5500]"
            >
              <option value="ALL">All Actors / Sources</option>
              {actorOptions.map((act) => (
                <option key={act} value={act}>{act}</option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-[#fff3eb] text-[#b83b00] border border-[#ffd1b3] hover:bg-[#ffe5d4] transition cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset filters</span>
            </button>
          )}
        </div>

        {showColumnPicker && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500 font-medium mr-1">Include in table &amp; exports:</span>
            {HISTORY_COLUMNS.map((col) => {
              const checked = selectedColumns.includes(col.key);
              return (
                <label
                  key={col.key}
                  className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition ${
                    checked
                      ? 'bg-[#fff3eb] border-[#ffd1b3] text-[#b83b00]'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleColumn(col.key)}
                    className="rounded border-slate-300 text-[#ff5500] focus:ring-0"
                  />
                  <span>{col.label}</span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* History Table */}
      <div className="work-panel overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
            <input
              type="text"
              aria-label="Search history"
              placeholder="Search EPC, SKU, shelf, action or actor"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 border border-[#ebe8e4] rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500 font-mono">{filteredRecords.length} history events</span>
        </div>

        <div className="overflow-x-auto">
          <table className="work-table">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                {activeColumnDefs.map((col) => (
                  <th key={col.key} className="py-3 px-4">{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading && filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={activeColumnDefs.length} className="py-8 text-center text-slate-400">
                    Loading real-time history...
                  </td>
                </tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={activeColumnDefs.length} className="py-8 text-center text-slate-400">
                    No history events matched your filters.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition">
                    {activeColumnDefs.map((col) => {
                      if (col.key === 'timestamp') {
                        return (
                          <td key={col.key} className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {row.timestamp ? new Date(row.timestamp).toLocaleString() : '—'}
                          </td>
                        );
                      }
                      if (col.key === 'category') {
                        const cls = CATEGORY_BADGE_CLASS[row.category] || 'bg-slate-100 text-slate-700 border-slate-200';
                        return (
                          <td key={col.key} className="py-2.5 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase ${cls}`}>
                              {row.category}
                            </span>
                          </td>
                        );
                      }
                      if (col.key === 'epc') {
                        return <td key={col.key} className="py-2.5 px-4 font-mono font-bold text-slate-900">{row.epc || '—'}</td>;
                      }
                      if (col.key === 'box_id') {
                        return <td key={col.key} className="py-2.5 px-4 font-mono text-slate-600">{row.box_id || '—'}</td>;
                      }
                      if (col.key === 'sku') {
                        return <td key={col.key} className="py-2.5 px-4 font-mono text-slate-600">{row.sku || '—'}</td>;
                      }
                      if (col.key === 'product_name') {
                        return <td key={col.key} className="py-2.5 px-4 font-medium text-slate-900">{row.product_name || '—'}</td>;
                      }
                      if (col.key === 'from_location') {
                        return <td key={col.key} className="py-2.5 px-4 font-mono text-slate-600">{row.from_location || '—'}</td>;
                      }
                      if (col.key === 'to_location') {
                        return (
                          <td key={col.key} className="py-2.5 px-4 font-mono font-bold text-blue-600">
                            <span className="inline-flex items-center space-x-1">
                              <ArrowRight className="w-3 h-3 text-slate-400" />
                              <span>{row.to_location || '—'}</span>
                            </span>
                          </td>
                        );
                      }
                      if (col.key === 'status_or_action') {
                        return (
                          <td key={col.key} className="py-2.5 px-4 font-mono font-semibold text-slate-800">
                            {row.status_or_action || '—'}
                          </td>
                        );
                      }
                      if (col.key === 'actor') {
                        return <td key={col.key} className="py-2.5 px-4 font-mono text-[11px] text-slate-600">{row.actor || '—'}</td>;
                      }
                      return null;
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
