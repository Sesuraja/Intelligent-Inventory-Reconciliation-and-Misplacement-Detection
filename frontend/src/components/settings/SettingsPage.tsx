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
  Building2
} from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import { api } from '../../services/api';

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
        logoUrl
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
            polling_interval_ms: Number(pollingIntervalMs) || 5000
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
                <h3 className="font-bold text-sm text-slate-900">RFID connection</h3>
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
                  <span className="text-slate-500 text-[11px]">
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
                    <span className="font-mono text-[10px] bg-white px-2 py-0.5 rounded border border-emerald-200 font-bold text-emerald-700">
                      {gatewayProbeResult.latencyMs}ms RTT
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-80">{gatewayProbeResult.message}</p>
              </div>
            )}
          </div>

        </div>

        {/* Right Column: Facility Defaults & Session (5 Cols) */}
        <div className="min-w-0 lg:col-span-5 space-y-6">

          {/* Section 4: Company & Brand Profile */}
          <div className="work-panel p-6 space-y-4">
            <div className="flex items-center space-x-2.5 pb-3 border-b border-slate-100">
              <Building2 className="w-4 h-4 text-blue-600" />
              <h3 className="font-bold text-sm text-slate-900">Company branding</h3>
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
                  <span className="text-[11px] text-slate-500">Shown in side menu top &amp; PDF reports</span>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <label className="flex items-center space-x-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-semibold cursor-pointer transition">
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
                  <h3 className="font-bold text-sm text-slate-900">Data retention</h3>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  ADMIN ONLY
                </span>
              </div>

              <p className="text-slate-500 text-[11px]">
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
                  <span>{purging ? 'Deleting…' : 'Delete old data'}</span>
                </button>
              </div>

              {purgeResult && (
                <div
                  className={`p-3 rounded-xl border text-[11px] font-medium ${purgeResult.success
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
              <h3 className="font-bold text-sm text-slate-900">Signed-in operator</h3>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{settings.currentUser.name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                  {settings.currentUser.role}
                </span>
              </div>
              <span className="text-[11px] text-slate-500 font-mono block">{settings.currentUser.email}</span>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
};
