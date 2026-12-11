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

export const buildAlertSpeechText = (
  misplacedCount: number,
  missingCount: number,
  ambiguousCount: number
): string => {
  const parts: string[] = [];
  if (misplacedCount > 0) parts.push('Product Misplaced.');
  if (missingCount > 0) parts.push('Product Missing.');
  if (parts.length === 0 && ambiguousCount > 0) parts.push('Ambiguous tag location detected.');
  return parts.join(' ');
};

export const triggerAlertSound = (params: {
  mode?: AlertSoundMode;
  misplacedCount: number;
  missingCount: number;
  ambiguousCount: number;
  voiceGender?: VoiceGender;
  voiceName?: string;
}): void => {
  const mode = params.mode || 'alarm';
  const speechText = buildAlertSpeechText(
    params.misplacedCount,
    params.missingCount,
    params.ambiguousCount
  );

  if (mode === 'alarm' || mode === 'both') {
    if (params.misplacedCount > 0) playMisplacedAlarm();
    else playAnomalyChime();
  }

  if ((mode === 'voice' || mode === 'both') && speechText) {
    const delayMs = mode === 'both' ? 480 : 0;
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
