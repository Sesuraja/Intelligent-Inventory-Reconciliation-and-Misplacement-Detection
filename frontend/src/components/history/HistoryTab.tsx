import React, { useState, useEffect, useCallback } from 'react';
import {
  History,
  Search,
  Download,
  FileSpreadsheet,
  FileText,
  FileJson,
  RotateCw,
  Calendar,
  Columns3,
  ArrowRight
} from 'lucide-react';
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
  { key: 'details', label: 'Details', defaultOn: true },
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
  tag_assignments: 'bg-purple-50 text-purple-700 border-purple-200',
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

  const filteredRecords = records.filter((r) => {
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
      String(r.actor || '').toLowerCase().includes(q) ||
      String(r.details || '').toLowerCase().includes(q)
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
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <History className="w-5 h-5 text-indigo-600" />
            <h3 className="text-base font-bold text-slate-900">Real-Time System &amp; Inventory History</h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
              Live Audit Trail
            </span>
          </div>
          <p className="text-slate-500 text-[11px] mt-1">
            Unified chronological log of 7-day reconciliation snapshots, stock movements, tag assignments, verifications, and audit events.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportPDF}
            disabled={exporting}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
            title="Export Branded PDF"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>

          <button
            onClick={() => handleDownloadFile('xlsx')}
            disabled={exporting}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
            title="Download Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>

          <button
            onClick={() => handleDownloadFile('csv')}
            disabled={exporting}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
            title="Download CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            onClick={() => handleDownloadFile('json')}
            disabled={exporting}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
            title="Download JSON"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>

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
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            {(Object.keys(CATEGORY_LABELS) as HistoryCategory[]).map((cat) => {
              const count = cat === 'all' ? totalAllCount : (counts[cat] || 0);
              return (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    category === cat
                      ? 'bg-white text-indigo-700 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {CATEGORY_LABELS[cat]} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-slate-100 p-1 rounded-xl gap-1">
              {[1, 7, 30].map((d) => (
                <button
                  key={d}
                  onClick={() => {
                    setDays(d);
                    setStartDate('');
                    setEndDate('');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    !startDate && days === d
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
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
              onClick={() => setShowColumnPicker((v) => !v)}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                showColumnPicker
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Columns ({selectedColumns.length}/{HISTORY_COLUMNS.length})</span>
            </button>
          </div>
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
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleColumn(col.key)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-0"
                  />
                  <span>{col.label}</span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* History Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
            <input
              type="text"
              placeholder="Search EPC, SKU, product, shelf, action, actor..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200/90 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500 font-mono">{filteredRecords.length} history events</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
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
                      if (col.key === 'details') {
                        return <td key={col.key} className="py-2.5 px-4 text-[11px] text-slate-500 max-w-xs truncate" title={row.details}>{row.details || '—'}</td>;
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
