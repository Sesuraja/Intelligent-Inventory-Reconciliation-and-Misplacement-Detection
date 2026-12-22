import { NavigationTab, SubPageId } from '../types';

export interface VoiceNavMatch {
  tab: NavigationTab;
  subPage?: SubPageId;
  label: string;
}

export interface VoiceExportMatch {
  format: 'pdf' | 'excel' | 'view';
  label: string;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

export function createSpeechRecognition(options?: {
  continuous?: boolean;
  interimResults?: boolean;
  lang?: string;
}): any | null {
  if (typeof window === 'undefined') return null;
  const SpeechRecognitionCtor =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechRecognitionCtor) return null;

  const rec = new SpeechRecognitionCtor();
  rec.continuous = options?.continuous ?? false;
  rec.interimResults = options?.interimResults ?? true;
  rec.lang = options?.lang || 'en-US';
  return rec;
}

export function stripMarkdownForSpeech(text: string): string {
  return (text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s+/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speakText(text: string, opts?: { interrupt?: boolean; rate?: number; onEnd?: () => void }): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const clean = stripMarkdownForSpeech(text);
  if (!clean) return;

  if (opts?.interrupt) {
    window.speechSynthesis.cancel();
  }

  const utter = new SpeechSynthesisUtterance(clean);
  utter.rate = opts?.rate ?? 1.05;
  utter.pitch = 1.0;

  try {
    const raw = localStorage.getItem('warehouse_app_settings');
    if (raw) {
      const parsed = JSON.parse(raw);
      const preferredName = parsed?.alertVoiceName;
      const voices = window.speechSynthesis.getVoices();
      if (preferredName && voices.length > 0) {
        const matched = voices.find((v) => v.name === preferredName);
        if (matched) utter.voice = matched;
      }
    }
  } catch {}

  if (opts?.onEnd) {
    utter.onend = opts.onEnd;
  }
  window.speechSynthesis.speak(utter);
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
}

export function isCheckEverythingCommand(transcript: string): boolean {
  const q = transcript.toLowerCase().trim();
  return (
    q.includes('check everything') ||
    q.includes('scan everything') ||
    q.includes('inspect everything') ||
    q.includes('check all pages') ||
    q.includes('scan all pages') ||
    q.includes('full system check') ||
    q.includes('full warehouse check') ||
    q.includes('audit all modules')
  );
}

export function isStatusCountQuery(transcript: string): boolean {
  const q = transcript.toLowerCase().trim();
  return (
    q.includes('how many') ||
    q.includes('count of') ||
    q.includes('total tags') ||
    q.includes('registered tags') ||
    q.includes('register tags') ||
    q.includes('total products') ||
    q.includes('accuracy') ||
    q.includes('warehouse status') ||
    q.includes('warehouse summary')
  );
}

export function parseVoiceExportCommand(transcript: string): VoiceExportMatch | null {
  const q = transcript.toLowerCase().trim();
  const wantsExport =
    q.includes('export') ||
    q.includes('download') ||
    q.includes('create report') ||
    q.includes('generate report') ||
    q.includes('make report');
  if (!wantsExport) return null;

  if (q.includes('pdf')) {
    return { format: 'pdf', label: 'PDF Report' };
  }
  if (q.includes('excel') || q.includes('xlsx') || q.includes('csv') || q.includes('sheet')) {
    return { format: 'excel', label: 'Excel / CSV Report' };
  }
  return { format: 'view', label: 'Reports' };
}

export function parseVoiceNavigationCommand(transcript: string): VoiceNavMatch | null {
  const q = transcript.toLowerCase().trim();
  const hasNavVerb =
    /\b(go to|open|show|navigate to|switch to|take me to|view|visit|move to)\b/.test(q) ||
    q.split(/\s+/).length <= 3;
  if (!hasNavVerb) return null;

  if (q.includes('dashboard') || q.includes('overview') || q.includes('home')) {
    return { tab: 'dashboard', subPage: 'dashboard-home', label: 'Dashboard' };
  }
  if (q.includes('product')) {
    return { tab: 'inventory', subPage: 'inventory-products', label: 'Inventory Products' };
  }
  if (q.includes('tag') || q.includes('epc')) {
    return { tab: 'inventory', subPage: 'inventory-tags', label: 'RFID Tags' };
  }
  if (q.includes('shel') || q.includes('zone')) {
    return { tab: 'inventory', subPage: 'inventory-shelves', label: 'Shelves & Zones' };
  }
  if (q.includes('wms') || q.includes('order')) {
    return { tab: 'inventory', subPage: 'inventory-wms', label: 'WMS Operations' };
  }
  if (q.includes('antenna')) {
    return { tab: 'inventory', subPage: 'inventory-antennas', label: 'Antennas' };
  }
  if (q.includes('reader')) {
    return { tab: 'inventory', subPage: 'inventory-readers', label: 'RFID Readers' };
  }
  if (q.includes('inventory')) {
    return { tab: 'inventory', subPage: 'inventory-products', label: 'Inventory' };
  }
  if (q.includes('3d') || q.includes('twin')) {
    return { tab: 'monitoring', subPage: 'monitoring-3d', label: 'Live Monitoring 3D' };
  }
  if (q.includes('stream') || q.includes('live monitoring') || q.includes('monitoring')) {
    return { tab: 'monitoring', subPage: 'monitoring-stream', label: 'Live Monitoring' };
  }
  if (q.includes('ground truth')) {
    return { tab: 'exceptions', subPage: 'exceptions-ground-truth', label: 'Ground Truth Verification' };
  }
  if (q.includes('action')) {
    return { tab: 'exceptions', subPage: 'exceptions-actions', label: 'Exception Actions' };
  }
  if (q.includes('intelligence') || q.includes('ai model')) {
    return { tab: 'exceptions', subPage: 'exceptions-intelligence', label: 'AI Intelligence' };
  }
  if (q.includes('alert')) {
    return { tab: 'exceptions', subPage: 'exceptions-alerts', label: 'Alerts' };
  }
  if (q.includes('exception') || q.includes('discrepanc')) {
    return { tab: 'exceptions', subPage: 'exceptions-discrepancies', label: 'AI Exceptions' };
  }
  if (q.includes('assistant') || q.includes('chatbot') || q.includes('chat')) {
    return { tab: 'assistant', label: 'AI Assistant' };
  }
  if (q.includes('history') || q.includes('audit log')) {
    return { tab: 'history', label: 'History' };
  }
  if (q.includes('export')) {
    return { tab: 'reports', subPage: 'reports-exports', label: 'Report Exports' };
  }
  if (q.includes('reconciliation')) {
    return { tab: 'reports', subPage: 'reports-reconciliation', label: 'Reconciliation Reports' };
  }
  if (q.includes('report')) {
    return { tab: 'reports', subPage: 'reports-reconciliation', label: 'Reports' };
  }
  if (q.includes('user') || q.includes('role') || q.includes('permission')) {
    return { tab: 'users', label: 'User & Roles' };
  }
  if (q.includes('setting') || q.includes('config')) {
    return { tab: 'settings', label: 'Settings' };
  }
  return null;
}
