import React, { useState, useMemo } from 'react';
import {
  Layers,
  Search,
  RotateCw,
  RotateCcw,
  SlidersHorizontal,
  Calendar,
  Columns3
} from 'lucide-react';
import { ExportMenu } from '../common/ExportMenu';
import { StatusBadge } from '../common/StatusBadge';
import { useAppSettings } from '../../context/SettingsContext';
import { escapeHtml, downloadBlobFile, openPrintPdfWindow } from '../../utils/exportUtils';

export interface ReportFilterParams {
  mode: 'live' | 'history';
  days: number;
  startDate: string;
  endDate: string;
  shelf: string;
  status: string;
}

const REPORT_COLUMNS = [
  { key: 'epc', label: 'Tag EPC', defaultOn: true },
  { key: 'box_id', label: 'Box ID', defaultOn: true },
  { key: 'sku', label: 'Master SKU', defaultOn: true },
  { key: 'product_name', label: 'Product Name', defaultOn: true },
  { key: 'expected_shelf', label: 'Expected Shelf', defaultOn: true },
  { key: 'observed_shelf', label: 'Observed Shelf', defaultOn: true },
  { key: 'status', label: 'Status', defaultOn: true },
  { key: 'source_action', label: 'Source', defaultOn: false },
  { key: 'last_reconciled', label: 'Timestamp', defaultOn: true },
] as const;

type ReportColumnKey = (typeof REPORT_COLUMNS)[number]['key'];

interface InventoryReconciliationReportViewProps {
  reconciliationRows: any[];
  accuracyStats: any;
  historyStoredCount?: number;
  allShelves?: string[];
  filterParams: ReportFilterParams;
  onChangeFilterParams: (next: ReportFilterParams) => void;
  loading: boolean;
  onRefresh: () => void;
}

