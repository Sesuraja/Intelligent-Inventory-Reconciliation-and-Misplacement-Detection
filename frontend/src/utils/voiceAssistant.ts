import { NavigationTab, SubPageId } from '../types';

export interface VoiceNavMatch {
  tab: NavigationTab;
  subPage?: SubPageId;
  label: string;
}

export interface VoiceExportMatch {
  target: 'report' | 'history';
  format: 'pdf' | 'excel' | 'json' | 'view';
  hours: number | null; // null = all / default
  timeLabel: string;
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
  rec.maxAlternatives = 1;
  rec.lang = options?.lang || 'en-US';
  return rec;
}

export async function enableMicNoiseSuppression(): Promise<MediaStream | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
  } catch {
    return null;
  }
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

export function parseVoiceScrollCommand(transcript: string): 'down' | 'up' | 'top' | 'bottom' | null {
  const q = transcript.toLowerCase().replace(/[.!?,]+/g, '').trim();
  if (q.includes('go to top') || q.includes('scroll to top') || q === 'top') {
    return 'top';
  }
  if (q.includes('go to bottom') || q.includes('scroll to bottom') || q === 'bottom') {
    return 'bottom';
  }
  if (
    q.includes('go down') ||
    q === 'godown' ||
    q.includes('scroll down') ||
    q.includes('move down') ||
    q.includes('page down') ||
    q === 'down'
  ) {
    return 'down';
  }
  if (
    q.includes('go up') ||
    q === 'goup' ||
    q.includes('scroll up') ||
    q.includes('move up') ||
    q.includes('page up') ||
    q === 'up'
  ) {
    return 'up';
  }
  return null;
}

export function extractVoiceAssistantTypePrompt(transcript: string, isOnAssistantPage: boolean): string | null {
  const raw = transcript.trim();
  const q = raw.toLowerCase().replace(/[.!?,]+/g, '').trim();

  // e.g. "go to ai and type why is it misplaced" or "open ai assistant and ask ..."
  const navAndType = raw.match(
    /(?:go to|open|switch to)\s+(?:ai\s+assistant|ai|assistant|chatbot)\s+(?:and\s+)?(?:type|ask|write|enter|say)\s+(.+)/i
  );
  if (navAndType && navAndType[1]?.trim()) {
    return navAndType[1].trim();
  }

  // e.g. "type in ai ..." or "ask ai ..." or "ask aaa agent to ..."
  const directAiType = raw.match(
    /(?:type|ask|write)\s+(?:in\s+)?(?:ai\s+assistant|ai\s+agent|aaa\s+agent|ai|assistant)\s+(?:to\s+)?(.+)/i
  );
  if (directAiType && directAiType[1]?.trim()) {
    return directAiType[1].trim();
  }

  // When already on the AI Assistant page, require "type/ask ..." OR a multi-word question (ignore 1-word noise like "Godown")
  if (isOnAssistantPage) {
    const onPageType = raw.match(/^(?:type|ask|write|enter)\s+(.+)/i);
    if (onPageType && onPageType[1]?.trim()) {
      return onPageType[1].trim();
    }
    const wordCount = q.split(/\s+/).filter(Boolean).length;
    if (
      wordCount >= 2 &&
      !parseVoiceNavigationCommand(raw) &&
      !parseVoiceScrollCommand(raw) &&
      !parseVoiceExportCommand(raw)
    ) {
      return raw;
    }
  }

  return null;
}

export function isProblemOrSolutionQuery(transcript: string): boolean {
  const q = transcript.toLowerCase().trim();
  return /\b(why|how to|how do|how can|solve|fix|solution|problem|issue|error|root cause|reason|troubleshoot|diagnose|explain|recommend|what happened|not working|offline|failed|timeout)\b/.test(
    q
  );
}

export function isStatusCountQuery(transcript: string): boolean {
  const q = transcript.toLowerCase().trim();
  return (
    q.includes('how many') ||
    q.includes('which') ||
    q.includes('what product') ||
    q.includes('what tag') ||
    q.includes('product name') ||
    q.includes('tag number') ||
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
    q.includes('make report') ||
    q.includes('report') ||
    q.includes('history');

  const hasActionOrFormat =
    q.includes('export') ||
    q.includes('download') ||
    q.includes('create') ||
    q.includes('generate') ||
    q.includes('pdf') ||
    q.includes('excel') ||
    q.includes('csv') ||
    q.includes('json');

  if (!wantsExport || !hasActionOrFormat) return null;

  const target: 'report' | 'history' = q.includes('history') ? 'history' : 'report';

  let format: 'pdf' | 'excel' | 'json' | 'view' = 'view';
  if (q.includes('pdf')) format = 'pdf';
  else if (q.includes('excel') || q.includes('xlsx') || q.includes('csv') || q.includes('sheet')) format = 'excel';
  else if (q.includes('json')) format = 'json';

  let hours: number | null = null;
  let timeLabel = 'all records';

  const wordToNum: Record<string, number> = {
    a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    fifteen: 15, twenty: 20, thirty: 30,
  };
  const normalizedForNums = q.replace(
    /\b(a|an|one|two|couple|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty)\b/g,
    (m) => String(wordToNum[m] ?? m)
  );

  const hourMatch = normalizedForNums.match(/(?:last|past)\s+(\d+)\s*hours?/);
  const dayMatch = normalizedForNums.match(/(?:last|past)\s+(\d+)\s*days?/);

  if (hourMatch) {
    hours = Math.max(1, parseInt(hourMatch[1], 10));
    timeLabel = `last ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  } else if (dayMatch) {
    const days = Math.max(1, parseInt(dayMatch[1], 10));
    hours = days * 24;
    timeLabel = `last ${days} ${days === 1 ? 'day' : 'days'}`;
  } else if (normalizedForNums.includes('today')) {
    hours = 24;
    timeLabel = 'last 1 day';
  } else if (normalizedForNums.includes('yesterday')) {
    hours = 48;
    timeLabel = 'last 2 days';
  } else if (normalizedForNums.includes('last week') || normalizedForNums.includes('past week')) {
    hours = 24 * 7;
    timeLabel = 'last 7 days';
  } else if (normalizedForNums.includes('last month') || normalizedForNums.includes('past month')) {
    hours = 24 * 30;
    timeLabel = 'last 30 days';
  }

  return {
    target,
    format,
    hours,
    timeLabel,
    label: `${target === 'history' ? 'History' : 'Report'} (${format.toUpperCase()})`,
  };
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
