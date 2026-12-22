import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AppSettings, AuthUser, GraphColorPalette } from '../types';
import { api, invalidateApiCache } from '../services/api';

export const DEFAULT_GRAPH_COLORS: GraphColorPalette = {
  expected: '#ff5500',
  observed: '#f59e0b',
  in_place: '#0fbc5f',
  misplaced: '#dc2626',
  missing: '#f59e0b',
  ambiguous: '#ff5500',
  unread: '#94a3b8',
};

export const DEFAULT_FONT_FAMILY = "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [255, 85, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function darkenHex(hex: string, ratio: number): string {
  const [r, g, b] = parseHex(hex);
  return toHex(r * (1 - ratio), g * (1 - ratio), b * (1 - ratio));
}

function mixWithWhite(hex: string, whiteRatio: number): string {
  const [r, g, b] = parseHex(hex);
  return toHex(
    r + (255 - r) * whiteRatio,
    g + (255 - g) * whiteRatio,
    b + (255 - b) * whiteRatio
  );
}

function getLogoFilter(hex: string): string {
  const [r8, g8, b8] = parseHex(hex);
  const r = r8 / 255;
  const g = g8 / 255;
  const b = b8 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 0.08) {
    // Neutral/slate theme: desaturate logo cleanly
    return 'saturate(0.2) contrast(1.05)';
  }
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = Math.round(h * 60);
  if (h < 0) h += 360;
  // Base raster logo is blue (~215deg); rotate from 215deg to target hue
  const rotate = h - 215;
  return `hue-rotate(${rotate}deg) saturate(1.5) brightness(0.92)`;
}

export const DEFAULT_SETTINGS: AppSettings = {
  brandName: '',
  brandSubtitle: '',
  companyName: '',
  facilityCode: '',
  systemTitle: '',
  logoUrl: '',
  apiHost: '',
  wsHost: '',
  gatewayHost: '',
  gatewayLatestEndpoint: '',
  gatewayHistoryEndpoint: '',
  pollingIntervalMs: 5000,
  themeColor: '#ff5500',
  fontFamily: DEFAULT_FONT_FAMILY,
  graphPreset: 'classic',
  graphColors: DEFAULT_GRAPH_COLORS,
  alertSoundMode: 'alarm',
  alertVoiceGender: 'female',
  alertVoiceName: '',
  voiceCriticalEnabled: true,
  voiceWarningEnabled: true,
  voiceNormalEnabled: false,
  voiceRepeatControlled: true,
  voiceRepeatSeconds: 12,
  currentUser: {
    id: 0,
    name: '',
    email: '',
    role: '',
    token: ''
  }
};

