import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Mic, MicOff, VolumeX, ScanSearch, X, Loader2 } from 'lucide-react';
import { NavigationTab, SubPageId } from '../../types';
import { api } from '../../services/api';
import { useAppSettings } from '../../context/SettingsContext';
import { escapeHtml, openPrintPdfWindow, sanitizeCsvCell } from '../../utils/exportUtils';
import {
  createSpeechRecognition,
  extractVoiceAssistantTypePrompt,
  isCheckEverythingCommand,
  isProblemOrSolutionQuery,
  isSpeechRecognitionSupported,
  isStatusCountQuery,
  parseVoiceExportCommand,
  parseVoiceNavigationCommand,
  parseVoiceScrollCommand,
  speakText,
  stopSpeaking,
} from '../../utils/voiceAssistant';

interface VoiceControlOverlayProps {
  isActive: boolean;
  currentTab?: NavigationTab;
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
  currentTab,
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
  const isSpeakingRef = useRef(false);
  const manualStopRef = useRef(false);
  const silenceTimerRef = useRef<number | null>(null);
  const accumulatedTranscriptRef = useRef<string>('');
  const activeRef = useRef(isActive);
  activeRef.current = isActive;

  const speakWithoutEcho = useCallback((text: string) => {
    isSpeakingRef.current = true;
    try {
      recRef.current?.abort();
    } catch {}
    speakText(text, {
      interrupt: true,
      onEnd: () => {
        window.setTimeout(() => {
          isSpeakingRef.current = false;
          if (activeRef.current && !manualStopRef.current) {
            startListeningRef.current();
          }
        }, 350);
      },
    });
  }, []);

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
      const wantsDetails =
        q.includes('which') ||
        q.includes('what product') ||
        q.includes('what tag') ||
        q.includes('name') ||
        q.includes('list') ||
        q.includes('show me');
      let answer = '';

      if (q.includes('misplaced')) {
        if (!wantsDetails) {
          answer = `There ${k.misplaced === 1 ? 'is' : 'are'} ${k.misplaced} misplaced ${k.misplaced === 1 ? 'item' : 'items'}.`;
        } else {
          const items = await api.getInventory('MISPLACED').catch(() => []);
          const list = Array.isArray(items) ? items : [];
          if (list.length === 0) {
            answer = 'There are no misplaced items right now.';
          } else {
            const names = list
              .slice(0, 5)
              .map((it: any) => `${it.product_name || 'Product'} (tag ${it.epc}, observed on ${it.observed_shelf_code || 'unknown'})`)
              .join('; ');
            answer = `Misplaced items (${list.length}): ${names}.`;
          }
        }
      } else if (q.includes('missing')) {
        if (!wantsDetails) {
          answer = `There ${k.likely_missing === 1 ? 'is' : 'are'} ${k.likely_missing} missing ${k.likely_missing === 1 ? 'item' : 'items'}.`;
        } else {
          const items = await api.getInventory('LIKELY_MISSING').catch(() => []);
          const list = Array.isArray(items) ? items : [];
          if (list.length === 0) {
            answer = 'There are no missing items right now.';
          } else {
            const names = list
              .slice(0, 5)
              .map((it: any) => `${it.product_name || 'Product'} (tag ${it.epc}, expected ${it.expected_shelf_code})`)
              .join('; ');
            answer = `Missing items (${list.length}): ${names}.`;
          }
        }
      } else if (q.includes('unread')) {
        if (!wantsDetails) {
          answer = `There ${k.possible_unread === 1 ? 'is' : 'are'} ${k.possible_unread} unread ${k.possible_unread === 1 ? 'item' : 'items'}.`;
        } else {
          const items = await api.getInventory('POSSIBLE_UNREAD').catch(() => []);
          const list = Array.isArray(items) ? items : [];
          answer =
            list.length === 0
              ? 'There are no unread items right now.'
              : `Unread items (${list.length}): ${list.slice(0, 5).map((it: any) => `${it.product_name || 'Product'} (tag ${it.epc})`).join('; ')}.`;
        }
      } else if (q.includes('ambiguous')) {
        answer = `There ${k.ambiguous === 1 ? 'is' : 'are'} ${k.ambiguous} ambiguous ${k.ambiguous === 1 ? 'item' : 'items'}.`;
      } else if (q.includes('tag') || q.includes('epc')) {
        answer = `There are ${k.total_tags} registered RFID tags.`;
      } else if (q.includes('product') || q.includes('sku')) {
        answer = `There are ${k.total_products} registered products.`;
      } else if (q.includes('reader') || q.includes('antenna')) {
        answer = `${k.readers_online} of ${k.readers_total} RFID readers are online.`;
      } else if (q.includes('accuracy')) {
        answer = `Inventory accuracy is ${Number(k.accuracy_percentage || 0).toFixed(1)} percent.`;
      } else if (q.includes('located') || q.includes('in place')) {
        answer = `${k.correctly_located} items are correctly located.`;
      } else {
        answer =
          `You have ${k.total_products} products, ${k.total_tags} registered tags, ${k.misplaced} misplaced, ` +
          `${k.likely_missing} missing, and ${Number(k.accuracy_percentage || 0).toFixed(1)} percent accuracy.`;
      }

