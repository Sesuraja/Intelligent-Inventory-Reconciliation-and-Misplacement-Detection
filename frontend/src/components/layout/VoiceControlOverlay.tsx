import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Mic, MicOff, VolumeX, ScanSearch, X, Loader2 } from 'lucide-react';
import { NavigationTab, SubPageId } from '../../types';
import { api } from '../../services/api';
import { useAppSettings } from '../../context/SettingsContext';
import { escapeHtml, openPrintPdfWindow, sanitizeCsvCell } from '../../utils/exportUtils';
import {
  createSpeechRecognition,
  isCheckEverythingCommand,
  isSpeechRecognitionSupported,
  isStatusCountQuery,
  parseVoiceExportCommand,
  parseVoiceNavigationCommand,
  speakText,
  stopSpeaking,
} from '../../utils/voiceAssistant';

interface VoiceControlOverlayProps {
  isActive: boolean;
  onClose: () => void;
  onNavigate: (tab: NavigationTab, subPage?: SubPageId) => void;
}

const TOUR_PAGES: { tab: NavigationTab; subPage?: SubPageId; label: string }[] = [
  { tab: 'dashboard', subPage: 'dashboard-home', label: 'Dashboard' },
  { tab: 'inventory', subPage: 'inventory-products', label: 'Inventory' },
  { tab: 'monitoring', subPage: 'monitoring-3d', label: 'Live Monitoring' },
  { tab: 'exceptions', subPage: 'exceptions-discrepancies', label: 'AI Exceptions' },
  { tab: 'history', label: 'History' },
  { tab: 'reports', subPage: 'reports-reconciliation', label: 'Reports' },
];

