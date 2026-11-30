import React, { useState } from 'react';
import { X, Upload, Smartphone, CheckCircle2, Globe } from 'lucide-react';
import { invalidateApiCache } from '../../services/api';

interface HandheldBatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

function normalizePayloadToCsv(rawText: string, fallbackShelf: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return '';

  // Support JSON array or { data: { data: [...] } } / { items: [...] }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const list: any[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.data?.data)
      ? parsed.data.data
      : Array.isArray(parsed?.data)
      ? parsed.data
      : Array.isArray(parsed?.items)
      ? parsed.items
      : [];

    if (list.length === 0) {
      throw new Error('No scan records found in JSON payload.');
    }

    const lines = ['epc,shelf_code,rssi_dbm,barcode'];
    for (const row of list) {
      const epc = String(row.epc || row.EPC || '').trim();
      if (!epc) continue;
      const shelf = String(
        row.shelf_code || row.shelf || row.location || (row.ant ? `SHELF_${row.ant === 1 ? 'A' : 'B'}` : fallbackShelf || 'SHELF_A')
      ).trim();
      const rssi = row.rssi_dbm ?? row.rssi ?? -55;
      const barcode = String(row.barcode || row.customcode || '').trim();
      lines.push(`${epc},${shelf},${rssi},${barcode}`);
    }
    return lines.join('\n');
  }

  return trimmed;
}

export const HandheldBatchModal: React.FC<HandheldBatchModalProps> = ({
  isOpen,
  onClose,
  onSuccess
}) => {
  const [inputMode, setInputMode] = useState<'paste' | 'api'>('paste');
  const [deviceCode, setDeviceCode] = useState('');
  const [operatorName, setOperatorName] = useState('');
  const [defaultShelf, setDefaultShelf] = useState('SHELF_A');
  const [rawContent, setRawContent] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setRawContent((event.target?.result as string) || '');
      };
      reader.readAsText(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);
    setErrorMsg(null);

    try {
      let sourceText = rawContent;

      if (inputMode === 'api') {
        const target = apiUrl.trim();
        if (!target) {
          throw new Error('Please enter a Handheld Scanner API URL.');
        }
        const apiRes = await fetch(target);
        if (!apiRes.ok) {
          throw new Error(`Handheld API returned HTTP ${apiRes.status}`);
        }
        sourceText = await apiRes.text();
      }

      const csvPayload = normalizePayloadToCsv(sourceText, defaultShelf);
      if (!csvPayload) {
        throw new Error('Please upload, paste, or fetch handheld scan data.');
      }

      const blob = new Blob([csvPayload], { type: 'text/csv' });
      const formData = new FormData();
      formData.append('file', blob, 'handheld_scans.csv');

      const baseUrl = localStorage.getItem('app_api_host')
        ? localStorage.getItem('app_api_host')!.replace(/\/+$/, '') + '/api/v1'
        : '/api/v1';

      const res = await fetch(`${baseUrl}/handheld/sync`, {
        method: 'POST',
        body: formData
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || 'Batch import failed');
      }

      const data = await res.json();
      invalidateApiCache();
      setStatusMessage(
        `Imported ${data.total_scans_imported} scans across ${data.unique_epcs} tags — WMS & Inventory synced.`
      );
      setTimeout(() => {
        setRawContent('');
        setStatusMessage(null);
        onSuccess();
        onClose();
      }, 1000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Import failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4 text-xs text-slate-800">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center space-x-2">
            <Smartphone className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Import Handheld Scanner Data</h2>
              <p className="text-[11px] text-slate-500">Upload CSV/JSON, paste scan data, or fetch from a handheld API URL</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-[11px]">
            {errorMsg}
          </div>
        )}

        {statusMessage && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center space-x-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setInputMode('paste')}
            className={`py-1.5 rounded-lg font-semibold transition cursor-pointer ${
              inputMode === 'paste' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Upload / Paste CSV or JSON
          </button>
          <button
            type="button"
            onClick={() => setInputMode('api')}
            className={`py-1.5 rounded-lg font-semibold transition cursor-pointer ${
              inputMode === 'api' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Handheld API URL
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="font-semibold block mb-1">Device ID</label>
              <input
                type="text"
                placeholder="e.g. HH-01"
                value={deviceCode}
                onChange={(e) => setDeviceCode(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Operator</label>
              <input
                type="text"
                placeholder="Operator name"
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Default Shelf</label>
              <input
                type="text"
                placeholder="SHELF_A"
                value={defaultShelf}
                onChange={(e) => setDefaultShelf(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 font-mono"
              />
            </div>
          </div>

          {inputMode === 'paste' ? (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold">Scan Data (CSV or JSON):</label>
                <label className="text-[11px] text-blue-600 hover:text-blue-800 cursor-pointer font-semibold flex items-center space-x-1">
                  <Upload className="w-3 h-3" />
                  <span>Upload CSV / JSON File</span>
                  <input type="file" accept=".csv,.json,.txt" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
              <textarea
                rows={6}
                placeholder={'epc,shelf_code,rssi_dbm,barcode\nE28011606000020788842D21,SHELF_B,-48.2,QR-SHELF-B\n\nOr JSON:\n[{"epc": "E28011606000020788842D21", "shelf_code": "SHELF_B", "rssi_dbm": -48.2}]'}
                value={rawContent}
                onChange={(e) => setRawContent(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-mono text-[11px] text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
              />
              <p className="text-[10px] text-slate-500 mt-1 font-mono">
                Columns: <span className="font-bold text-slate-700">epc, shelf_code, rssi_dbm, barcode</span> · Ex: <span className="text-slate-600">E28011606000020788842D21,SHELF_B,-48.2,QR-B</span>
              </p>
            </div>
          ) : (
            <div>
              <label className="font-semibold block mb-1">Handheld Scanner API Endpoint URL *</label>
              <div className="flex items-center space-x-2">
                <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="url"
                  placeholder="https://scanner-host/api/scans/latest"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                  required
                />
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Supports JSON arrays, gateway payloads, or CSV responses from your handheld reader API.
              </p>
            </div>
          )}

          <div className="pt-2 flex justify-end space-x-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold transition flex items-center space-x-1.5 shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>{submitting ? 'Importing...' : inputMode === 'api' ? 'Fetch & Import' : 'Import Scan Data'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
