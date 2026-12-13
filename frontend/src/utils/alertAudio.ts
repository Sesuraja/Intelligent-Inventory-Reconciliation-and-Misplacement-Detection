let sharedAudioCtx: AudioContext | null = null;

export const getAudioContext = (): AudioContext | null => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
};

export const playToneSequence = (
  tones: number[],
  wave: OscillatorType = 'sine',
  stepSec: number = 0.16,
  gainLevel: number = 0.09
): void => {
  try {
    const ctx = getAudioContext();
    if (!ctx || ctx.state === 'suspended') return;
    const now = ctx.currentTime;
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + idx * stepSec);
      gain.gain.setValueAtTime(gainLevel, now + idx * stepSec);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * stepSec + (stepSec - 0.02));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * stepSec);
      osc.stop(now + idx * stepSec + stepSec);
    });
  } catch {
    // Ignore audio context autoplay restrictions before user gesture
  }
};

export const playAnomalyChime = (): void => playToneSequence([880, 660], 'sine', 0.16, 0.09);
export const playMisplacedAlarm = (): void => playToneSequence([980, 740, 980], 'triangle', 0.14, 0.12);

const FEMALE_HINTS = [
  'female', 'zira', 'hazel', 'susan', 'samantha', 'victoria', 'karen',
  'aria', 'jenny', 'libby', 'sonia', 'natasha', 'clara', 'ava', 'emma',
  'olivia', 'sophia', 'mia', 'heera', 'veena', 'lekha', 'neerja',
];

const MALE_HINTS = [
  'male', 'david', 'mark', 'george', 'daniel', 'alex', 'guy', 'ryan',
  'richard', 'james', 'william', 'oliver', 'liam', 'ravi', 'prabhat',
  'hemant', 'aaron', 'fred',
];

export type VoiceGender = 'female' | 'male' | 'auto';
export type AlertSoundMode = 'alarm' | 'voice' | 'both';

export interface ClassifiedVoice {
  name: string;
  lang: string;
  gender: 'female' | 'male' | 'neutral';
  voice: SpeechSynthesisVoice;
}

export const getClassifiedVoices = (): ClassifiedVoice[] => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  return voices.map((v) => {
    const lower = `${v.name} ${v.voiceURI}`.toLowerCase();
    let gender: 'female' | 'male' | 'neutral' = 'neutral';
    if (FEMALE_HINTS.some((h) => lower.includes(h))) gender = 'female';
    else if (MALE_HINTS.some((h) => lower.includes(h))) gender = 'male';
    return {
      name: v.name,
      lang: v.lang,
      gender,
      voice: v,
    };
  });
};

export const speakAlertMessage = (
  message: string,
  options?: { gender?: VoiceGender; voiceName?: string }
): void => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !message.trim()) return;
  try {
    const synth = window.speechSynthesis;
    const classified = getClassifiedVoices();
    const preferredGender = options?.gender || 'female';
    const preferredName = options?.voiceName || '';

    let chosen: ClassifiedVoice | undefined;
    if (preferredName) {
      chosen = classified.find((c) => c.name === preferredName);
    }
    if (!chosen && preferredGender !== 'auto') {
      const englishGenderMatch = classified.find(
        (c) => c.gender === preferredGender && c.lang.toLowerCase().startsWith('en')
      );
      chosen = englishGenderMatch || classified.find((c) => c.gender === preferredGender);
    }
    if (!chosen) {
      chosen = classified.find((c) => c.lang.toLowerCase().startsWith('en')) || classified[0];
    }

    synth.cancel();
    const utter = new SpeechSynthesisUtterance(message);
    if (chosen) {
      utter.voice = chosen.voice;
      utter.lang = chosen.lang || 'en-US';
    }
    utter.rate = 0.98;
    utter.volume = 1.0;
    // Adjust pitch slightly when falling back to a neutral/system voice
    if (preferredGender === 'female' && (!chosen || chosen.gender !== 'female')) {
      utter.pitch = 1.18;
    } else if (preferredGender === 'male' && (!chosen || chosen.gender !== 'male')) {
      utter.pitch = 0.82;
    } else {
      utter.pitch = 1.0;
    }
    synth.speak(utter);
  } catch {
    // Ignore speech synthesis errors before user gesture
  }
};

export interface ShelfDistributionHint {
  shelf_code: string;
  expected_count: number;
  observed_count: number;
  misplaced_count: number;
}

const formatShelfLabel = (code: string): string => {
  const clean = String(code || '').trim();
  if (!clean) return 'the assigned shelf';
  if (/^SHELF_[A-Za-z0-9]+$/i.test(clean)) {
    return `Shelf ${clean.slice(6)}`;
  }
  return clean.replace(/_/g, ' ');
};

const formatList = (items: string[]): string => {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
};