      setStatusText(answer);
      speakWithoutEcho(answer);
    } catch {
      const msg = 'Unable to retrieve live warehouse data right now.';
      setStatusText(msg);
      speakWithoutEcho(msg);
    } finally {
      setProcessing(false);
    }
  }, [speakWithoutEcho]);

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
    async (
      target: 'report' | 'history',
      format: 'pdf' | 'excel' | 'json' | 'view',
      hours: number | null,
      timeLabel: string
    ) => {
      setProcessing(true);
      if (target === 'history') {
        onNavigate('history');
      } else {
        onNavigate('reports', format === 'view' ? 'reports-reconciliation' : 'reports-exports');
      }

      if (format === 'view') {
        const msg = `Opened ${target === 'history' ? 'History' : 'Reports'} page. Say "Export PDF", "Export Excel", or "Export JSON" to download.`;
        setStatusText(msg);
        speakWithoutEcho(msg);
        setProcessing(false);
        return;
      }

      try {
        const now = new Date();
        const startIso = hours ? new Date(now.getTime() - hours * 3600 * 1000).toISOString() : undefined;
        const endIso = hours ? now.toISOString() : undefined;
        const daysParam = hours ? Math.max(1, Math.ceil(hours / 24)) : undefined;
        const dateTag = now.toISOString().slice(0, 10);

        setStatusText(`Preparing ${target} (${timeLabel}) as ${format.toUpperCase()}...`);

        if (target === 'history') {
          const histRes = await api.getUnifiedHistory({
            days: daysParam,
            start_date: startIso,
            end_date: endIso,
            limit: 500,
          });
          const rows: any[] = Array.isArray(histRes)
            ? histRes
            : histRes?.records || histRes?.events || histRes?.items || [];

          const histCols = [
            { key: 'timestamp', label: 'Timestamp' },
            { key: 'category', label: 'Category' },
            { key: 'epc', label: 'Tag EPC' },
            { key: 'box_id', label: 'Box ID' },
            { key: 'sku', label: 'SKU' },
            { key: 'product_name', label: 'Product / Entity' },
            { key: 'from_location', label: 'From / Expected' },
            { key: 'to_location', label: 'To / Observed' },
            { key: 'status_or_action', label: 'Status / Action' },
            { key: 'actor', label: 'Actor' },
            { key: 'details', label: 'Details' },
          ];

          if (format === 'json') {
            const blob = new Blob([JSON.stringify({ generated_at: now.toISOString(), range: timeLabel, records: rows }, null, 2)], {
              type: 'application/json',
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `warehouse_history_${dateTag}.json`;
            a.click();
            URL.revokeObjectURL(url);
          } else if (format === 'excel') {
            const csvLines = [
              histCols.map((c) => sanitizeCsvCell(c.label)).join(','),
              ...rows.map((r: any) =>
                histCols
                  .map((c) => {
                    const val = r[c.key];
                    if (c.key === 'details' && val && typeof val === 'object') return JSON.stringify(val);
                    return val ?? '';
                  })
                  .map(sanitizeCsvCell)
                  .join(',')
              ),
            ];
            const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `warehouse_history_${dateTag}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          } else {
            const headersHtml = histCols.map((c) => `<th align="left">${escapeHtml(c.label)}</th>`).join('');
            const tableRows = rows
              .map((r: any) => {
                const cells = histCols
                  .map((c) => {
                    const raw = r[c.key];
                    const formatted =
                      c.key === 'timestamp'
                        ? raw
                          ? new Date(raw).toLocaleString()
                          : '—'
                        : c.key === 'details' && raw && typeof raw === 'object'
                        ? JSON.stringify(raw)
                        : raw ?? '—';
                    return `<td>${escapeHtml(formatted)}</td>`;
                  })
                  .join('');
                return `<tr>${cells}</tr>`;
              })
              .join('');

            openPrintPdfWindow({
              docTitle: 'Warehouse History Report',
              companyName: settings.companyName || 'Warehouse Operations',
              brandName: settings.brandName || 'Inventory AIoT',
              facilityCode: settings.facilityCode || 'FAC-01',
              logoUrl: settings.logoUrl,
              themeColor: settings.themeColor,
              fontFamily: settings.fontFamily,
              heading: `Warehouse History (${timeLabel})`,
              metaLines: [`<strong>Generated:</strong> ${now.toLocaleString()}`, `<strong>Records:</strong> ${rows.length}`],
              bodyHtml: `<h4>History Records</h4><table style="width:100%;border-collapse:collapse;"><thead><tr>${headersHtml}</tr></thead><tbody>${tableRows}</tbody></table>`,
            });
          }

          const msg = `Downloaded ${timeLabel} history as ${format.toUpperCase()} (${rows.length} records).`;
          setStatusText(msg);
          speakWithoutEcho(msg);
          return;
        }

        // target === 'report'
        const [summary, items, recRes] = await Promise.all([
          api.getDashboardSummary(),
          api.getInventory(),
          api.getReconciliationReport({ days: daysParam, start_date: startIso, end_date: endIso }).catch(() => null),
        ]);
        const k = summary?.kpis;
        const rows = Array.isArray(recRes?.records)
          ? recRes.records
          : Array.isArray(recRes?.items)
          ? recRes.items
          : Array.isArray(items)
          ? items
          : [];

        const reportCols = [
          { key: 'epc', label: 'Tag EPC', get: (r: any) => r.epc || '' },
          { key: 'box_id', label: 'Box ID', get: (r: any) => r.box_id || '' },
          { key: 'sku', label: 'Master SKU', get: (r: any) => r.sku || r.product_sku || '' },
          { key: 'product_name', label: 'Product Name', get: (r: any) => r.product_name || '' },
          { key: 'expected_shelf', label: 'Expected Shelf', get: (r: any) => r.expected_shelf || r.expected_shelf_code || '' },
          { key: 'observed_shelf', label: 'Observed Shelf', get: (r: any) => r.observed_shelf || r.observed_shelf_code || 'N/A' },
          { key: 'status', label: 'Status', get: (r: any) => r.status || '' },
          { key: 'source_action', label: 'Source', get: (r: any) => r.source_action || 'LIVE' },
          { key: 'last_reconciled', label: 'Timestamp', get: (r: any) => r.last_reconciled || r.last_observed_at || '' },
        ];

        if (format === 'json') {
          const blob = new Blob([JSON.stringify({ generated_at: now.toISOString(), range: timeLabel, kpis: k, records: rows }, null, 2)], {
            type: 'application/json',
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `warehouse_report_${dateTag}.json`;
          a.click();
          URL.revokeObjectURL(url);
        } else if (format === 'excel') {
          const csvLines = [
            reportCols.map((c) => sanitizeCsvCell(c.label)).join(','),
            ...rows.map((it: any) =>
              reportCols.map((c) => sanitizeCsvCell(c.get(it))).join(',')
            ),
          ];
          const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `warehouse_report_${dateTag}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        } else {
          const headersHtml = reportCols.map((c) => `<th align="left">${escapeHtml(c.label)}</th>`).join('');
          const tableRows = rows
            .map(
              (it: any) =>
                `<tr>${reportCols
                  .map((c) => {
                    const val = c.get(it);
                    const formatted =
                      c.key === 'last_reconciled' && val ? new Date(val).toLocaleString() : val || '—';
                    return `<td>${escapeHtml(formatted)}</td>`;
                  })
                  .join('')}</tr>`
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
            heading: `Warehouse Inventory & Reconciliation Report (${timeLabel})`,
            metaLines: [
              `<strong>Generated:</strong> ${now.toLocaleString()}`,
              `<strong>Total Tags:</strong> ${k?.total_tags ?? rows.length} · <strong>Misplaced:</strong> ${k?.misplaced ?? 0}`,
            ],
            bodyHtml: `
              <div class="kpis">
                <div class="kpi"><div class="kpi-label">Registered Tags</div><div class="kpi-val">${k?.total_tags ?? rows.length}</div></div>
                <div class="kpi"><div class="kpi-label">Correctly Located</div><div class="kpi-val">${k?.correctly_located ?? 0}</div></div>
                <div class="kpi"><div class="kpi-label">Misplaced</div><div class="kpi-val">${k?.misplaced ?? 0}</div></div>
                <div class="kpi"><div class="kpi-label">Accuracy</div><div class="kpi-val">${Number(k?.accuracy_percentage ?? 0).toFixed(1)}%</div></div>
              </div>
              <h4>Inventory Records (${rows.length})</h4>
              <table style="width:100%;border-collapse:collapse;">
                <thead><tr>${headersHtml}</tr></thead>
                <tbody>${tableRows}</tbody>
              </table>`,
          });
        }

        const msg = `Downloaded ${timeLabel} report as ${format.toUpperCase()} (${rows.length} records).`;
        setStatusText(msg);
        speakWithoutEcho(msg);
      } catch {
        const msg = `Failed to export ${target} as ${format.toUpperCase()}.`;
        setStatusText(msg);
        speakWithoutEcho(msg);
      } finally {
        setProcessing(false);
      }
    },
    [onNavigate, settings, speakWithoutEcho]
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

      const lower = clean.toLowerCase();
      if (
        lower === 'stop' ||
        lower.includes('stop it') ||
        lower.includes('stop listening') ||
        lower.includes('stop voice') ||
        lower.includes('turn off voice') ||
        lower.includes('close voice')
      ) {
        manualStopRef.current = true;
        try {
          recRef.current?.abort();
        } catch {}
        stopSpeaking();
        setListening(false);
        onClose();
        return;
      }

      const scrollDir = parseVoiceScrollCommand(clean);
      if (scrollDir) {
        const delta = Math.round(window.innerHeight * 0.7);
        const scrollables = Array.from(document.querySelectorAll<HTMLElement>('main, .overflow-y-auto')).filter(
          (el) => el.scrollHeight > el.clientHeight + 20
        );
        if (scrollDir === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          scrollables.forEach((el) => el.scrollTo({ top: 0, behavior: 'smooth' }));
          setStatusText('Scrolled to top.');
        } else if (scrollDir === 'bottom') {
          window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
          scrollables.forEach((el) => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
          setStatusText('Scrolled to bottom.');
        } else if (scrollDir === 'down') {
          window.scrollBy({ top: delta, behavior: 'smooth' });
          scrollables.forEach((el) => el.scrollBy({ top: delta, behavior: 'smooth' }));
          setStatusText('Scrolling down.');
        } else {
          window.scrollBy({ top: -delta, behavior: 'smooth' });
          scrollables.forEach((el) => el.scrollBy({ top: -delta, behavior: 'smooth' }));
          setStatusText('Scrolling up.');
        }
        return;
      }

      const typePrompt = extractVoiceAssistantTypePrompt(clean, currentTab === 'assistant');
      if (typePrompt) {
        forwardToAIAssistantPage(typePrompt);
        return;
      }

      if (isCheckEverythingCommand(clean)) {
        await speakFullKpis(true);
        return;
      }

      const exp = parseVoiceExportCommand(clean);
      if (exp) {
        await handleVoiceExport(exp.target, exp.format, exp.hours, exp.timeLabel);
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

      // Only navigate to AI Assistant when the user asks a problem, why, or how-to-solve question
      if (isProblemOrSolutionQuery(clean)) {
        forwardToAIAssistantPage(clean);
        return;
      }

      setStatusText(`Unrecognized command: "${clean}". Say a page name, a count question, or ask a problem.`);
    },
    [answerSpecificQuery, currentTab, forwardToAIAssistantPage, handleVoiceExport, onClose, onNavigate, speakFullKpis]
  );

  const startListening = useCallback(() => {
    if (!isSpeechRecognitionSupported()) {
      setStatusText('Voice recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    manualStopRef.current = false;
    stopSpeaking();
    isSpeakingRef.current = false;
    accumulatedTranscriptRef.current = '';
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    try {
      recRef.current?.abort();
    } catch {}

    const rec = createSpeechRecognition({ continuous: true, interimResults: true });
    if (!rec) return;
    recRef.current = rec;

    rec.onstart = () => {
      if (recRef.current !== rec) return;
      setListening(true);
      setStatusText('Ready & listening... (say "stop it" to turn off)');
    };
    rec.onend = () => {
      if (recRef.current !== rec) return;
      setListening(false);
      // Stay ready unless user said "stop it" or clicked stop/close, or TTS is currently speaking
      if (activeRef.current && !manualStopRef.current && !isSpeakingRef.current) {
        window.setTimeout(() => {
          if (activeRef.current && !manualStopRef.current && !isSpeakingRef.current) {
            startListeningRef.current();
          }
        }, 250);
      }
    };
    rec.onerror = (err: any) => {
      if (recRef.current !== rec) return;
      setListening(false);
      if (err?.error === 'not-allowed') {
        manualStopRef.current = true;
        setStatusText('Microphone permission denied. Please allow microphone access in browser.');
      }
    };
    rec.onresult = (event: any) => {
      if (isSpeakingRef.current) return;

      let fullTranscript = '';
      for (let i = 0; i < event.results.length; i++) {
        fullTranscript += ` ${event.results[i][0]?.transcript || ''}`;
      }
      const cleanFull = fullTranscript.replace(/\s+/g, ' ').trim();
      if (!cleanFull) return;

      setTranscript(cleanFull);
      accumulatedTranscriptRef.current = cleanFull;

      // Wait 1.6s after user stops speaking before executing command
      if (silenceTimerRef.current) {
        window.clearTimeout(silenceTimerRef.current);
      }
      silenceTimerRef.current = window.setTimeout(() => {
        silenceTimerRef.current = null;
        const toProcess = accumulatedTranscriptRef.current.trim();
        accumulatedTranscriptRef.current = '';
        if (toProcess.length >= 2) {
          try {
            rec.abort();
          } catch {}
          handleVoiceQuery(toProcess);
        }
      }, 1600);
    };

    try {
      rec.start();
    } catch {}
  }, [handleVoiceQuery]);

  const stopListening = useCallback(() => {
    manualStopRef.current = true;
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    accumulatedTranscriptRef.current = '';
    try {
      recRef.current?.abort();
    } catch {}
    recRef.current = null;
    setListening(false);
  }, []);

  const startListeningRef = useRef(startListening);
  startListeningRef.current = startListening;
  const stopListeningRef = useRef(stopListening);
  stopListeningRef.current = stopListening;

  useEffect(() => {
    if (isActive) {
      startListeningRef.current();
    } else {
      stopListeningRef.current();
      stopSpeaking();
    }
    return () => {
      stopListeningRef.current();
      stopSpeaking();
    };
  }, [isActive]);

  if (!isActive) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[94vw] max-w-2xl bg-[var(--panel)]/95 backdrop-blur-md text-[var(--ink)] rounded-2xl shadow-2xl border border-[var(--peach)] p-3.5 overflow-hidden">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[var(--action)] via-[var(--utility-light)] to-[var(--peach)]"
      />
      <div className="flex items-center justify-between gap-3 pt-0.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={listening ? stopListening : startListening}
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition shadow-sm ${
              listening
                ? 'bg-[var(--action)] text-white ring-4 ring-[var(--brand-tint)] animate-pulse'
                : 'bg-[var(--brand-tint)] text-[var(--action)] border border-[var(--peach)] hover:bg-[var(--action)] hover:text-white'
            }`}
            title={listening ? 'Pause microphone' : 'Start listening'}
          >
            {listening ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-[var(--action)]">
                <span className={`w-2 h-2 rounded-full ${listening ? 'bg-[var(--online)] animate-ping' : 'bg-[var(--muted-ink)]'}`} />
                <span>Voice Control {listening ? '• Ready & Listening' : '• Tap Mic to Speak'}</span>
              </span>
              {processing && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--action)]" />}
            </div>
            <p className="text-xs text-[var(--muted-ink)] truncate mt-0.5">
              {transcript ? <strong className="text-[var(--ink)]">"{transcript}" — </strong> : ''}
              {statusText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => speakFullKpis(true)}
            disabled={processing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--action)] hover:bg-[var(--action-hover)] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shadow-xs transition"
            title="Tour all pages and read live warehouse counts"
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Check Everything</span>
          </button>
          <button
            type="button"
            onClick={() => stopSpeaking()}
            className="p-2 rounded-xl bg-[var(--inset)] border border-[var(--line)] text-[var(--muted-ink)] hover:bg-[var(--brand-tint)] hover:text-[var(--action)] hover:border-[var(--peach)] cursor-pointer transition"
            title="Stop speaking"
          >
            <VolumeX className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[var(--inset)] border border-[var(--line)] text-[var(--muted-ink)] hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 cursor-pointer transition"
            title="Close Voice Control"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
