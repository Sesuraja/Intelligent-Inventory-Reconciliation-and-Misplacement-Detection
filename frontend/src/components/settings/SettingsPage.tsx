import React, { useState, useEffect } from 'react';
import {
  Settings,
  Server,
  Globe,
  Radio,
  Sliders,
  Database,
  ShieldCheck,
  Activity,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Save,
  RotateCcw,
  ExternalLink,
  Cpu,
  Key,
  Layers,
  Upload,
  Trash2,
  Building2,
  Palette,
  Type,
  Volume2,
  Copy,
  Check
} from 'lucide-react';
import { useAppSettings, DEFAULT_GRAPH_COLORS, DEFAULT_FONT_FAMILY } from '../../context/SettingsContext';
import { GraphColorPalette } from '../../types';
import { api } from '../../services/api';
import {
  AlertSoundMode,
  VoiceGender,
  ClassifiedVoice,
  getClassifiedVoices,
  speakAlertMessage,
  playMisplacedAlarm,
} from '../../utils/alertAudio';

const THEME_COLOR_PRESETS = [
  { name: 'Orange', hex: '#ff5500' },
  { name: 'Royal Blue', hex: '#2563eb' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Indigo', hex: '#4f46e5' },
  { name: 'Crimson', hex: '#dc2626' },
  { name: 'Teal', hex: '#0d9488' },
  { name: 'Purple', hex: '#7c3aed' },
  { name: 'Amber', hex: '#d97706' },
  { name: 'Rose', hex: '#e11d48' },
  { name: 'Slate', hex: '#1e293b' },
];

const FONT_THEMES = [
  { label: 'Inter (Modern Sans)', value: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif" },
  { label: 'Plus Jakarta Sans', value: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif" },
  { label: 'Poppins (Geometric)', value: "'Poppins', 'Inter', system-ui, sans-serif" },
  { label: 'Roboto (Clean UI)', value: "'Roboto', 'Inter', system-ui, sans-serif" },
  { label: 'Open Sans', value: "'Open Sans', 'Inter', system-ui, sans-serif" },
  { label: 'Lato', value: "'Lato', 'Inter', system-ui, sans-serif" },
  { label: 'Montserrat', value: "'Montserrat', 'Inter', system-ui, sans-serif" },
  { label: 'Nunito', value: "'Nunito', 'Inter', system-ui, sans-serif" },
  { label: 'DM Sans', value: "'DM Sans', 'Inter', system-ui, sans-serif" },
  { label: 'Manrope', value: "'Manrope', 'Inter', system-ui, sans-serif" },
  { label: 'Outfit', value: "'Outfit', 'Inter', system-ui, sans-serif" },
  { label: 'Work Sans', value: "'Work Sans', 'Inter', system-ui, sans-serif" },
  { label: 'Space Grotesk', value: "'Space Grotesk', 'Inter', system-ui, sans-serif" },
  { label: 'IBM Plex Sans', value: "'IBM Plex Sans', 'Inter', system-ui, sans-serif" },
  { label: 'Source Sans 3', value: "'Source Sans 3', 'Inter', system-ui, sans-serif" },
  { label: 'JetBrains Mono (Technical)', value: "'JetBrains Mono', monospace" },
  { label: 'Segoe UI (Windows)', value: "'Segoe UI', system-ui, -apple-system, sans-serif" },
  { label: 'Arial / Helvetica', value: "Arial, Helvetica, sans-serif" },
  { label: 'Georgia (Serif)', value: "Georgia, 'Times New Roman', serif" },
  { label: 'System Default', value: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif" },
];

const GRAPH_COLOR_PRESETS: { id: string; label: string; colors: GraphColorPalette }[] = [
  {
    id: 'classic',
    label: 'Default Orange',
    colors: {
      expected: '#ff5500',
      observed: '#f59e0b',
      in_place: '#0fbc5f',
      misplaced: '#dc2626',
      missing: '#f59e0b',
      ambiguous: '#ff5500',
      unread: '#94a3b8',
    },
  },
  {
    id: 'ocean',
    label: 'Ocean & Cyan',
    colors: {
      expected: '#1e40af',
      observed: '#0891b2',
      in_place: '#059669',
      misplaced: '#dc2626',
      missing: '#d97706',
      ambiguous: '#7c3aed',
      unread: '#64748b',
    },
  },
  {
    id: 'contrast',
    label: 'High Contrast',
    colors: {
      expected: '#1d4ed8',
      observed: '#0f172a',
      in_place: '#16a34a',
      misplaced: '#e11d48',
      missing: '#ea580c',
      ambiguous: '#9333ea',
      unread: '#6b7280',
    },
  },
  {
    id: 'forest',
    label: 'Forest & Gold',
    colors: {
      expected: '#0f766e',
      observed: '#eab308',
      in_place: '#22c55e',
      misplaced: '#b91c1c',
      missing: '#f97316',
      ambiguous: '#6366f1',
      unread: '#9ca3af',
    },
  },
  {
    id: 'neon',
    label: 'Vibrant Studio',
    colors: {
      expected: '#6366f1',
      observed: '#06b6d4',
      in_place: '#10b981',
      misplaced: '#f43f5e',
      missing: '#f59e0b',
      ambiguous: '#ec4899',
      unread: '#94a3b8',
    },
  },
];

const GRAPH_COLOR_FIELDS: { key: keyof GraphColorPalette; label: string }[] = [
  { key: 'expected', label: 'Expected' },
  { key: 'observed', label: 'Observed' },
  { key: 'in_place', label: 'Detected & In Place' },
  { key: 'misplaced', label: 'Misplaced' },
  { key: 'missing', label: 'Missing' },
  { key: 'ambiguous', label: 'Ambiguous' },
  { key: 'unread', label: 'Unread' },
];

interface SettingsPageProps {
  onRefreshData?: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onRefreshData }) => {
  const { settings, updateSettings, resetToDefaults } = useAppSettings();

  // Local Form State
  const [gatewayHost, setGatewayHost] = useState(settings.gatewayHost || '');
  const [latestEndpoint, setLatestEndpoint] = useState(settings.gatewayLatestEndpoint || '');
  const [historyEndpoint, setHistoryEndpoint] = useState(settings.gatewayHistoryEndpoint || '');
  const [apiHost, setApiHost] = useState(settings.apiHost || '');
  const [wsHost, setWsHost] = useState(settings.wsHost || '');
  const [pollingIntervalMs, setPollingIntervalMs] = useState(
    settings.pollingIntervalMs || 5000
  );

  // Company & Brand Settings
  const [brandName, setBrandName] = useState(settings.brandName);
  const [brandSubtitle, setBrandSubtitle] = useState(settings.brandSubtitle);
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [facilityCode, setFacilityCode] = useState(settings.facilityCode);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [themeColor, setThemeColor] = useState(settings.themeColor || '#ff5500');
  const [fontFamily, setFontFamily] = useState(settings.fontFamily || DEFAULT_FONT_FAMILY);
  const [graphPreset, setGraphPreset] = useState(settings.graphPreset || 'classic');
  const [graphColors, setGraphColors] = useState<GraphColorPalette>(
    settings.graphColors || DEFAULT_GRAPH_COLORS
  );
  const [alertSoundMode, setAlertSoundMode] = useState<AlertSoundMode>(
    settings.alertSoundMode || 'alarm'
  );
  const [alertVoiceGender, setAlertVoiceGender] = useState<VoiceGender>(
    settings.alertVoiceGender || 'female'
  );
  const [alertVoiceName, setAlertVoiceName] = useState<string>(settings.alertVoiceName || '');
  const [voiceCriticalEnabled, setVoiceCriticalEnabled] = useState<boolean>(settings.voiceCriticalEnabled !== false);
  const [voiceWarningEnabled, setVoiceWarningEnabled] = useState<boolean>(settings.voiceWarningEnabled !== false);
  const [voiceNormalEnabled, setVoiceNormalEnabled] = useState<boolean>(Boolean(settings.voiceNormalEnabled));
  const [voiceRepeatControlled, setVoiceRepeatControlled] = useState<boolean>(settings.voiceRepeatControlled !== false);
  const [voiceRepeatSeconds, setVoiceRepeatSeconds] = useState<number>(settings.voiceRepeatSeconds ?? 12);
  const [copiedVoiceMsg, setCopiedVoiceMsg] = useState<boolean>(false);
  const [availableVoices, setAvailableVoices] = useState<ClassifiedVoice[]>([]);

  useEffect(() => {
    const loadVoices = () => {
      setAvailableVoices(getClassifiedVoices());
    };
    loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
      const handleThemeColorChange = (nextHex: string) => {
        setThemeColor(nextHex);
        updateSettings({ themeColor: nextHex });
        api.updateSettingsCategory('branding', {
          category: 'branding',
          admin_user: settings.currentUser?.name || 'Admin',
          value: {
            company_name: companyName.trim(),
            brand_name: brandName.trim(),
            brand_subtitle: brandSubtitle.trim(),
            facility_code: facilityCode.trim(),
            logo_data_url: logoUrl,
            gateway_host: gatewayHost.trim(),
            gateway_latest_endpoint: latestEndpoint.trim(),
            gateway_history_endpoint: historyEndpoint.trim(),
            polling_interval_ms: Number(pollingIntervalMs) || 5000,
            theme_color: nextHex,
            font_family: fontFamily,
            graph_preset: graphPreset,
            graph_colors: graphColors,
            alert_sound_mode: alertSoundMode,
            alert_voice_gender: alertVoiceGender,
            alert_voice_name: alertVoiceName,
            voice_critical_enabled: voiceCriticalEnabled,
            voice_warning_enabled: voiceWarningEnabled,
            voice_normal_enabled: voiceNormalEnabled,
            voice_repeat_controlled: voiceRepeatControlled,
          }
        }).catch(() => { });
      };

      return () => window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    }
  }, []);

  // Hardware Parameters
  const [readerSerial, setReaderSerial] = useState('');
  const [rssiThreshold, setRssiThreshold] = useState('-68.0');
  const [noiseFloor, setNoiseFloor] = useState('-85.0');
  const [abstainBandLow, setAbstainBandLow] = useState('0.45');
  const [abstainBandHigh, setAbstainBandHigh] = useState('0.75');

  // State & Diagnostic Feedback
  const [testingGateway, setTestingGateway] = useState(false);
  const [gatewayProbeResult, setGatewayProbeResult] = useState<{
    success: boolean;
    latencyMs?: number;
    statusText?: string;
    itemCount?: number;
    message?: string;
  } | null>(null);

  const [testingBackend, setTestingBackend] = useState(false);
  const [backendProbeResult, setBackendProbeResult] = useState<{
    success: boolean;
    latencyMs?: number;
    database?: string;
    auditValid?: boolean;
    message?: string;
  } | null>(null);

  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const [purgeDays, setPurgeDays] = useState<number>(7);
  const [purging, setPurging] = useState(false);
  const [purgeResult, setPurgeResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    setGatewayHost(settings.gatewayHost || '');
    setLatestEndpoint(settings.gatewayLatestEndpoint || '');
    setHistoryEndpoint(settings.gatewayHistoryEndpoint || '');
    setApiHost(settings.apiHost || '');
    setWsHost(settings.wsHost || '');
    setPollingIntervalMs(settings.pollingIntervalMs || 5000);
    setBrandName(settings.brandName);
    setBrandSubtitle(settings.brandSubtitle);
    setCompanyName(settings.companyName);
    setFacilityCode(settings.facilityCode);
    setLogoUrl(settings.logoUrl || '');
    setThemeColor(settings.themeColor || '#ff5500');
    setFontFamily(settings.fontFamily || DEFAULT_FONT_FAMILY);
    setGraphPreset(settings.graphPreset || 'classic');
    setGraphColors(settings.graphColors || DEFAULT_GRAPH_COLORS);
    setAlertSoundMode(settings.alertSoundMode || 'alarm');
    setAlertVoiceGender(settings.alertVoiceGender || 'female');
    setAlertVoiceName(settings.alertVoiceName || '');
    setVoiceCriticalEnabled(settings.voiceCriticalEnabled !== false);
    setVoiceWarningEnabled(settings.voiceWarningEnabled !== false);
    setVoiceNormalEnabled(Boolean(settings.voiceNormalEnabled));
    setVoiceRepeatControlled(settings.voiceRepeatControlled !== false);
    setVoiceRepeatSeconds(settings.voiceRepeatSeconds ?? 12);
  }, [settings]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxDim = 160;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const resized = canvas.toDataURL('image/png');
          setLogoUrl(resized);
          updateSettings({ logoUrl: resized });
        } else {
          setLogoUrl(result);
          updateSettings({ logoUrl: result });
        }
      };
      img.onerror = () => {
        setLogoUrl(result);
        updateSettings({ logoUrl: result });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleTestGateway = async () => {
    setTestingGateway(true);
    setGatewayProbeResult(null);
    const targetUrl = `${gatewayHost.replace(/\/+$/, '')}${latestEndpoint}`;
    const t0 = performance.now();
    try {
      const res = await fetch(targetUrl);
      const latency = Math.round(performance.now() - t0);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      const count = Array.isArray(data) ? data.length : (data.items?.length || 1);
      setGatewayProbeResult({
        success: true,
        latencyMs: latency,
        statusText: `HTTP ${res.status} OK`,
        itemCount: count,
        message: `Successfully connected to live UHF gateway feed (${count} telemetry records returned).`
      });
    } catch (err: any) {
      const latency = Math.round(performance.now() - t0);
      setGatewayProbeResult({
        success: false,
        latencyMs: latency,
        message: err.message || 'Failed to reach gateway endpoint. Check host URL and network cors/connectivity.'
      });
    } finally {
      setTestingGateway(false);
    }
  };

  const handleTestBackend = async () => {
    setTestingBackend(true);
    setBackendProbeResult(null);
    try {
      const result = await api.testConnection(apiHost || undefined);
      const diag = await api.getHealthDiagnostic();
      setBackendProbeResult({
        success: true,
        latencyMs: result.latencyMs,
        database: diag.database,
        auditValid: diag.audit_chain?.is_valid,
        message: `Backend API is healthy (DB: ${diag.database}, Audit Chain: ${diag.audit_chain?.is_valid ? 'Verified' : 'Unverified'}).`
      });
    } catch (err: any) {
      setBackendProbeResult({
        success: false,
        message: err.message || 'Backend connection failed.'
      });
    } finally {
      setTestingBackend(false);
    }
  };

  const handlePurgeDatabase = async () => {
    setPurging(true);
    setPurgeResult(null);
    try {
      const res = await api.purgeDatabase(purgeDays, settings.currentUser?.name || 'admin');
      setPurgeResult({
        success: true,
        message: `Deleted ${res.total_deleted ?? 0} database records older than ${purgeDays} ${purgeDays === 1 ? 'day' : 'days'} and synced in real time.`,
      });
      onRefreshData?.();
    } catch (err: any) {
      setPurgeResult({
        success: false,
        message: err?.message || 'Failed to delete old database records.',
      });
    } finally {
      setPurging(false);
    }
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveSuccess(false);
    try {
      updateSettings({
        gatewayHost: gatewayHost.trim(),
        gatewayLatestEndpoint: latestEndpoint.trim(),
        gatewayHistoryEndpoint: historyEndpoint.trim(),
        apiHost: apiHost.trim(),
        wsHost: wsHost.trim(),
        pollingIntervalMs: Number(pollingIntervalMs) || 5000,
        brandName: brandName.trim(),
        brandSubtitle: brandSubtitle.trim(),
        companyName: companyName.trim(),
        facilityCode: facilityCode.trim(),
        logoUrl,
        themeColor,
        fontFamily,
        graphPreset,
        graphColors,
        alertSoundMode,
        alertVoiceGender,
        alertVoiceName,
        voiceCriticalEnabled,
        voiceWarningEnabled,
        voiceNormalEnabled,
        voiceRepeatControlled,
        voiceRepeatSeconds: Math.max(3, Number(voiceRepeatSeconds) || 12),
      });

      // Persist branding & gateway config to database
      await Promise.allSettled([
        api.updateSettingsCategory('branding', {
          category: 'branding',
          value: {
            company_name: companyName.trim(),
            brand_name: brandName.trim(),
            brand_subtitle: brandSubtitle.trim(),
            facility_code: facilityCode.trim(),
            logo_data_url: logoUrl,
            gateway_host: gatewayHost.trim(),
            gateway_latest_endpoint: latestEndpoint.trim(),
            gateway_history_endpoint: historyEndpoint.trim(),
            polling_interval_ms: Number(pollingIntervalMs) || 5000,
            theme_color: themeColor,
            font_family: fontFamily,
            graph_preset: graphPreset,
            graph_colors: graphColors,
            alert_sound_mode: alertSoundMode,
            alert_voice_gender: alertVoiceGender,
            alert_voice_name: alertVoiceName,
            voice_critical_enabled: voiceCriticalEnabled,
            voice_warning_enabled: voiceWarningEnabled,
            voice_normal_enabled: voiceNormalEnabled,
            voice_repeat_controlled: voiceRepeatControlled,
            voice_repeat_seconds: Math.max(3, Number(voiceRepeatSeconds) || 12),
          },
          admin_user: settings.currentUser?.name || 'admin'
        }),
        api.updateSystemSettings({
          facility_name: companyName.trim(),
          facility_code: facilityCode.trim(),
          rssi_threshold: parseFloat(rssiThreshold),
          noise_floor: parseFloat(noiseFloor),
          reader_serial: readerSerial.trim()
        })
      ]);

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
      onRefreshData?.();
    } catch (err) {
      console.error('Failed to persist settings:', err);
      // Still update local context
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } finally {
      setSaving(false);
    }
  };

  const handleThemeColorChange = (nextHex: string) => {
    setThemeColor(nextHex);
    updateSettings({ themeColor: nextHex });
    api.updateSettingsCategory('branding', {
      category: 'branding',
      admin_user: settings.currentUser?.name || 'Admin',
      value: {
        company_name: companyName.trim(),
        brand_name: brandName.trim(),
        brand_subtitle: brandSubtitle.trim(),
        facility_code: facilityCode.trim(),
        logo_data_url: logoUrl,
        gateway_host: gatewayHost.trim(),
        gateway_latest_endpoint: latestEndpoint.trim(),
        gateway_history_endpoint: historyEndpoint.trim(),
        polling_interval_ms: Number(pollingIntervalMs) || 5000,
        theme_color: nextHex,
        font_family: fontFamily,
        graph_preset: graphPreset,
        graph_colors: graphColors,
        alert_sound_mode: alertSoundMode,
        alert_voice_gender: alertVoiceGender,
        alert_voice_name: alertVoiceName,
        voice_critical_enabled: voiceCriticalEnabled,
        voice_warning_enabled: voiceWarningEnabled,
        voice_normal_enabled: voiceNormalEnabled,
        voice_repeat_controlled: voiceRepeatControlled,
      }
    }).catch(() => { });
  };

  return (
    <div className="space-y-6 text-xs text-slate-800 pb-12">
      {/* Top Banner */}
      <div className="work-panel p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Configuration</h2>
              <p className="text-slate-500 text-xs mt-0.5">
                Save the RFID connection and facility settings for this workspace.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetToDefaults}
            className="action-secondary"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving}
            className="action-primary"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </div>

      {saveSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl flex items-center space-x-2.5 animate-in fade-in duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-semibold">Configuration saved successfully and updated in persistent cache!</span>
        </div>
      )}

      {/* Main Grid: 2 Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* Left Column: API & Gateway Configuration (7 Cols) */}
        <div className="min-w-0 lg:col-span-7 space-y-6">

          {/* Section 1: Aperture Gateway Connection Card */}
          <div className="work-panel p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <Globe className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-sm text-slate-900">RFID Connection</h3>
              </div>
            </div>

            <p className="text-slate-500 text-xs">
              Direct connection parameters for the physical RFID device.
            </p>

            <div className="space-y-4">
              <div>
                <label htmlFor="settings-gateway-host" className="block font-semibold text-slate-700 mb-1">
                  RFID Host URL <span className="text-rose-500">*</span>
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    id="settings-gateway-host"
                    value={gatewayHost}
                    onChange={(e) => setGatewayHost(e.target.value)}
                    placeholder="https://gateway.apertureventurestudio.com"
                    className="min-w-0 flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-[var(--utility)] transition"
                  />
                  <button
                    type="button"
                    onClick={handleTestGateway}
                    disabled={testingGateway}
                    className="flex items-center space-x-1.5 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl font-semibold transition shrink-0"
                  >
                    <Activity className={`w-3.5 h-3.5 ${testingGateway ? 'animate-spin' : ''}`} />
                    <span>{testingGateway ? 'Testing...' : 'Test Feed'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="settings-latest-endpoint" className="block font-semibold text-slate-700 mb-1">Latest Telemetry Endpoint</label>
                  <input
                    type="text"
                    id="settings-latest-endpoint"
                    value={latestEndpoint}
                    onChange={(e) => setLatestEndpoint(e.target.value)}
                    placeholder="/api/v1/gateway/uhfrfid/telemetry/latest"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:border-[var(--utility)] transition"
                  />
                </div>
                <div>
                  <label htmlFor="settings-history-endpoint" className="block font-semibold text-slate-700 mb-1">History Telemetry Endpoint</label>
                  <input
                    type="text"
                    id="settings-history-endpoint"
                    value={historyEndpoint}
                    onChange={(e) => setHistoryEndpoint(e.target.value)}
                    placeholder="/api/v1/gateway/uhfrfid/telemetry/history"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:border-[var(--utility)] transition"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="settings-polling-interval-ms" className="block font-semibold text-slate-700 mb-1">Polling Frequency (Milliseconds)</label>
                <div className="flex items-center space-x-3">
                  <input
                    type="number"
                    min="1000"
                    step="500"
                    id="settings-polling-interval-ms"
                    value={pollingIntervalMs}
                    onChange={(e) => setPollingIntervalMs(parseInt(e.target.value) || 5000)}
                    className="w-40 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-[var(--utility)] transition"
                  />
                  <span className="text-slate-500 text-[13px]">
                    Current: <strong>{(pollingIntervalMs / 1000).toFixed(1)} seconds</strong> (Recommended: 3000ms – 8000ms)
                  </span>
                </div>
              </div>
            </div>

            {/* Gateway Probe Result Box */}
            {gatewayProbeResult && (
              <div className={`p-4 rounded-xl border space-y-1.5 transition animate-in fade-in duration-200 ${gatewayProbeResult.success
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                : 'bg-rose-50/80 border-rose-200 text-rose-950'
                }`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 font-bold text-xs">
                    {gatewayProbeResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                    )}
                    <span>{gatewayProbeResult.success ? 'Gateway Reachable & Operational' : 'Gateway Connection Failed'}</span>
                  </div>
                  {gatewayProbeResult.latencyMs !== undefined && (
                    <span className="font-mono text-[12px] bg-white px-2 py-0.5 rounded border border-emerald-200 font-bold text-emerald-700">
                      {gatewayProbeResult.latencyMs}ms RTT
                    </span>
                  )}
                </div>
                <p className="text-[13px] opacity-80">{gatewayProbeResult.message}</p>
              </div>
            )}
          </div>

          {/* Section 5B: Theme, Font & Graph Color Combinations */}
          <div className="work-panel p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <Palette className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-sm text-slate-900">Theme, Font &amp; Graph Colors</h3>
              </div>
              <span className="text-[13px] font-mono text-slate-500">{themeColor.toUpperCase()}</span>
            </div>

            {/* App Theme Color Swatches + Custom Color Picker */}
            <div className="space-y-2">
              <label className="block font-semibold text-slate-700">App Theme Color</label>
              <div className="flex flex-wrap items-center gap-2">
                {THEME_COLOR_PRESETS.map((preset) => {
                  const active = themeColor.toLowerCase() === preset.hex.toLowerCase();
                  const handleThemeColorChange = (nextHex: string) => {
                    setThemeColor(nextHex);
                    updateSettings({ themeColor: nextHex });
                    api.updateSettingsCategory('branding', {
                      category: 'branding',
                      admin_user: settings.currentUser?.name || 'Admin',
                      value: {
                        company_name: companyName.trim(),
                        brand_name: brandName.trim(),
                        brand_subtitle: brandSubtitle.trim(),
                        facility_code: facilityCode.trim(),
                        logo_data_url: logoUrl,
                        gateway_host: gatewayHost.trim(),
                        gateway_latest_endpoint: latestEndpoint.trim(),
                        gateway_history_endpoint: historyEndpoint.trim(),
                        polling_interval_ms: Number(pollingIntervalMs) || 5000,
                        theme_color: nextHex,
                        font_family: fontFamily,
                        graph_preset: graphPreset,
                        graph_colors: graphColors,
                        alert_sound_mode: alertSoundMode,
                        alert_voice_gender: alertVoiceGender,
                        alert_voice_name: alertVoiceName,
                        voice_critical_enabled: voiceCriticalEnabled,
                        voice_warning_enabled: voiceWarningEnabled,
                        voice_normal_enabled: voiceNormalEnabled,
                        voice_repeat_controlled: voiceRepeatControlled,
                      }
                    }).catch(() => { });
                  };

                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      title={preset.name}
                      onClick={() => handleThemeColorChange(preset.hex)}
                      className={`w-7 h-7 rounded-full border-2 transition cursor-pointer flex items-center justify-center ${active ? 'border-slate-900 scale-110 shadow-sm' : 'border-white shadow-xs hover:scale-105'
                        }`}
                      style={{ backgroundColor: preset.hex }}
                    >
                      {active && <span className="w-2 h-2 rounded-full bg-white" />}
                    </button>
                  );
                })}

                <label className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-100 transition">
                  <input
                    type="color"
                    aria-label="Custom app theme color"
                    value={themeColor}
                    onChange={(e) => handleThemeColorChange(e.target.value)}
                    className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                  />
                  <span className="text-[13px] font-semibold text-slate-700">Custom</span>
                </label>
              </div>
            </div>

            {/* Unified Font Theme */}
            <div className="space-y-1.5">
              <label htmlFor="settings-font-theme" className="flex items-center space-x-1.5 font-semibold text-slate-700">
                <Type className="w-3.5 h-3.5 text-slate-400" />
                <span>Unified Font Theme (All Pages)</span>
              </label>
              <select
                id="settings-font-theme"
                value={fontFamily}
                onChange={(e) => {
                  setFontFamily(e.target.value);
                  updateSettings({ fontFamily: e.target.value });
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
              >
                {FONT_THEMES.map((f) => (
                  <option key={f.label} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
                ))}
              </select>
              <p className="text-[13px] text-slate-500 px-1" style={{ fontFamily }}>
                Preview: AIoT Warehouse | 57 EPC Tags | 14:00 – Current
              </p>
            </div>

            {/* Graph Color Combinations */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label className="block font-semibold text-slate-700">Graph Color Combinations</label>
                <span className="text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                  {graphPreset === 'custom' ? 'Custom Palette' : GRAPH_COLOR_PRESETS.find((p) => p.id === graphPreset)?.label || 'Custom'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {GRAPH_COLOR_PRESETS.map((preset) => {
                  const selected = graphPreset === preset.id;
                  const handleThemeColorChange = (nextHex: string) => {
                    setThemeColor(nextHex);
                    updateSettings({ themeColor: nextHex });
                    api.updateSettingsCategory('branding', {
                      category: 'branding',
                      admin_user: settings.currentUser?.name || 'Admin',
                      value: {
                        company_name: companyName.trim(),
                        brand_name: brandName.trim(),
                        brand_subtitle: brandSubtitle.trim(),
                        facility_code: facilityCode.trim(),
                        logo_data_url: logoUrl,
                        gateway_host: gatewayHost.trim(),
                        gateway_latest_endpoint: latestEndpoint.trim(),
                        gateway_history_endpoint: historyEndpoint.trim(),
                        polling_interval_ms: Number(pollingIntervalMs) || 5000,
                        theme_color: nextHex,
                        font_family: fontFamily,
                        graph_preset: graphPreset,
                        graph_colors: graphColors,
                        alert_sound_mode: alertSoundMode,
                        alert_voice_gender: alertVoiceGender,
                        alert_voice_name: alertVoiceName,
                        voice_critical_enabled: voiceCriticalEnabled,
                        voice_warning_enabled: voiceWarningEnabled,
                        voice_normal_enabled: voiceNormalEnabled,
                        voice_repeat_controlled: voiceRepeatControlled,
                      }
                    }).catch(() => { });
                  };

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setGraphPreset(preset.id);
                        setGraphColors(preset.colors);
                        updateSettings({ graphPreset: preset.id, graphColors: preset.colors });
                      }}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border text-left transition cursor-pointer ${selected
                        ? 'bg-blue-50 border-blue-500 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                    >
                      <span className="text-[13px] font-semibold">{preset.label}</span>
                      <span className="flex items-center space-x-1">
                        {[preset.colors.expected, preset.colors.observed, preset.colors.in_place, preset.colors.misplaced, preset.colors.ambiguous].map((c, idx) => (
                          <span key={idx} className="w-2.5 h-2.5 rounded-full border border-white/60" style={{ backgroundColor: c }} />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Individual Graph Series Color Pickers */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {GRAPH_COLOR_FIELDS.map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex items-center justify-between px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-100 transition"
                  >
                    <span className="text-[13px] font-medium text-slate-700">{label}</span>
                    <input
                      type="color"
                      aria-label={`${label} graph color`}
                      value={graphColors[key]}
                      onChange={(e) => {
                        const updated = { ...graphColors, [key]: e.target.value };
                        setGraphPreset('custom');
                        setGraphColors(updated);
                        updateSettings({ graphPreset: 'custom', graphColors: updated });
                      }}
                      className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Alert Sound & Voice Alerts */}
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label className="flex items-center space-x-1.5 font-semibold text-slate-700">
                  <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>Alert Sound &amp; Voice (Misplaced / Missing)</span>
                </label>
                <span className="text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                  {alertSoundMode === 'both' ? 'Alarm + Voice' : alertSoundMode}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'alarm', label: 'Alarm Tone' },
                  { id: 'voice', label: 'Voice Speak' },
                  { id: 'both', label: 'Alarm + Voice' },
                ] as { id: AlertSoundMode; label: string }[]).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setAlertSoundMode(opt.id);
                      updateSettings({ alertSoundMode: opt.id });
                    }}
                    className={`px-3 py-2 rounded-xl border text-[13px] font-semibold transition cursor-pointer ${alertSoundMode === opt.id
                      ? 'bg-blue-50 border-blue-500 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {(alertSoundMode === 'voice' || alertSoundMode === 'both') && (
                <div className="space-y-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-slate-600 mr-1">Voice Type:</span>
                    {([
                      { id: 'female', label: 'Female Voice' },
                      { id: 'male', label: 'Male Voice' },
                      { id: 'auto', label: 'Auto' },
                    ] as { id: VoiceGender; label: string }[]).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setAlertVoiceGender(g.id);
                          setAlertVoiceName('');
                          updateSettings({ alertVoiceGender: g.id, alertVoiceName: '' });
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[13px] font-semibold transition cursor-pointer ${alertVoiceGender === g.id && !alertVoiceName
                          ? 'bg-blue-50 border-blue-500 text-slate-900'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label htmlFor="settings-alert-voice" className="block text-[13px] font-semibold text-slate-700 mb-1">
                      Select Voice ({availableVoices.length} available)
                    </label>
                    <select
                      id="settings-alert-voice"
                      value={alertVoiceName}
                      onChange={(e) => {
                        setAlertVoiceName(e.target.value);
                        updateSettings({ alertVoiceName: e.target.value });
                      }}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-blue-500"
                    >
                      <option value="">Auto-match ({alertVoiceGender} voice)</option>
                      {availableVoices.map((v) => (
                        <option key={`${v.name}-${v.lang}`} value={v.name}>
                          {v.name} ({v.lang}){v.gender !== 'neutral' ? ` — ${v.gender}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* AI Voice Severity & Repeat Controls */}
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !voiceCriticalEnabled;
                        setVoiceCriticalEnabled(next);
                        updateSettings({ voiceCriticalEnabled: next });
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between hover:bg-slate-50 transition cursor-pointer"
                    >
                      <span className="font-medium text-slate-700">Critical Alerts (Misplaced)</span>
                      <span className={`text-[12px] font-bold ${voiceCriticalEnabled ? 'text-rose-700' : 'text-slate-400'}`}>
                        {voiceCriticalEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !voiceWarningEnabled;
                        setVoiceWarningEnabled(next);
                        updateSettings({ voiceWarningEnabled: next });
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between hover:bg-slate-50 transition cursor-pointer"
                    >
                      <span className="font-medium text-slate-700">Warning Alerts (Missing)</span>
                      <span className={`text-[12px] font-bold ${voiceWarningEnabled ? 'text-amber-700' : 'text-slate-400'}`}>
                        {voiceWarningEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !voiceNormalEnabled;
                        setVoiceNormalEnabled(next);
                        updateSettings({ voiceNormalEnabled: next });
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between hover:bg-slate-50 transition cursor-pointer"
                    >
                      <span className="font-medium text-slate-700">Normal Updates (All Balanced)</span>
                      <span className={`text-[12px] font-bold ${voiceNormalEnabled ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {voiceNormalEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </button>
                    <div className="w-full px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-700">Repeat Notifications</span>
                      <div className="flex items-center gap-2">
                        {voiceRepeatControlled && (
                          <label className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                            <input
                              type="number"
                              min={3}
                              max={300}
                              step={1}
                              aria-label="Repeat notifications interval in seconds"
                              value={voiceRepeatSeconds}
                              onChange={(e) => {
                                const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                                setVoiceRepeatSeconds(val);
                                updateSettings({ voiceRepeatSeconds: val });
                              }}
                              className="w-14 bg-transparent text-center text-[13px] font-bold text-slate-900 focus:outline-none tabular-nums"
                              style={{ minHeight: '26px' }}
                            />
                            <span className="text-[12px] font-semibold text-slate-500">sec</span>
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const next = !voiceRepeatControlled;
                            setVoiceRepeatControlled(next);
                            updateSettings({ voiceRepeatControlled: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[12px] font-bold transition cursor-pointer ${voiceRepeatControlled
                            ? 'bg-blue-50 border-blue-200 text-blue-700'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                            }`}
                        >
                          {voiceRepeatControlled ? `Controlled (${voiceRepeatSeconds}s)` : 'Off'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                    <span className="block text-[12px] font-semibold text-slate-500 mb-0.5">Example AI Voice Output</span>
                    <p className="text-[12px] text-slate-800 leading-relaxed">
                      &ldquo;Attention! Three misplaced products detected on Shelf B. Please inspect Shelf B.&rdquo;
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        speakAlertMessage(
                          'Attention! Three misplaced products detected on Shelf B. Please inspect Shelf B.',
                          {
                            gender: alertVoiceGender,
                            voiceName: alertVoiceName,
                          }
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[13px] font-semibold text-slate-700 cursor-pointer transition"
                    >
                      Test Voice Notification
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        speakAlertMessage(
                          'Inventory discrepancy detected. Shelf A has four expected products that have not been detected.',
                          {
                            gender: alertVoiceGender,
                            voiceName: alertVoiceName,
                          }
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[13px] font-semibold text-slate-700 cursor-pointer transition"
                    >
                      Test Missing Alert
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          'Attention! Three misplaced products detected on Shelf B. Please inspect Shelf B.'
                        );
                        setCopiedVoiceMsg(true);
                        window.setTimeout(() => setCopiedVoiceMsg(false), 1800);
                      }}
                      className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[13px] font-semibold text-slate-700 cursor-pointer transition"
                    >
                      {copiedVoiceMsg ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedVoiceMsg ? 'Copied' : 'Copy Test Message'}</span>
                    </button>
                    {alertSoundMode === 'both' && (
                      <button
                        type="button"
                        onClick={() => playMisplacedAlarm()}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[13px] font-semibold text-slate-700 cursor-pointer transition"
                      >
                        Test Alarm
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

        </div>

        {/* Right Column: Facility Defaults & Session (5 Cols) */}
        <div className="min-w-0 lg:col-span-5 space-y-6">

          {/* Section 4: Company & Brand Profile */}
          <div className="work-panel p-6 space-y-4">
            <div className="flex items-center space-x-2.5 pb-3 border-b border-slate-100">
              <Building2 className="w-4 h-4 text-blue-600" />
              <h3 className="font-bold text-sm text-slate-900">Company Branding</h3>
            </div>

            {/* Logo Upload */}
            <div className="flex items-center justify-between gap-4 p-3 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="flex items-center space-x-3">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Company Logo"
                    className="w-11 h-11 rounded-xl object-cover border border-slate-300 bg-white"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-[#ff650f]/10 border border-blue-200 flex items-center justify-center text-blue-600">
                    <Radio className="w-5 h-5" />
                  </div>
                )}
                <div>
                  <span className="font-semibold text-slate-800 block">Company Logo</span>
                  <span className="text-[13px] text-slate-500">Shown in side menu top &amp; PDF reports</span>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <label className="flex items-center space-x-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-[13px] font-semibold cursor-pointer transition">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoUrl('');
                      updateSettings({ logoUrl: '' });
                    }}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                    title="Remove Logo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="settings-company-name" className="block font-semibold text-slate-700 mb-1">Company Name</label>
                <input
                  type="text"
                  id="settings-company-name"
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value);
                    updateSettings({ companyName: e.target.value });
                  }}
                  placeholder="Enter company name"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[var(--utility)]"
                />
              </div>

              <div>
                <label htmlFor="settings-brand-name" className="block font-semibold text-slate-700 mb-1">Brand Name</label>
                <input
                  type="text"
                  id="settings-brand-name"
                  value={brandName}
                  onChange={(e) => {
                    setBrandName(e.target.value);
                    updateSettings({ brandName: e.target.value });
                  }}
                  placeholder="Enter brand name"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[var(--utility)]"
                />
              </div>

              <div>
                <label htmlFor="settings-brand-subtitle" className="block font-semibold text-slate-700 mb-1">Brand Subtitle</label>
                <input
                  type="text"
                  id="settings-brand-subtitle"
                  value={brandSubtitle}
                  onChange={(e) => {
                    setBrandSubtitle(e.target.value);
                    updateSettings({ brandSubtitle: e.target.value });
                  }}
                  placeholder="e.g. UHF RFID • AI • Reconciliation"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[var(--utility)]"
                />
              </div>
            </div>
          </div>

          {/* Section 5: Database Cleanup & Retention (Administrator Only) */}
          {(settings.currentUser?.role || '').toLowerCase().includes('admin') && (
            <div className="work-panel retention-panel p-6 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center space-x-2.5">
                  <Database className="w-4 h-4 text-rose-600" />
                  <h3 className="font-bold text-sm text-slate-900">Data Retention</h3>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[12px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  ADMIN ONLY
                </span>
              </div>

              <p className="text-slate-500 text-[13px]">
                Delete historical telemetry, audit logs, movements, and resolved exceptions older than the selected number of days.
              </p>

              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label htmlFor="settings-purge-days" className="block font-semibold text-slate-700 mb-1">Delete Data Older Than</label>
                  <select
                    id="settings-purge-days"
                    value={purgeDays}
                    onChange={(e) => setPurgeDays(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-rose-500"
                  >
                    {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                      <option key={d} value={d}>
                        {d} {d === 1 ? 'Day' : 'Days'}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handlePurgeDatabase}
                  disabled={purging}
                  className="flex items-center space-x-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{purging ? 'Deleting…' : 'Delete Old Data'}</span>
                </button>
              </div>

              {purgeResult && (
                <div
                  className={`p-3 rounded-xl border text-[13px] font-medium ${purgeResult.success
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                >
                  {purgeResult.message}
                </div>
              )}
            </div>
          )}

          {/* Section 6: Current User Credentials */}
          <div className="work-panel p-6 space-y-3">
            <div className="flex items-center space-x-2.5 pb-2 border-b border-slate-100">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-sm text-slate-900">Signed-In Operator</h3>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{settings.currentUser.name}</span>
                <span className="px-2 py-0.5 rounded-full text-[12px] font-bold bg-blue-100 text-blue-800">
                  {settings.currentUser.role}
                </span>
              </div>
              <span className="text-[13px] text-slate-500 font-mono block">{settings.currentUser.email}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href="/docs"
                target="_blank"
                rel="noreferrer"
                className="action-secondary flex-1 text-xs"
              >
                <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
                <span>API Docs</span>
              </a>
              <a
                href="/api/v1/system/health"
                target="_blank"
                rel="noreferrer"
                className="action-secondary flex-1 text-xs"
              >
                <Activity className="w-3.5 h-3.5 text-emerald-600" />
                <span>Health Check</span>
              </a>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
};