export const buildContextualVoiceAlert = (params: {
  misplacedCount: number;
  missingCount: number;
  ambiguousCount: number;
  accuracyPercentage?: number;
  shelfDistribution?: ShelfDistributionHint[];
  criticalEnabled?: boolean;
  warningEnabled?: boolean;
  normalEnabled?: boolean;
}): { severity: 'critical' | 'warning' | 'normal' | 'none'; text: string } => {
  const {
    misplacedCount,
    missingCount,
    ambiguousCount,
    accuracyPercentage,
    shelfDistribution = [],
    criticalEnabled = true,
    warningEnabled = true,
    normalEnabled = false,
  } = params;

  const parts: string[] = [];
  let severity: 'critical' | 'warning' | 'normal' | 'none' = 'none';

  if (criticalEnabled && misplacedCount > 0) {
    severity = 'critical';
    const misplacedShelves = shelfDistribution
      .filter((s) => (s.misplaced_count || 0) > 0)
      .map((s) => formatShelfLabel(s.shelf_code));
    const noun = misplacedCount === 1 ? 'product has' : 'products have';
    if (misplacedShelves.length > 0) {
      const shelfPhrase = formatList(misplacedShelves);
      parts.push(
        `Attention! ${misplacedCount} misplaced ${misplacedCount === 1 ? 'product' : 'products'} detected on ${shelfPhrase}. Please inspect ${shelfPhrase}.`
      );
    } else {
      parts.push(
        `Attention! ${misplacedCount} ${noun} been detected in the wrong shelf location. Please inspect the flagged shelves.`
      );
    }
  }

  if (warningEnabled && missingCount > 0) {
    if (severity === 'none') severity = 'warning';
    const missingShelves = shelfDistribution.filter(
      (s) => (s.expected_count || 0) > (s.observed_count || 0)
    );
    if (missingShelves.length > 0) {
      const top = missingShelves[0];
      const diff = Math.max(1, (top.expected_count || 0) - (top.observed_count || 0));
      const shelfName = formatShelfLabel(top.shelf_code);
      parts.push(
        `Inventory discrepancy detected. ${shelfName} has ${diff} expected ${diff === 1 ? 'product' : 'products'} that ${diff === 1 ? 'has' : 'have'} not been detected.`
      );
    } else {
      parts.push(
        `Inventory discrepancy detected. ${missingCount} expected ${missingCount === 1 ? 'product has' : 'products have'} not been detected.`
      );
    }
  }

  if (warningEnabled && ambiguousCount > 0 && misplacedCount === 0) {
    if (severity === 'none') severity = 'warning';
    parts.push(
      `Warning. ${ambiguousCount} ${ambiguousCount === 1 ? 'item shows' : 'items show'} ambiguous reader overlap and may need verification.`
    );
  }

  if (parts.length === 0 && normalEnabled) {
    severity = 'normal';
    const acc = typeof accuracyPercentage === 'number' ? Math.round(accuracyPercentage) : 100;
    parts.push(`All scanned shelves are balanced. Inventory accuracy is ${acc} percent.`);
  }

  return { severity, text: parts.join(' ') };
};

export const buildAlertSpeechText = (
  misplacedCount: number,
  missingCount: number,
  ambiguousCount: number
): string =>
  buildContextualVoiceAlert({
    misplacedCount,
    missingCount,
    ambiguousCount,
    criticalEnabled: true,
    warningEnabled: true,
    normalEnabled: false,
  }).text;

export const triggerAlertSound = (params: {
  mode?: AlertSoundMode;
  misplacedCount: number;
  missingCount: number;
  ambiguousCount: number;
  accuracyPercentage?: number;
  shelfDistribution?: ShelfDistributionHint[];
  voiceGender?: VoiceGender;
  voiceName?: string;
  criticalEnabled?: boolean;
  warningEnabled?: boolean;
  normalEnabled?: boolean;
}): void => {
  const mode = params.mode || 'alarm';
  const { severity, text: speechText } = buildContextualVoiceAlert({
    misplacedCount: params.misplacedCount,
    missingCount: params.missingCount,
    ambiguousCount: params.ambiguousCount,
    accuracyPercentage: params.accuracyPercentage,
    shelfDistribution: params.shelfDistribution,
    criticalEnabled: params.criticalEnabled,
    warningEnabled: params.warningEnabled,
    normalEnabled: params.normalEnabled,
  });

  if (severity === 'none') return;

  if (mode === 'alarm' || mode === 'both') {
    if (severity === 'critical') playMisplacedAlarm();
    else if (severity === 'warning') playAnomalyChime();
  }

  if ((mode === 'voice' || mode === 'both') && speechText) {
    const delayMs = mode === 'both' && severity !== 'normal' ? 480 : 0;
    if (delayMs > 0) {
      window.setTimeout(() => {
        speakAlertMessage(speechText, {
          gender: params.voiceGender,
          voiceName: params.voiceName,
        });
      }, delayMs);
    } else {
      speakAlertMessage(speechText, {
        gender: params.voiceGender,
        voiceName: params.voiceName,
      });
    }
  }
};