export const InventoryReconciliationReportView: React.FC<InventoryReconciliationReportViewProps> = ({
  reconciliationRows,
  accuracyStats,
  historyStoredCount = 0,
  allShelves = [],
  filterParams,
  onChangeFilterParams,
  loading,
  onRefresh
}) => {
  const { settings } = useAppSettings();
  const [searchTerm, setSearchTerm] = useState('');
  const [skuFilter, setSkuFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [exporting, setExporting] = useState(false);
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [selectedColumns, setSelectedColumns] = useState<ReportColumnKey[]>(
    REPORT_COLUMNS.filter((c) => c.defaultOn).map((c) => c.key)
  );

  const toggleColumn = (key: ReportColumnKey) => {
    setSelectedColumns((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      return REPORT_COLUMNS.map((c) => c.key).filter((k) => k === key || prev.includes(k));
    });
  };

  const activeColumnDefs = REPORT_COLUMNS.filter((c) => selectedColumns.includes(c.key));

  const skuOptions = useMemo(() => {
    const set = new Set<string>();
    reconciliationRows.forEach((r) => {
      if (r.sku) set.add(String(r.sku));
    });
    return Array.from(set).sort();
  }, [reconciliationRows]);

  const sourceOptions = useMemo(() => {
    const set = new Set<string>();
    reconciliationRows.forEach((r) => {
      set.add(String(r.source_action || 'LIVE'));
    });
    return Array.from(set).sort();
  }, [reconciliationRows]);

  const hasActiveFilters =
    filterParams.mode !== 'live' ||
    Boolean(filterParams.startDate) ||
    Boolean(filterParams.endDate) ||
    filterParams.shelf !== 'ALL' ||
    filterParams.status !== 'ALL' ||
    skuFilter !== 'ALL' ||
    sourceFilter !== 'ALL' ||
    Boolean(searchTerm.trim());

  const resetFilters = () => {
    onChangeFilterParams({
      mode: 'live',
      days: 7,
      startDate: '',
      endDate: '',
      shelf: 'ALL',
      status: 'ALL',
    });
    setSkuFilter('ALL');
    setSourceFilter('ALL');
    setSearchTerm('');
  };

  const filteredRows = reconciliationRows.filter((r) => {
    if (skuFilter !== 'ALL' && String(r.sku || '') !== skuFilter) return false;
    if (sourceFilter !== 'ALL' && String(r.source_action || 'LIVE') !== sourceFilter) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      String(r.epc || '').toLowerCase().includes(q) ||
      String(r.box_id || '').toLowerCase().includes(q) ||
      String(r.sku || '').toLowerCase().includes(q) ||
      String(r.product_name || '').toLowerCase().includes(q) ||
      String(r.expected_shelf || '').toLowerCase().includes(q) ||
      String(r.observed_shelf || '').toLowerCase().includes(q) ||
      String(r.status || '').toLowerCase().includes(q) ||
      String(r.source_action || '').toLowerCase().includes(q)
    );
  });

  const isActivelyObserved = (r: any) =>
    Boolean(r.observed_shelf && r.observed_shelf !== 'N/A' && r.observed_shelf !== 'Unread') &&
    r.status !== 'LIKELY_MISSING' &&
    r.status !== 'POSSIBLE_UNREAD';

  const totalExpected = accuracyStats?.total_tracked_epcs ?? reconciliationRows.length;
  const observedCount = reconciliationRows.filter(isActivelyObserved).length;
  const inPlaceCount = accuracyStats?.metrics_breakdown?.in_place ?? reconciliationRows.filter((r) => r.status === 'IN_PLACE').length;
  const misplacedCount = accuracyStats?.metrics_breakdown?.misplaced ?? reconciliationRows.filter((r) => r.status === 'MISPLACED').length;
  const reconciliationRate = accuracyStats?.overall_accuracy_percentage ?? (totalExpected > 0 ? Math.round((inPlaceCount / totalExpected) * 1000) / 10 : 0);

  // Live per-shelf expected vs observed breakdown
  const shelfCodes = Array.from(
    new Set(
      reconciliationRows
        .flatMap((r) => [r.expected_shelf, r.observed_shelf])
        .filter((s): s is string => Boolean(s && s !== 'N/A'))
    )
  ).sort();
  const dropdownShelfCodes = Array.from(new Set([...allShelves, ...shelfCodes])).sort();
  const shelfStats = shelfCodes.map((code) => ({
    code,
    expected: reconciliationRows.filter((r) => r.expected_shelf === code).length,
    observed: reconciliationRows.filter((r) => r.observed_shelf === code && isActivelyObserved(r)).length,
    inPlace: reconciliationRows.filter((r) => r.expected_shelf === code && r.status === 'IN_PLACE').length
  }));
  const maxShelfCount = Math.max(1, ...shelfStats.flatMap((s) => [s.expected, s.observed]));

  const buildExportQuery = (fmt: string) => {
    const qs = new URLSearchParams();
    qs.set('format', fmt);
    qs.set('mode', filterParams.mode);
    qs.set('days', String(filterParams.days));
    if (filterParams.startDate) qs.set('start_date', filterParams.startDate);
    if (filterParams.endDate) qs.set('end_date', filterParams.endDate);
    if (filterParams.shelf && filterParams.shelf !== 'ALL') qs.set('shelf', filterParams.shelf);
    if (filterParams.status && filterParams.status !== 'ALL') qs.set('status', filterParams.status);
    if (searchTerm.trim()) qs.set('search', searchTerm.trim());
    if (selectedColumns.length > 0) {
      qs.set('columns', selectedColumns.join(','));
    }
    if (settings.currentUser?.name) {
      qs.set('prepared_by', settings.currentUser.name);
    }
    return qs.toString();
  };

  const handleDownloadFile = async (fmt: 'csv' | 'xlsx' | 'json') => {
    setExporting(true);
    try {
      await downloadBlobFile(
        `/api/v1/reports/export/reconciliation?${buildExportQuery(fmt)}`,
        `rfid_report_reconciliation_${filterParams.mode}_${new Date().toISOString().slice(0, 10)}.${fmt}`
      );
    } catch (err) {
      console.error('Export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  const handleExportPDF = async () => {
    setExporting(true);
    try {
      const rows = filteredRows;
      const reportHeading = 'Inventory Reconciliation & Audit Report';

      const shelfSummaryHtml = shelfStats
        .map(
          (s) => `
          <tr>
            <td><strong>${escapeHtml(s.code)}</strong></td>
            <td>${s.expected}</td>
            <td>${s.observed}</td>
            <td>${s.inPlace}</td>
          </tr>`
        )
        .join('');

      const formatPdfCell = (r: any, key: ReportColumnKey) => {
        if (key === 'epc') return `<td class="mono">${escapeHtml(r.epc)}</td>`;
        if (key === 'box_id') return `<td class="mono">${escapeHtml(r.box_id || '—')}</td>`;
        if (key === 'sku') return `<td class="mono">${escapeHtml(r.sku || '—')}</td>`;
        if (key === 'product_name') return `<td>${escapeHtml(r.product_name || '—')}</td>`;
        if (key === 'expected_shelf') return `<td class="mono">${escapeHtml(r.expected_shelf || 'N/A')}</td>`;
        if (key === 'observed_shelf') return `<td class="mono">${escapeHtml(r.observed_shelf && r.observed_shelf !== 'N/A' ? r.observed_shelf : 'Unread')}</td>`;
        if (key === 'status') return `<td><span class="badge ${r.status === 'IN_PLACE' ? 'ok' : r.status === 'MISPLACED' ? 'warn' : 'muted'}">${escapeHtml(r.status)}</span></td>`;
        if (key === 'source_action') return `<td class="mono">${escapeHtml(r.source_action || 'LIVE')}</td>`;
        if (key === 'last_reconciled') return `<td class="mono">${escapeHtml(r.last_reconciled ? new Date(r.last_reconciled).toLocaleString() : '—')}</td>`;
        return `<td></td>`;
      };

      const pdfCols = activeColumnDefs;

      const tableHeadersHtml = pdfCols
        .map((c) => `<th>${escapeHtml(c.label)}</th>`)
        .join('');

      const tableRowsHtml = rows
        .map((r) => `<tr>${pdfCols.map((c) => formatPdfCell(r, c.key)).join('')}</tr>`)
        .join('');

      const bodyHtml = `
        <div class="kpis">
          <div class="kpi"><div class="kpi-label">Expected Live Tags</div><div class="kpi-val">${totalExpected}</div></div>
          <div class="kpi"><div class="kpi-label">Observed by Readers</div><div class="kpi-val">${observedCount}</div></div>
          <div class="kpi"><div class="kpi-label">In-Place / Misplaced</div><div class="kpi-val">${inPlaceCount} / ${misplacedCount}</div></div>
        </div>
        ${shelfStats.length > 0 ? `<h4>Per-Shelf Distribution</h4><table><thead><tr><th>Shelf Code</th><th>Expected Tags</th><th>Observed Tags</th><th>In-Place</th></tr></thead><tbody>${shelfSummaryHtml}</tbody></table>` : ''}
        <h4>Detailed Tag &amp; Shelf Ledger</h4>
        <table><thead><tr>${tableHeadersHtml}</tr></thead><tbody>${tableRowsHtml}</tbody></table>
      `;

      openPrintPdfWindow({
        docTitle: `${settings.brandName || 'Inventory AIoT'} - ${reportHeading}`,
        companyName: settings.companyName,
        brandName: settings.brandName,
        facilityCode: settings.facilityCode,
        logoUrl: settings.logoUrl,
        heading: reportHeading,
        metaLines: [
          `<strong>Generated:</strong> ${escapeHtml(new Date().toLocaleString())}`,
          `<strong>Prepared By:</strong> ${escapeHtml(settings.currentUser?.name || 'Operator')}`,
          `<strong>Records:</strong> ${rows.length}`,
        ],
        bodyHtml,
      });
    } catch (err) {
      console.error('PDF export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 text-xs text-slate-800">

      {/* Top Banner */}
      <div className="work-panel p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Layers className="w-5 h-5 text-[#ff5500]" />
            <h3 className="text-base font-bold text-slate-900">Reconciliation Ledger</h3>
          </div>
          <p className="text-slate-500 text-[13px] mt-1">
            Compare master stock with reader observations. The export uses your selected rows and columns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportMenu label="Export report" busy={exporting} onPdf={handleExportPDF} onFile={handleDownloadFile} />

          <button
            onClick={onRefresh}
            className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-xl transition cursor-pointer"
            title="Refresh"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Customize Report Controls (7-Day Real-Time History + Filters + Columns) */}
      <div className="work-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center space-x-1.5 text-[13px] font-bold text-slate-700 uppercase tracking-wider mr-1">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#ff5500]" />
              <span>Report Filters</span>
            </span>

            <div className="subnav">
              <button
                aria-pressed={filterParams.mode === 'live'}
                onClick={() => onChangeFilterParams({ ...filterParams, mode: 'live', startDate: '', endDate: '' })}
              >
                Live State
              </button>
              <button
                aria-pressed={filterParams.mode === 'history' && filterParams.days === 1 && !filterParams.startDate && !filterParams.endDate}
                onClick={() => onChangeFilterParams({ ...filterParams, mode: 'history', days: 1, startDate: '', endDate: '' })}
              >
                Last 24h
              </button>
              <button
                aria-pressed={filterParams.mode === 'history' && filterParams.days === 7 && !filterParams.startDate && !filterParams.endDate}
                onClick={() => onChangeFilterParams({ ...filterParams, mode: 'history', days: 7, startDate: '', endDate: '' })}
              >
                Last 7 Days ({historyStoredCount} stored)
              </button>
            </div>

            <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={filterParams.startDate}
                onChange={(e) => onChangeFilterParams({ ...filterParams, mode: 'history', startDate: e.target.value })}
                className="bg-transparent text-[13px] text-slate-700 focus:outline-none"
                title="Start Date (within 7-day store)"
              />
              <span className="text-slate-400">→</span>
              <input
                type="date"
                value={filterParams.endDate}
                onChange={(e) => onChangeFilterParams({ ...filterParams, mode: 'history', endDate: e.target.value })}
                className="bg-transparent text-[13px] text-slate-700 focus:outline-none"
                title="End Date"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter report by shelf"
              value={filterParams.shelf}
              onChange={(e) => onChangeFilterParams({ ...filterParams, shelf: e.target.value })}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[13px] font-semibold text-slate-700 focus:outline-none focus:border-[#ff5500]"
            >
              <option value="ALL">All Shelves</option>
              {dropdownShelfCodes.map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>

            <select
              aria-label="Filter report by status"
              value={filterParams.status}
              onChange={(e) => onChangeFilterParams({ ...filterParams, status: e.target.value })}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[13px] font-semibold text-slate-700 focus:outline-none focus:border-[#ff5500]"
            >
              <option value="ALL">All Statuses</option>
              <option value="IN_PLACE">IN_PLACE</option>
              <option value="MISPLACED">MISPLACED</option>
              <option value="LIKELY_MISSING">LIKELY_MISSING</option>
              <option value="POSSIBLE_UNREAD">POSSIBLE_UNREAD</option>
              <option value="AMBIGUOUS">AMBIGUOUS</option>
            </select>

            <select
              aria-label="Filter report by SKU"
              value={skuFilter}
              onChange={(e) => setSkuFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[13px] font-semibold text-slate-700 focus:outline-none focus:border-[#ff5500]"
            >
              <option value="ALL">All SKUs</option>
              {skuOptions.map((sku) => (
                <option key={sku} value={sku}>{sku}</option>
              ))}
            </select>

            <select
              aria-label="Filter report by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[13px] font-semibold text-slate-700 focus:outline-none focus:border-[#ff5500]"
            >
              <option value="ALL">All Sources</option>
              {sourceOptions.map((src) => (
                <option key={src} value={src}>{src}</option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl text-[13px] font-semibold bg-[#fff3eb] text-[#b83b00] border border-[#ffd1b3] hover:bg-[#ffe5d4] transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}

            <button
              aria-expanded={showColumnPicker}
              onClick={() => setShowColumnPicker((v) => !v)}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-[13px] font-semibold border transition cursor-pointer ${showColumnPicker
                  ? 'bg-[#fff3eb] border-[#ffd1b3] text-[#b83b00]'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Columns ({selectedColumns.length}/{REPORT_COLUMNS.length})</span>
            </button>
          </div>
        </div>

        {showColumnPicker && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-slate-500 font-medium mr-1">Include in table &amp; exports:</span>
            {REPORT_COLUMNS.map((col) => {
              const checked = selectedColumns.includes(col.key);
              return (
                <label
                  key={col.key}
                  className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border text-[13px] font-medium cursor-pointer transition ${checked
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

      {/* KPI Stats Row (Live DB Metrics) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="work-panel report-metric">
          <span className="text-sm font-medium text-slate-700">Expected Live Tags</span>
          <strong>{totalExpected}</strong>
          <span className="text-[13px] text-slate-500 mt-0.5 block">Tracked live EPCs in database</span>
        </div>

        <div className="work-panel report-metric">
          <span className="text-sm font-medium text-slate-700">Observed by Readers</span>
          <strong>{observedCount}</strong>
          <span className="text-[13px] text-slate-500 mt-0.5 block">
            {inPlaceCount} in-place | {misplacedCount} misplaced
          </span>
        </div>
      </div>

      {/* Live Per-Shelf Expected vs Observed Breakdown */}
      <div className="work-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-bold text-slate-900 text-sm">Shelf Distribution</h4>
            <p className="text-[13px] text-slate-400">Expected and observed tag counts by shelf</p>
          </div>
          <div className="flex items-center space-x-4 text-[13px] font-mono">
            <div className="flex items-center space-x-1.5">
              <span className="chart-dot bg-[var(--utility-light)]" />
              <span>Expected</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <span className="chart-dot bg-[var(--online)]" />
              <span>Observed</span>
            </div>
          </div>
        </div>

        {shelfStats.length === 0 ? (
          <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center text-slate-400">
            No shelf reconciliation data available yet.
          </div>
        ) : (
          <div className="space-y-3">
            {shelfStats.map((s) => (
              <div key={s.code} className="space-y-1">
                <div className="flex items-center justify-between text-[13px] font-mono">
                  <span className="font-bold text-slate-800">{s.code}</span>
                  <span className="text-slate-500">
                    Expected: <strong>{s.expected}</strong> • Observed: <strong className="text-blue-600">{s.observed}</strong> • In-Place: <strong className="text-emerald-600">{s.inPlace}</strong>
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--utility-light)] rounded-full transition-all"
                      style={{ width: `${(s.expected / maxShelfCount) * 100}%` }}
                    />
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--online)] rounded-full transition-all"
                      style={{ width: `${(s.observed / maxShelfCount) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reconciliation Records Table */}
      <div className="work-panel overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
            <input
              type="text"
              placeholder="Search by EPC, SKU or product..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 border border-[#ebe8e4] rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500 font-mono">{filteredRows.length} items logged</span>
        </div>

        <div className="overflow-x-auto">
          <table className="work-table">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                {activeColumnDefs.map((col) => (
                  <th key={col.key} className="py-3 px-4">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading && filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={activeColumnDefs.length} className="py-8 text-center text-slate-400">
                    Loading live reconciliation records...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={activeColumnDefs.length} className="py-8 text-center text-slate-400">
                    No reconciliation records matched your filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => (
                  <tr key={`${row.epc}-${row.last_reconciled || idx}`} className="hover:bg-slate-50/80 transition">
                    {activeColumnDefs.map((col) => {
                      if (col.key === 'epc') return <td key={col.key} className="py-2.5 px-4 font-mono font-bold text-slate-900">{row.epc}</td>;
                      if (col.key === 'box_id') return <td key={col.key} className="py-2.5 px-4 font-mono text-slate-600">{row.box_id || '—'}</td>;
                      if (col.key === 'sku') return <td key={col.key} className="py-2.5 px-4 font-mono text-slate-600">{row.sku || '—'}</td>;
                      if (col.key === 'product_name') return <td key={col.key} className="py-2.5 px-4 font-medium text-slate-900">{row.product_name || '—'}</td>;
                      if (col.key === 'expected_shelf') return <td key={col.key} className="py-2.5 px-4 font-mono font-bold text-blue-600">{row.expected_shelf || 'N/A'}</td>;
                      if (col.key === 'observed_shelf') return <td key={col.key} className="py-2.5 px-4 font-mono font-bold text-slate-800">{row.observed_shelf && row.observed_shelf !== 'N/A' ? row.observed_shelf : 'Unread'}</td>;
                      if (col.key === 'status') return <td key={col.key} className="py-2.5 px-4"><StatusBadge status={row.status} /></td>;
                      if (col.key === 'source_action') return <td key={col.key} className="py-2.5 px-4 font-mono text-[13px] text-slate-500">{row.source_action || 'LIVE'}</td>;
                      if (col.key === 'last_reconciled') return <td key={col.key} className="py-2.5 px-4 font-mono text-[13px] text-slate-500">{row.last_reconciled ? new Date(row.last_reconciled).toLocaleString() : '—'}</td>;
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
