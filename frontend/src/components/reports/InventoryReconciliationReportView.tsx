import React, { useState } from 'react';
import {
  Layers,
  Search,
  Download,
  FileSpreadsheet,
  FileText,
  FileJson,
  RotateCw,
  SlidersHorizontal,
  Calendar,
  Columns3
} from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge';
import { useAppSettings } from '../../context/SettingsContext';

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
  { key: 'confidence', label: 'Confidence', defaultOn: true },
  { key: 'source_action', label: 'Source', defaultOn: false },
  { key: 'last_reconciled', label: 'Timestamp', defaultOn: true },
] as const;

type ReportColumnKey = (typeof REPORT_COLUMNS)[number]['key'];

interface InventoryReconciliationReportViewProps {
  reconciliationRows: any[];
  accuracyStats: any;
  historyStoredCount?: number;
  filterParams: ReportFilterParams;
  onChangeFilterParams: (next: ReportFilterParams) => void;
  loading: boolean;
  onRefresh: () => void;
}

export const InventoryReconciliationReportView: React.FC<InventoryReconciliationReportViewProps> = ({
  reconciliationRows,
  accuracyStats,
  historyStoredCount = 0,
  filterParams,
  onChangeFilterParams,
  loading,
  onRefresh
}) => {
  const { settings } = useAppSettings();
  const [searchTerm, setSearchTerm] = useState('');
  const [exportDataset, setExportDataset] = useState<'reconciliation' | 'exceptions'>('reconciliation');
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

  const filteredRows = reconciliationRows.filter((r) =>
    r.epc?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.box_id?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.sku?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.product_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalExpected = accuracyStats?.total_tracked_epcs ?? reconciliationRows.length;
  const observedCount = reconciliationRows.filter((r) => r.observed_shelf && r.observed_shelf !== 'N/A').length;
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
  const shelfStats = shelfCodes.map((code) => ({
    code,
    expected: reconciliationRows.filter((r) => r.expected_shelf === code).length,
    observed: reconciliationRows.filter((r) => r.observed_shelf === code).length,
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
    if (exportDataset === 'reconciliation' && selectedColumns.length > 0) {
      qs.set('columns', selectedColumns.join(','));
    }
    return qs.toString();
  };

  const handleDownloadFile = async (fmt: 'csv' | 'xlsx' | 'json') => {
    setExporting(true);
    try {
      const res = await fetch(`/api/v1/reports/export/${exportDataset}?${buildExportQuery(fmt)}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rfid_report_${exportDataset}_${filterParams.mode}_${new Date().toISOString().slice(0, 10)}.${fmt}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  const handleExportPDF = async () => {
    setExporting(true);
    try {
      let rows = filteredRows;
      let reportHeading = 'Inventory Reconciliation & Audit Report';
      if (exportDataset === 'exceptions') {
        const res = await fetch('/api/v1/reports/export/exceptions?format=json');
        const json = await res.json();
        rows = (json.records || []).map((r: any) => ({
          epc: r.EPC,
          sku: r['Discrepancy Type'] || '',
          product_name: r['Product Name'] || '',
          expected_shelf: r['Expected Shelf'] || 'N/A',
          observed_shelf: r['Observed Shelf'] || 'Unread',
          status: r.Status || '',
          confidence: r.Confidence ?? 0.9
        }));
        reportHeading = 'Discrepancies & Exception Audit Report';
      }

      const escapeHtml = (v: any) =>
        String(v ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      const companyName = escapeHtml(settings.companyName || 'Aperture Logistics Facility');
      const brandName = escapeHtml(settings.brandName || 'Inventory AIoT');
      const facilityCode = escapeHtml(settings.facilityCode || 'FAC-04');
      const operatorName = escapeHtml(settings.currentUser?.name || 'System Operator');
      const generatedAt = new Date().toLocaleString();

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
        if (key === 'confidence') return `<td class="mono right">${Math.round((Number(r.confidence) || 0.95) * 100)}%</td>`;
        if (key === 'source_action') return `<td class="mono">${escapeHtml(r.source_action || 'LIVE')}</td>`;
        if (key === 'last_reconciled') return `<td class="mono">${escapeHtml(r.last_reconciled ? new Date(r.last_reconciled).toLocaleString() : '—')}</td>`;
        return `<td></td>`;
      };

      const pdfCols = exportDataset === 'exceptions'
        ? activeColumnDefs.filter((c) => c.key !== 'box_id' && c.key !== 'source_action' && c.key !== 'last_reconciled')
        : activeColumnDefs;

      const tableHeadersHtml = pdfCols
        .map((c) => `<th${c.key === 'confidence' ? ' class="right"' : ''}>${escapeHtml(c.label)}</th>`)
        .join('');

      const tableRowsHtml = rows
        .map((r) => `<tr>${pdfCols.map((c) => formatPdfCell(r, c.key)).join('')}</tr>`)
        .join('');

      const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${brandName} - ${reportHeading}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 11px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo { width: 42px; height: 42px; background: #1e3a8a; border-radius: 10px; display: flex; align-items: center; justify-content: center; }
    .company { font-size: 16px; font-weight: 800; color: #0f172a; margin: 0; }
    .sub { font-size: 11px; color: #475569; margin: 2px 0 0; }
    .meta { text-align: right; font-size: 10px; color: #475569; line-height: 1.5; }
    .meta strong { color: #0f172a; }
    .title-bar { background: #f1f5f9; border-left: 4px solid #1e3a8a; padding: 8px 12px; margin-bottom: 14px; font-weight: 700; font-size: 13px; color: #1e293b; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #ffffff; }
    .kpi-label { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 18px; font-weight: 800; color: #0f172a; margin-top: 2px; font-family: monospace; }
    h4 { font-size: 11px; text-transform: uppercase; color: #334155; margin: 14px 0 6px; letter-spacing: 0.4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th { background: #1e3a8a; color: #ffffff; text-align: left; padding: 7px 8px; font-size: 9.5px; text-transform: uppercase; }
    td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; font-size: 10.5px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .right { text-align: right; }
    .badge { padding: 2px 6px; border-radius: 999px; font-size: 9px; font-weight: 700; display: inline-block; }
    .badge.ok { background: #dcfce7; color: #166534; }
    .badge.warn { background: #fef3c7; color: #92400e; }
    .badge.muted { background: #e2e8f0; color: #334155; }
    .footer { margin-top: 16px; padding-top: 8px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 9.5px; color: #64748b; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <div class="logo">
        ${settings.logoUrl
          ? `<img src="${settings.logoUrl}" alt="Logo" style="width:42px;height:42px;object-fit:cover;border-radius:10px;" />`
          : `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/>
          <path d="m3.3 7 8.7 5 8.7-5"/>
          <path d="M12 22V12"/>
        </svg>`}
      </div>
      <div>
        <p class="company">${companyName}</p>
        <p class="sub">${brandName} • Facility Code: <strong>${facilityCode}</strong></p>
      </div>
    </div>
    <div class="meta">
      <div><strong>Generated:</strong> ${escapeHtml(generatedAt)}</div>
      <div><strong>Prepared By:</strong> ${operatorName}</div>
      <div><strong>Records:</strong> ${rows.length}</div>
    </div>
  </div>

  <div class="title-bar">${reportHeading}</div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Expected Live Tags</div><div class="kpi-val">${totalExpected}</div></div>
    <div class="kpi"><div class="kpi-label">Observed by Readers</div><div class="kpi-val">${observedCount}</div></div>
    <div class="kpi"><div class="kpi-label">In-Place / Misplaced</div><div class="kpi-val">${inPlaceCount} / ${misplacedCount}</div></div>
    <div class="kpi"><div class="kpi-label">Reconciliation Accuracy</div><div class="kpi-val">${reconciliationRate}%</div></div>
  </div>

  ${
    shelfStats.length > 0
      ? `<h4>Per-Shelf Distribution</h4>
         <table>
           <thead><tr><th>Shelf Code</th><th>Expected Tags</th><th>Observed Tags</th><th>In-Place</th></tr></thead>
           <tbody>${shelfSummaryHtml}</tbody>
         </table>`
      : ''
  }

  <h4>Detailed Tag &amp; Shelf Ledger</h4>
  <table>
    <thead>
      <tr>
        ${tableHeadersHtml}
      </tr>
    </thead>
    <tbody>${tableRowsHtml}</tbody>
  </table>

  <div class="footer">
    <span>${companyName} (${facilityCode}) — Confidential Operations Report</span>
    <span>Live UHF RFID &amp; WMS Reconciliation System</span>
  </div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

      const win = window.open('', '_blank', 'width=1100,height=800');
      if (win) {
        win.document.open();
        win.document.write(html);
        win.document.close();
      }
    } catch (err) {
      console.error('PDF export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 text-xs text-slate-800">
      
      {/* Top Banner */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Layers className="w-5 h-5 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900">Inventory Reconciliation Ledger</h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
              Autonomous Discrepancy Reconciliation
            </span>
          </div>
          <p className="text-slate-500 text-[11px] mt-1">
            Historical audit trail of WMS expected states versus physical UHF RFID telemetry observations and ground-truth resolutions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={exportDataset}
            onChange={(e) => setExportDataset(e.target.value as 'reconciliation' | 'exceptions')}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="reconciliation">Inventory Reconciliation</option>
            <option value="exceptions">Discrepancies / Exceptions</option>
          </select>

          <button
            onClick={handleExportPDF}
            disabled={exporting}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
            title="Export Branded PDF with Company Name & Logo"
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
            onClick={onRefresh}
            className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-xl transition cursor-pointer"
            title="Refresh"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Customize Report Controls (7-Day Real-Time History + Filters + Columns) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center space-x-1.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider mr-1">
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
              <span>Customize Data</span>
            </span>

            <div className="flex items-center bg-slate-100 p-1 rounded-xl gap-1">
              <button
                onClick={() => onChangeFilterParams({ ...filterParams, mode: 'live', startDate: '', endDate: '' })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  filterParams.mode === 'live' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Live State
              </button>
              <button
                onClick={() => onChangeFilterParams({ ...filterParams, mode: 'history', days: 1, startDate: '', endDate: '' })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  filterParams.mode === 'history' && filterParams.days === 1 && !filterParams.startDate
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Last 24h
              </button>
              <button
                onClick={() => onChangeFilterParams({ ...filterParams, mode: 'history', days: 7, startDate: '', endDate: '' })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  filterParams.mode === 'history' && filterParams.days === 7 && !filterParams.startDate
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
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
                className="bg-transparent text-[11px] text-slate-700 focus:outline-none"
                title="Start Date (within 7-day store)"
              />
              <span className="text-slate-400">→</span>
              <input
                type="date"
                value={filterParams.endDate}
                onChange={(e) => onChangeFilterParams({ ...filterParams, mode: 'history', endDate: e.target.value })}
                className="bg-transparent text-[11px] text-slate-700 focus:outline-none"
                title="End Date"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterParams.shelf}
              onChange={(e) => onChangeFilterParams({ ...filterParams, shelf: e.target.value })}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Shelves</option>
              {shelfCodes.map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>

            <select
              value={filterParams.status}
              onChange={(e) => onChangeFilterParams({ ...filterParams, status: e.target.value })}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="IN_PLACE">IN_PLACE</option>
              <option value="MISPLACED">MISPLACED</option>
              <option value="LIKELY_MISSING">LIKELY_MISSING</option>
              <option value="POSSIBLE_UNREAD">POSSIBLE_UNREAD</option>
              <option value="AMBIGUOUS">AMBIGUOUS</option>
            </select>

            <button
              onClick={() => setShowColumnPicker((v) => !v)}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                showColumnPicker
                  ? 'bg-blue-50 border-blue-300 text-blue-700'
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
            <span className="text-[11px] text-slate-500 font-medium mr-1">Include in table &amp; exports:</span>
            {REPORT_COLUMNS.map((col) => {
              const checked = selectedColumns.includes(col.key);
              return (
                <label
                  key={col.key}
                  className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition ${
                    checked
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleColumn(col.key)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-0"
                  />
                  <span>{col.label}</span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* KPI Stats Row (Live DB Metrics) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
          <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">Expected Live Tags</span>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1">{totalExpected}</div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Tracked live EPCs in database</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
          <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">Observed by Readers</span>
          <div className="text-2xl font-bold font-mono text-blue-600 mt-1">{observedCount}</div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">
            {inPlaceCount} in-place • {misplacedCount} misplaced
          </span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
          <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">In-Place Accuracy</span>
          <div className="text-2xl font-bold font-mono text-emerald-600 mt-1">{reconciliationRate}%</div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">
            {accuracyStats?.confidence_interval_95
              ? `Wilson 95% CI: [${accuracyStats.confidence_interval_95.lower}, ${accuracyStats.confidence_interval_95.upper}]`
              : 'Live shelf reconciliation rate'}
          </span>
        </div>
      </div>

      {/* Live Per-Shelf Expected vs Observed Breakdown */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="font-bold text-slate-900 text-sm">Live Per-Shelf Distribution (Expected vs Observed)</h4>
            <p className="text-[11px] text-slate-400">Computed directly from live inventory &amp; gateway observations</p>
          </div>
          <div className="flex items-center space-x-4 text-[11px] font-mono">
            <div className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
              <span>Expected</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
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
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="font-bold text-slate-800">{s.code}</span>
                  <span className="text-slate-500">
                    Expected: <strong>{s.expected}</strong> • Observed: <strong className="text-blue-600">{s.observed}</strong> • In-Place: <strong className="text-emerald-600">{s.inPlace}</strong>
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-400 rounded-full transition-all"
                      style={{ width: `${(s.expected / maxShelfCount) * 100}%` }}
                    />
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all"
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
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
            <input
              type="text"
              placeholder="Search by EPC, SKU or product..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200/90 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500 font-mono">{filteredRows.length} items logged</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                {activeColumnDefs.map((col) => (
                  <th key={col.key} className={`py-3 px-4${col.key === 'confidence' ? ' text-right' : ''}`}>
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
                      if (col.key === 'confidence') return <td key={col.key} className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">{Math.round((row.confidence || 0.95) * 100)}%</td>;
                      if (col.key === 'source_action') return <td key={col.key} className="py-2.5 px-4 font-mono text-[11px] text-slate-500">{row.source_action || 'LIVE'}</td>;
                      if (col.key === 'last_reconciled') return <td key={col.key} className="py-2.5 px-4 font-mono text-[11px] text-slate-500">{row.last_reconciled ? new Date(row.last_reconciled).toLocaleString() : '—'}</td>;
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
