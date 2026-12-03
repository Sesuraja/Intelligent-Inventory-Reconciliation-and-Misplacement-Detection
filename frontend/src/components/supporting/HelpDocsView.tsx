import React from 'react';
import {
  BookOpen,
  FileCode,
  Radio,
  ExternalLink,
  ShieldCheck,
  Terminal,
  Boxes,
  AlertTriangle,
  FileSpreadsheet,
  CheckCircle2,
  LayoutDashboard,
  History,
  Box,
  Users,
  Settings
} from 'lucide-react';

export const HelpDocsView: React.FC = () => {
  return (
    <div className="space-y-6 text-xs text-slate-800 pb-10">
      {/* Hero Header */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-bold text-slate-900">Operations Guide &amp; System Documentation</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  Production Reference
                </span>
              </div>
              <p className="text-slate-50 text-xs mt-0.5">
                <span className="text-slate-500">
                  Complete guide to live UHF RFID reconciliation, 3D warehouse monitoring, exception resolution, RBAC, and exports.
                </span>
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/wms-portal"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-semibold transition"
          >
            <Boxes className="w-3.5 h-3.5 text-blue-600" />
            <span>Open Basic WMS</span>
            <ExternalLink className="w-3 h-3 opacity-70" />
          </a>
          <a
            href="/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold shadow-xs transition"
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>OpenAPI Docs (/docs)</span>
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>
        </div>
      </div>

      {/* Standard Operating Workflow */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs space-y-4">
        <div>
          <h3 className="font-bold text-slate-900 text-sm">Standard Warehouse Operating Workflow</h3>
          <p className="text-slate-500 text-[11px] mt-0.5">
            End-to-end flow from live RFID gateway ingestion to WMS assignment, 3D monitoring, and audit exports
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-slate-50 border border-slate-200/90 p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold font-mono">1</span>
              <Radio className="w-4 h-4 text-blue-600" />
            </div>
            <strong className="text-slate-900 block text-xs">Configure Readers &amp; Antennas</strong>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Check gateway health under <strong>Inventory → Readers</strong> and map antenna ports to shelves under <strong>Inventory → Antennas</strong>.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/90 p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold font-mono">2</span>
              <Boxes className="w-4 h-4 text-indigo-600" />
            </div>
            <strong className="text-slate-900 block text-xs">Register Stock &amp; Assign EPCs</strong>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Manage shelves and cartons in <strong>/wms-portal</strong> or <strong>Inventory → EPC / Tags</strong> to bind live tags to expected shelves.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/90 p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-7 h-7 rounded-lg bg-amber-600 text-white flex items-center justify-center font-bold font-mono">3</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <strong className="text-slate-900 block text-xs">Monitor 3D Racks &amp; Exceptions</strong>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Inspect blinking boxes in <strong>Live Monitoring → 3D Warehouse</strong> and verify misplaced or missing stock in <strong>AI Exceptions</strong>.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/90 p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold font-mono">4</span>
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            </div>
            <strong className="text-slate-900 block text-xs">7-Day History &amp; Exports</strong>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Customize date ranges and columns in <strong>History</strong> or <strong>Reports</strong> and export to <strong>PDF, Excel, CSV, or JSON</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Platform Modules Reference */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs space-y-4">
        <h3 className="font-bold text-slate-900 text-sm">Application Modules Overview</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-[11px]">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="flex items-center space-x-2 font-bold text-slate-900">
              <LayoutDashboard className="w-4 h-4 text-blue-600" />
              <span>Dashboard</span>
            </div>
            <p className="text-slate-600">Real-time KPIs (Registered Tags, In-Place, Misplaced, Missing), shelf charts, and verification feed.</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="flex items-center space-x-2 font-bold text-slate-900">
              <Boxes className="w-4 h-4 text-purple-600" />
              <span>Inventory</span>
            </div>
            <p className="text-slate-600">Manage Products &amp; SKUs, EPC / Tag assignments, authorized movements, Readers, and Antenna ports.</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="flex items-center space-x-2 font-bold text-slate-900">
              <Box className="w-4 h-4 text-cyan-600" />
              <span>Live Monitoring</span>
            </div>
            <p className="text-slate-600">3D Warehouse Rack Twin with blinking tags, Raw Event Stream, and live Alerts &amp; Faults feed.</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="flex items-center space-x-2 font-bold text-slate-900">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>AI Exceptions</span>
            </div>
            <p className="text-slate-600">Discrepancies ledger, Verification &amp; Actions, and Session &amp; Ground Truth (handheld upload/paste/API).</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="flex items-center space-x-2 font-bold text-slate-900">
              <History className="w-4 h-4 text-indigo-600" />
              <span>History &amp; Reports</span>
            </div>
            <p className="text-slate-600">7-day stored reconciliation snapshots, movement/audit timelines, and customizable PDF/Excel/CSV/JSON exports.</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="flex items-center space-x-2 font-bold text-slate-900">
              <Users className="w-4 h-4 text-emerald-600" />
              <span>Users, RBAC &amp; Settings</span>
            </div>
            <p className="text-slate-600">Database-backed user accounts, role permissions matrix, gateway URLs, company name, and logo branding.</p>
          </div>
        </div>
      </div>

      {/* Troubleshooting & API Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center space-x-2 pb-2.5 border-b border-slate-100">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h4 className="font-bold text-slate-900 text-sm">Reconciliation Statuses</h4>
          </div>

          <div className="space-y-2.5 text-[11px]">
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div className="flex items-center space-x-1.5 font-bold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>IN_PLACE</span>
              </div>
              <p className="text-emerald-900/80 mt-0.5">
                Live antenna observation matches the expected WMS shelf assigned to that EPC.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
              <div className="flex items-center space-x-1.5 font-bold text-amber-800">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>MISPLACED</span>
              </div>
              <p className="text-amber-900/80 mt-0.5">
                Tag is actively read by an antenna mapped to a different shelf than its expected WMS shelf.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200">
              <div className="flex items-center space-x-1.5 font-bold text-rose-800">
                <Settings className="w-3.5 h-3.5" />
                <span>LIKELY_MISSING / POSSIBLE_UNREAD</span>
              </div>
              <p className="text-rose-900/80 mt-0.5">
                Tag has not been observed by any antenna within the active polling window. Verify physically or via handheld scan.
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center space-x-2 pb-2.5 border-b border-slate-100">
            <Terminal className="w-4 h-4 text-blue-600" />
            <h4 className="font-bold text-slate-900 text-sm">Core REST &amp; WebSocket Endpoints</h4>
          </div>
          <div className="space-y-2 font-mono text-[11px]">
            {[
              ['POST', '/api/v1/auth/login', 'Authenticate user & issue JWT'],
              ['GET', '/api/v1/inventory', 'Live inventory & reconciliation state'],
              ['GET', '/api/v1/readers', 'Readers & antenna port mappings'],
              ['GET', '/api/v1/alerts', 'Live hardware & discrepancy faults'],
              ['GET', '/api/v1/reports/history', 'Unified 7-day+ chronological history'],
              ['GET', '/api/v1/reports/export/reconciliation', 'Export JSON / CSV / XLSX'],
              ['WS', '/ws/live-rfid', 'Real-time EPC telemetry stream'],
            ].map(([method, path, desc]) => (
              <div key={path} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/70 gap-2">
                <div className="flex items-center space-x-2 min-w-0">
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                    method === 'POST' ? 'bg-blue-100 text-blue-800' : method === 'WS' ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {method}
                  </span>
                  <span className="text-slate-900 font-semibold truncate">{path}</span>
                </div>
                <span className="text-slate-500 font-sans text-[10px] shrink-0">{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