export const VoiceControlOverlay: React.FC<VoiceControlOverlayProps> = ({
  isActive,
  onClose,
  onNavigate,
}) => {
  const { settings } = useAppSettings();
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [statusText, setStatusText] = useState(
    'Voice Control ready. Say a page name, "Check everything", "Export PDF", or ask any problem.'
  );
  const recRef = useRef<any>(null);
  const activeRef = useRef(isActive);
  activeRef.current = isActive;

  const answerSpecificQuery = useCallback(async (question: string) => {
    setProcessing(true);
    setStatusText(`Checking live data for: "${question}"...`);
    try {
      const summary = await api.getDashboardSummary();
      const k = summary?.kpis;
      if (!k) {
        const msg = 'Could not load live warehouse data.';
        setStatusText(msg);
        speakText(msg, { interrupt: true });
        return;
      }

      const q = question.toLowerCase();
      let answer = '';

      if (q.includes('misplaced')) {
        const items = await api.getInventory('MISPLACED').catch(() => []);
        const list = Array.isArray(items) ? items : [];
        if (k.misplaced === 0) {
          answer = 'There are 0 misplaced items right now.';
        } else {
          const sample = list
            .slice(0, 3)
            .map((it: any) => `${it.epc} (expected ${it.expected_shelf_code}, observed ${it.observed_shelf_code || 'unknown'})`)
            .join('; ');
          answer = `There ${k.misplaced === 1 ? 'is' : 'are'} ${k.misplaced} misplaced ${k.misplaced === 1 ? 'item' : 'items'}${sample ? `: ${sample}` : '.'}`;
        }
      } else if (q.includes('missing')) {
        answer = `There ${k.likely_missing === 1 ? 'is' : 'are'} ${k.likely_missing} likely missing ${k.likely_missing === 1 ? 'item' : 'items'}.`;
      } else if (q.includes('unread')) {
        answer = `There ${k.possible_unread === 1 ? 'is' : 'are'} ${k.possible_unread} possible unread ${k.possible_unread === 1 ? 'item' : 'items'}.`;
      } else if (q.includes('ambiguous')) {
        answer = `There ${k.ambiguous === 1 ? 'is' : 'are'} ${k.ambiguous} ambiguous ${k.ambiguous === 1 ? 'item' : 'items'}.`;
      } else if (q.includes('tag') || q.includes('epc')) {
        answer = `There are ${k.total_tags} registered RFID tags, with ${k.correctly_located} correctly located.`;
      } else if (q.includes('product') || q.includes('sku')) {
        answer = `There are ${k.total_products} registered products in the catalog.`;
      } else if (q.includes('reader') || q.includes('antenna')) {
        answer = `${k.readers_online} of ${k.readers_total} RFID readers are online, with ${k.active_antennas} active antennas.`;
      } else if (q.includes('accuracy')) {
        answer = `Current inventory accuracy is ${Number(k.accuracy_percentage || 0).toFixed(1)} percent.`;
      } else if (q.includes('located') || q.includes('in place')) {
        answer = `${k.correctly_located} items are correctly located out of ${k.total_tags} registered tags.`;
      } else {
        answer =
          `You have ${k.total_products} products, ${k.total_tags} registered tags, ${k.misplaced} misplaced, ` +
          `${k.likely_missing} missing, and ${Number(k.accuracy_percentage || 0).toFixed(1)} percent accuracy.`;
      }

      setStatusText(answer);
      speakText(answer, { interrupt: true });
    } catch {
      const msg = 'Unable to retrieve live warehouse data right now.';
      setStatusText(msg);
      speakText(msg, { interrupt: true });
    } finally {
      setProcessing(false);
    }
  }, []);

  const speakFullKpis = useCallback(async (tourPages: boolean) => {
    setProcessing(true);
    setStatusText(tourPages ? 'Checking all pages & live warehouse counts...' : 'Checking live warehouse counts...');
    if (tourPages) {
      speakText('Starting full warehouse check across all pages.', { interrupt: true });
    }

    try {
      const summaryPromise = api.getDashboardSummary();
      if (tourPages) {
        for (const step of TOUR_PAGES) {
          if (!activeRef.current) break;
          setStatusText(`Checking ${step.label}...`);
          onNavigate(step.tab, step.subPage);
          await new Promise((r) => setTimeout(r, 700));
        }
      }

      const summary = await summaryPromise;
      const k = summary?.kpis;
      if (!k) {
        const msg = 'Could not load live warehouse KPIs.';
        setStatusText(msg);
        speakText(msg, { interrupt: true });
        return;
      }

      const spokenReport =
        `Warehouse status report: You have ${k.total_products} registered products and ${k.total_tags} registered RFID tags. ` +
        `${k.correctly_located} items are correctly located, ${k.misplaced} items are misplaced, ` +
        `${k.likely_missing} are likely missing, ${k.possible_unread} are unread, and ${k.ambiguous} are ambiguous. ` +
        `Inventory accuracy is ${Number(k.accuracy_percentage || 0).toFixed(1)} percent. ` +
        `${k.readers_online} of ${k.readers_total} RFID readers are online with ${k.active_antennas} active antennas.`;

      setStatusText(spokenReport);
      speakText(spokenReport, { interrupt: true });
    } catch {
      const msg = 'Unable to retrieve live warehouse counts right now.';
      setStatusText(msg);
      speakText(msg, { interrupt: true });
    } finally {
      setProcessing(false);
    }
  }, [onNavigate]);

  const handleVoiceExport = useCallback(
    async (format: 'pdf' | 'excel' | 'view') => {
      setProcessing(true);
      onNavigate('reports', format === 'view' ? 'reports-reconciliation' : 'reports-exports');

      if (format === 'view') {
        const msg = 'Opened Reports page. Say "Export PDF" or "Export Excel" to download.';
        setStatusText(msg);
        speakText(msg, { interrupt: true });
        setProcessing(false);
        return;
      }

      try {
        setStatusText(`Generating ${format.toUpperCase()} warehouse report...`);
        const [summary, items] = await Promise.all([api.getDashboardSummary(), api.getInventory()]);
        const k = summary?.kpis;
        const rows = Array.isArray(items) ? items : [];

        if (format === 'excel') {
          const headers = ['EPC', 'SKU', 'Product Name', 'Category', 'Expected Shelf', 'Observed Shelf', 'Status', 'Confidence'];
          const csvLines = [
            headers.map(sanitizeCsvCell).join(','),
            ...rows.map((it: any) =>
              [
                it.epc,
                it.product_sku,
                it.product_name,
                it.category,
                it.expected_shelf_code,
                it.observed_shelf_code || 'N/A',
                it.status,
                it.confidence,
              ]
                .map(sanitizeCsvCell)
                .join(',')
            ),
          ];
          const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `warehouse_report_${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(url);

          const msg = `Exported Excel CSV report with ${rows.length} inventory records.`;
          setStatusText(msg);
          speakText(msg, { interrupt: true });
        } else {
          const tableRows = rows
            .slice(0, 100)
            .map(
              (it: any) =>
                `<tr><td>${escapeHtml(it.epc)}</td><td>${escapeHtml(it.product_sku)}</td><td>${escapeHtml(
                  it.product_name
                )}</td><td>${escapeHtml(it.expected_shelf_code)}</td><td>${escapeHtml(
                  it.observed_shelf_code || 'N/A'
                )}</td><td>${escapeHtml(it.status)}</td></tr>`
            )
            .join('');

          openPrintPdfWindow({
            docTitle: 'Warehouse Inventory Report',
            companyName: settings.companyName || 'Warehouse Operations',
            brandName: settings.brandName || 'Inventory AIoT',
            facilityCode: settings.facilityCode || 'FAC-01',
            logoUrl: settings.logoUrl,
            themeColor: settings.themeColor,
            fontFamily: settings.fontFamily,
            heading: 'Warehouse Inventory & Reconciliation Report',
            metaLines: [
              `<strong>Generated:</strong> ${new Date().toLocaleString()}`,
              `<strong>Total Tags:</strong> ${k?.total_tags ?? rows.length} · <strong>Misplaced:</strong> ${k?.misplaced ?? 0}`,
            ],
            bodyHtml: `
              <div class="kpis">
                <div class="kpi"><div class="kpi-label">Registered Tags</div><div class="kpi-val">${k?.total_tags ?? rows.length}</div></div>
                <div class="kpi"><div class="kpi-label">Correctly Located</div><div class="kpi-val">${k?.correctly_located ?? 0}</div></div>
                <div class="kpi"><div class="kpi-label">Misplaced</div><div class="kpi-val">${k?.misplaced ?? 0}</div></div>
                <div class="kpi"><div class="kpi-label">Accuracy</div><div class="kpi-val">${Number(k?.accuracy_percentage ?? 0).toFixed(1)}%</div></div>
              </div>
              <h4>Inventory Records (Showing up to 100)</h4>
              <table style="width:100%;border-collapse:collapse;">
                <thead><tr><th align="left">EPC</th><th align="left">SKU</th><th align="left">Product</th><th align="left">Expected</th><th align="left">Observed</th><th align="left">Status</th></tr></thead>
                <tbody>${tableRows}</tbody>
              </table>`,
          });

          const msg = `Prepared PDF report with ${rows.length} inventory records.`;
          setStatusText(msg);
          speakText(msg, { interrupt: true });
        }
      } catch {
        const msg = `Failed to export ${format.toUpperCase()} report.`;
        setStatusText(msg);
        speakText(msg, { interrupt: true });
      } finally {
        setProcessing(false);
      }
    },
    [onNavigate, settings]
  );

  const forwardToAIAssistantPage = useCallback(
    (prompt: string) => {
      setStatusText(`Opening AI Assistant & asking: "${prompt}"`);
      try {
        sessionStorage.setItem(
          'pending_voice_assistant_prompt',
          JSON.stringify({ prompt, speak: true, ts: Date.now() })
        );
      } catch {}
      onNavigate('assistant');
      window.dispatchEvent(
        new CustomEvent('app:voice-assistant-prompt', {
          detail: { prompt, speak: true },
        })
      );
    },
    [onNavigate]
  );

  const handleVoiceQuery = useCallback(
    async (spoken: string) => {
      const clean = spoken.trim();
      if (!clean) return;
      setTranscript(clean);

      if (isCheckEverythingCommand(clean)) {
        await speakFullKpis(true);
        return;
      }

      const exp = parseVoiceExportCommand(clean);
      if (exp) {
        await handleVoiceExport(exp.format);
        return;
      }

      if (isStatusCountQuery(clean)) {
        await answerSpecificQuery(clean);
        return;
      }

      const nav = parseVoiceNavigationCommand(clean);
      if (nav) {
        onNavigate(nav.tab, nav.subPage);
        const msg = `Opening ${nav.label}.`;
        setStatusText(msg);
        speakText(msg, { interrupt: true });
        return;
      }

      // Any problem / why / how-to-solve question -> go to AI Assistant page, auto-type, get answer & speak out
      forwardToAIAssistantPage(clean);
    },
    [answerSpecificQuery, forwardToAIAssistantPage, handleVoiceExport, onNavigate, speakFullKpis]
  );

  const startListening = useCallback(() => {
    if (!isSpeechRecognitionSupported()) {
      setStatusText('Voice recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    try {
      recRef.current?.stop();
    } catch {}

    const rec = createSpeechRecognition({ continuous: true, interimResults: true });
    if (!rec) return;
    recRef.current = rec;

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (event: any) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) finalChunk += res[0].transcript;
        else interim += res[0].transcript;
      }
      if (interim) setTranscript(interim);
      if (finalChunk.trim()) {
        handleVoiceQuery(finalChunk);
      }
    };

    try {
      rec.start();
    } catch {}
  }, [handleVoiceQuery]);

  const stopListening = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {}
    setListening(false);
  }, []);

  useEffect(() => {
    if (isActive) {
      startListening();
    } else {
      stopListening();
      stopSpeaking();
    }
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [isActive, startListening, stopListening]);

  if (!isActive) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[94vw] max-w-2xl bg-[#0f294a] text-white rounded-2xl shadow-2xl border border-blue-400/30 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={listening ? stopListening : startListening}
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition ${
              listening ? 'bg-rose-500 animate-pulse text-white' : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
            title={listening ? 'Pause microphone' : 'Start listening'}
          >
            {listening ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-wide uppercase text-blue-200">
                Voice Control {listening ? '• Listening' : '• Paused'}
              </span>
              {processing && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-200" />}
            </div>
            <p className="text-xs text-white/90 truncate">
              {transcript ? `"${transcript}" — ` : ''}
              {statusText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => speakFullKpis(true)}
            disabled={processing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold cursor-pointer"
            title="Tour all pages and read live warehouse counts"
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Check Everything</span>
          </button>
          <button
            type="button"
            onClick={() => stopSpeaking()}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            title="Stop speaking"
          >
            <VolumeX className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/80 text-white cursor-pointer"
            title="Close Voice Control"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
