import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AppSettings, AuthUser } from '../types';
import { api } from '../services/api';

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

  const updateSettings = (partial: Partial<AppSettings>) => {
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