interface SettingsContextType {
  settings: AppSettings;
  isAuthenticated: boolean;
  updateSettings: (partial: Partial<AppSettings>) => void;
  setCurrentUser: (user: AuthUser) => void;
  logout: () => void;
  resetToDefaults: () => void;
  rbacMatrix: Record<string, Record<string, boolean>>;
  refreshRbac: () => Promise<void>;
  hasModuleAccess: (moduleKey: string) => boolean;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

const STORAGE_KEY = 'warehouse_app_settings';

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          currentUser: {
            ...DEFAULT_SETTINGS.currentUser,
            ...(parsed.currentUser || {})
          }
        };
      }
    } catch (e) {
      console.warn('Failed to parse stored settings, using defaults', e);
    }
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      if (settings.apiHost) {
        localStorage.setItem('app_api_host', settings.apiHost);
      } else {
        localStorage.removeItem('app_api_host');
      }
      if (settings.currentUser?.token) {
        localStorage.setItem('app_auth_token', settings.currentUser.token);
      } else {
        localStorage.removeItem('app_auth_token');
      }
    } catch (e) {
      console.error('Error saving settings to localStorage', e);
    }
  }, [settings]);

  // Apply dynamic theme color, unified font family, and graph palette CSS variables
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const theme = /^#[0-9a-fA-F]{3,6}$/.test(settings.themeColor || '')
      ? (settings.themeColor as string)
      : '#ff5500';
    const gc: GraphColorPalette = {
      ...DEFAULT_GRAPH_COLORS,
      ...(settings.graphColors || {}),
    };
    const font = settings.fontFamily || DEFAULT_FONT_FAMILY;

    root.style.setProperty('--action', theme);
    root.style.setProperty('--action-hover', darkenHex(theme, 0.14));
    root.style.setProperty('--action-pressed', darkenHex(theme, 0.28));
    root.style.setProperty('--utility', theme);
    root.style.setProperty('--utility-light', mixWithWhite(theme, 0.2));
    root.style.setProperty('--brand-tint', mixWithWhite(theme, 0.92));
    root.style.setProperty('--peach', mixWithWhite(theme, 0.55));
    root.style.setProperty('--color-blue-50', mixWithWhite(theme, 0.92));
    root.style.setProperty('--color-blue-100', mixWithWhite(theme, 0.84));
    root.style.setProperty('--color-blue-200', mixWithWhite(theme, 0.65));
    root.style.setProperty('--color-blue-500', mixWithWhite(theme, 0.18));
    root.style.setProperty('--color-blue-600', theme);
    root.style.setProperty('--color-blue-700', darkenHex(theme, 0.14));
    root.style.setProperty('--color-blue-800', darkenHex(theme, 0.28));

    root.style.setProperty('--expected', gc.expected);
    root.style.setProperty('--observed', gc.observed);
    root.style.setProperty('--online', gc.in_place);
    root.style.setProperty('--misplaced', gc.misplaced);
    root.style.setProperty('--amber-mark', gc.missing);
    root.style.setProperty('--ambiguous', gc.ambiguous);
    root.style.setProperty('--font-sans', font);
    root.style.setProperty('--logo-filter', getLogoFilter(theme));
  }, [settings.themeColor, settings.fontFamily, settings.graphColors]);

  const updateSettings = (partial: Partial<AppSettings>) => {
    if ('apiHost' in partial) {
      try {
        const nextHost = (partial.apiHost || '').trim();
        if (nextHost) {
          localStorage.setItem('app_api_host', nextHost);
        } else {
          localStorage.removeItem('app_api_host');
        }
      } catch {}
      invalidateApiCache();
    }
    setSettings((prev) => ({
      ...prev,
      ...partial,
      currentUser: partial.currentUser
        ? { ...prev.currentUser, ...partial.currentUser }
        : prev.currentUser
    }));
  };

  const setCurrentUser = (user: AuthUser) => {
    try {
      if (user?.token) {
        localStorage.setItem('app_auth_token', user.token);
      } else {
        localStorage.removeItem('app_auth_token');
      }
    } catch {}
    setSettings((prev) => ({
      ...prev,
      currentUser: user
    }));
  };

  const [rbacMatrix, setRbacMatrix] = useState<Record<string, Record<string, boolean>>>({});

  const refreshRbac = useCallback(async () => {
    const hasToken = typeof window !== 'undefined' && Boolean(localStorage.getItem('app_auth_token'));
    if (!hasToken) return;
    try {
      const [permRes, catRes, usersRes] = await Promise.allSettled([
        api.getPermissions(),
        api.getSettingsCategories(),
        api.getUsers()
      ]);
      if (permRes.status === 'fulfilled' && permRes.value?.matrix) {
        setRbacMatrix(permRes.value.matrix);
      }
      setSettings((prev) => {
        let next = { ...prev };
        if (catRes.status === 'fulfilled' && catRes.value?.branding) {
          const b = catRes.value.branding;
          next = {
            ...next,
            companyName: b.company_name ?? next.companyName,
            brandName: b.brand_name ?? next.brandName,
            brandSubtitle: b.brand_subtitle ?? next.brandSubtitle,
            facilityCode: b.facility_code ?? next.facilityCode,
            logoUrl: b.logo_data_url ?? next.logoUrl,
            gatewayHost: b.gateway_host ?? next.gatewayHost,
            gatewayLatestEndpoint: b.gateway_latest_endpoint ?? next.gatewayLatestEndpoint,
            gatewayHistoryEndpoint: b.gateway_history_endpoint ?? next.gatewayHistoryEndpoint,
            pollingIntervalMs: b.polling_interval_ms ?? next.pollingIntervalMs,
            themeColor: b.theme_color ?? next.themeColor,
            fontFamily: b.font_family ?? next.fontFamily,
            graphPreset: b.graph_preset ?? next.graphPreset,
            graphColors: b.graph_colors ? { ...DEFAULT_GRAPH_COLORS, ...b.graph_colors } : next.graphColors,
            alertSoundMode: b.alert_sound_mode ?? next.alertSoundMode,
            alertVoiceGender: b.alert_voice_gender ?? next.alertVoiceGender,
            alertVoiceName: b.alert_voice_name ?? next.alertVoiceName,
            voiceCriticalEnabled: b.voice_critical_enabled ?? next.voiceCriticalEnabled,
            voiceWarningEnabled: b.voice_warning_enabled ?? next.voiceWarningEnabled,
            voiceNormalEnabled: b.voice_normal_enabled ?? next.voiceNormalEnabled,
            voiceRepeatControlled: b.voice_repeat_controlled ?? next.voiceRepeatControlled,
            voiceRepeatSeconds: b.voice_repeat_seconds ?? next.voiceRepeatSeconds,
          };
        }
        if (usersRes.status === 'fulfilled' && Array.isArray(usersRes.value) && usersRes.value.length > 0 && next.currentUser?.token) {
          const dbUsers = usersRes.value;
          const matched = dbUsers.find(
            (u: any) =>
              (next.currentUser?.email && u.email?.toLowerCase() === next.currentUser.email.toLowerCase()) ||
              (next.currentUser?.id && u.id === next.currentUser.id)
          );
          if (matched) {
            next.currentUser = {
              ...next.currentUser,
              id: matched.id,
              name: matched.name,
              email: matched.email,
              role: matched.role || next.currentUser.role,
            };
          }
        }
        return next;
      });
    } catch (e) {
      console.warn('Could not load RBAC/branding settings:', e);
    }
  }, []);

  useEffect(() => {
    refreshRbac();
  }, [refreshRbac]);

  const hasModuleAccess = useCallback((moduleKey: string): boolean => {
    const roleName = settings.currentUser?.role || 'Administrator';
    const rolePerms = rbacMatrix[roleName];
    if (!rolePerms) return true;
    return rolePerms[moduleKey] !== false;
  }, [rbacMatrix, settings.currentUser?.role]);

  const isAuthenticated = Boolean(settings.currentUser?.token);

  const logout = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      currentUser: { id: 0, name: '', email: '', role: '', token: '' }
    }));
    try {
      localStorage.removeItem('app_auth_token');
    } catch {}
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
    }
  }, []);

  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener('app:unauthorized', onUnauthorized);
    return () => window.removeEventListener('app:unauthorized', onUnauthorized);
  }, [logout]);

  const resetToDefaults = () => {
    setSettings(DEFAULT_SETTINGS);
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem('app_api_host');
      localStorage.removeItem('app_auth_token');
    } catch {}
  };

  return (
    <SettingsContext.Provider
      value={{
        settings,
        isAuthenticated,
        updateSettings,
        setCurrentUser,
        logout,
        resetToDefaults,
        rbacMatrix,
        refreshRbac,
        hasModuleAccess
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export const useAppSettings = (): SettingsContextType => {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useAppSettings must be used within a SettingsProvider');
  }
  return ctx;
};
