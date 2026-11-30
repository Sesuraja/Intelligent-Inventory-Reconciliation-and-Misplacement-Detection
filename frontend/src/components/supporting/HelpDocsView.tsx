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
  ArrowRight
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
              <p className="text-slate-500 text-xs mt-0.5">
                Step-by-step warehouse workflows, live UHF RFID gateway integration, exception resolution, and API reference.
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
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Standard Warehouse Operating Workflow</h3>
            <p className="text-slate-500 text-[11px] mt-0.5">
              End-to-end flow from live RFID tag ingestion to WMS carton/shelf assignment and audit reporting
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="bg-slate-50 border border-slate-200/90 p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold font-mono">1</span>
              <Radio className="w-4 h-4 text-blue-600" />
            </div>
            <strong className="text-slate-900 block text-xs">Live Tag Ingestion</strong>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Aperture UHF Fixed Gateway streams live Gen2 EPC tag reads and RSSI telemetry per antenna port into the backend.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/90 p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold font-mono">2</span>
              <Boxes className="w-4 h-4 text-indigo-600" />
            </div>
            <strong className="text-slate-900 block text-xs">Assign in Basic WMS</strong>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Create shelves and cartons in <strong>/wms-portal</strong>, then assign live EPC tags to their expected shelf and Box ID.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/90 p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-7 h-7 rounded-lg bg-amber-600 text-white flex items-center justify-center font-bold font-mono">3</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <strong className="text-slate-900 block text-xs">Detect &amp; Resolve</strong>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              If a tag is read on a different shelf than expected, <strong>AI Exceptions</strong> flags it as <code className="font-mono bg-amber-100 px-1 rounded">MISPLACED</code> for verification.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200/90 p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold font-mono">4</span>
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            </div>
            <strong className="text-slate-900 block text-xs">Audit &amp; Export</strong>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Export branded <strong>PDF</strong>, <strong>Excel (.xlsx)</strong>, or <strong>CSV</strong> reconciliation reports directly from the Reports tab.
            </p>
          </div>
        </div>
      </div>

      {/* Troubleshooting & API Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Status & Troubleshooting Guide */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3.5">
          <div className="flex items-center space-x-2 pb-2.5 border-b border-slate-100">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h4 className="font-bold text-slate-900 text-sm">Reconciliation Statuses &amp; Troubleshooting</h4>
          </div>

          <div className="space-y-2.5 text-[11px]">
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div className="flex items-center space-x-1.5 font-bold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>IN_PLACE</span>
              </div>
              <p className="text-emerald-900/80 mt-0.5">
                Live antenna observation matches the expected WMS shelf assigned in Basic WMS.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
              <div className="flex items-center space-x-1.5 font-bold text-amber-800">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>MISPLACED</span>
              </div>
              <p className="text-amber-900/80 mt-0.5">
                Tag is physically detected on a different shelf than its expected WMS shelf. Relocate the carton or update WMS location under <strong>Verification &amp; Actions</strong>.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200">
              <div className="flex items-center space-x-1.5 font-bold text-rose-800">
                <ArrowRight className="w-3.5 h-3.5" />
                <span>LIKELY_MISSING / POSSIBLE_UNREAD</span>
              </div>
              <p className="text-rose-900/80 mt-0.5">
                Zero recent RF reads on expected antennas. Check tag orientation, metal/liquid RF shadowing, or verify physically with a handheld scan.
              </p>
            </div>
          </div>
        </div>

        {/* API & WebSocket Reference */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3.5">
          <div className="flex items-center space-x-2 pb-2.5 border-b border-slate-100">
            <Terminal className="w-4 h-4 text-indigo-600" />
            <h4 className="font-bold text-slate-900 text-sm">Core API &amp; Realtime Endpoints</h4>
          </div>

          <div className="space-y-2 font-mono text-[11px]">
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
              <span className="text-blue-600 font-bold">GET</span> <span className="text-slate-900 font-semibold">/api/v1/inventory</span>
              <p className="text-[10px] text-slate-500 font-sans mt-0.5">Live inventory state with expected vs observed shelves and statuses</p>
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
              <span className="text-indigo-600 font-bold">POST</span> <span className="text-slate-900 font-semibold">/api/v1/inventory/assign-tag</span>
              <p className="text-[10px] text-slate-500 font-sans mt-0.5">Assign a live EPC tag to a carton/product, Box ID, and expected shelf</p>
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
              <span className="text-emerald-600 font-bold">WS</span> <span className="text-slate-900 font-semibold">/ws/rfid-events</span>
              <p className="text-[10px] text-slate-500 font-sans mt-0.5">Real-time WebSocket stream of Gen2 EPC reader observations</p>
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
              <span className="text-purple-600 font-bold">GET</span> <span className="text-slate-900 font-semibold">/api/v1/reports/export/reconciliation?format=xlsx|csv</span>
              <p className="text-[10px] text-slate-500 font-sans mt-0.5">Download live Excel (.xlsx) or CSV reconciliation audit reports</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
