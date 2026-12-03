import React, { useState } from 'react';
import {
  Box,
  Brain,
  Crosshair,
  ClipboardCheck,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  MapPin,
  Cpu,
  Radio
} from 'lucide-react';
import { api } from '../../services/api';
import { useAppSettings } from '../../context/SettingsContext';

export const LoginPage: React.FC = () => {
  const { settings, setCurrentUser, refreshRbac } = useAppSettings();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotNotice, setForgotNotice] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    setError(null);
    setForgotNotice(false);
    try {
      const res = await api.login(email.trim(), password);
      const user = res.user || {};
      setCurrentUser({
        id: user.id || 0,
        name: user.name || email.trim(),
        email: user.email || email.trim(),
        role: user.role || 'Warehouse Operator',
        token: res.access_token || 'authenticated'
      });
      await refreshRbac();
    } catch (err: any) {
      setError(
        err?.message === 'Authentication failed'
          ? 'Invalid email or password.'
          : err?.message || 'Sign-in failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  const displayBrand = settings.companyName || settings.brandName || 'Warehouse AIoT';
  const displaySub = settings.brandSubtitle || 'Warehouse Intelligence';

  return (
    <div className="min-h-screen bg-white flex items-stretch font-sans antialiased overflow-hidden">
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 min-h-screen">
        {/* Left Photorealistic Warehouse Panel (Exact Split-Screen Design) */}
        <div
          className="lg:col-span-7 relative min-h-[380px] lg:min-h-screen flex flex-col justify-between p-6 sm:p-10 overflow-hidden bg-slate-900 bg-cover bg-center"
          style={{ backgroundImage: "url('/warehouse-login-hero.jpg')" }}
        >
          {/* Subtle Readability Tint */}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-900/20 to-slate-950/35 pointer-events-none" />

          {/* Curved Blue & White Sweep Divider into Right Panel */}
          <svg
            className="hidden lg:block absolute top-0 right-0 h-full w-28 text-white z-20 pointer-events-none"
            viewBox="0 0 120 1000"
            preserveAspectRatio="none"
          >
            <path d="M35,0 C115,300 115,700 35,1000 L120,1000 L120,0 Z" fill="currentColor" />
            <path d="M22,0 C102,300 102,700 22,1000" fill="none" stroke="#2563eb" strokeWidth="14" opacity="0.9" />
          </svg>

          {/* Top-Center Floating AI Misplacement Callout + Shelf Badges */}
          <div className="relative z-10 flex-1 flex flex-col justify-between lg:pr-16">
            <div className="flex justify-center pt-4 sm:pt-8">
              <div className="bg-slate-900/85 backdrop-blur-md border border-cyan-300/45 rounded-2xl px-5 py-3.5 shadow-2xl flex items-center space-x-4 max-w-sm">
                <div className="w-12 h-12 rounded-xl bg-blue-600/30 border border-cyan-400/60 flex flex-col items-center justify-center text-cyan-300 shrink-0">
                  <Cpu className="w-5 h-5" />
                  <span className="text-[9px] font-black tracking-wider mt-0.5">AI</span>
                </div>
                <div className="text-xs leading-snug text-white">
                  <div className="font-bold text-sm">Misplacement Detected</div>
                  <div className="font-mono text-cyan-300 font-bold text-xs mt-0.5">EPC001</div>
                  <div className="text-[11px] text-slate-200 mt-0.5">
                    Expected: <span className="text-amber-300 font-bold">Shelf A</span>
                    <span className="mx-1.5 text-slate-500">•</span>
                    Observed: <span className="text-rose-400 font-bold">Shelf B</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Shelf A & Shelf B Floating Pills Aligned Above Racks */}
            <div className="flex items-center justify-around my-auto py-8">
              <div className="inline-flex items-center space-x-2 bg-gradient-to-r from-blue-700/95 to-blue-500/95 backdrop-blur-xs border border-blue-300/50 rounded-xl px-4 py-1.5 shadow-xl">
                <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </span>
                <div className="leading-tight text-white">
                  <div className="text-xs font-bold">Shelf A</div>
                  <div className="text-[10px] text-blue-100 font-mono">(ANT-1)</div>
                </div>
              </div>

              <div className="relative flex flex-col items-center">
                <div className="inline-flex items-center space-x-2 bg-gradient-to-r from-blue-700/95 to-blue-500/95 backdrop-blur-xs border border-blue-300/50 rounded-xl px-4 py-1.5 shadow-xl">
                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </span>
                  <div className="leading-tight text-white">
                    <div className="text-xs font-bold">Shelf B</div>
                    <div className="text-[10px] text-blue-100 font-mono">(ANT-2)</div>
                  </div>
                </div>
                <span className="mt-4 inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-rose-600/90 border border-white/70 text-white text-[10px] font-mono font-bold shadow-lg animate-bounce">
                  <MapPin className="w-3 h-3" />
                  <span>EPC001</span>
                </span>
              </div>
            </div>

            {/* Bottom 4 Feature Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white/95 backdrop-blur-md text-slate-800 rounded-2xl p-3.5 shadow-2xl border border-white/70">
              <div className="flex flex-col items-center text-center space-y-1 px-2">
                <Box className="w-5 h-5 text-blue-600" />
                <span className="text-[11px] font-bold leading-tight">Real-time RFID Tracking</span>
              </div>
              <div className="flex flex-col items-center text-center space-y-1 px-2 border-l border-slate-200">
                <Brain className="w-5 h-5 text-blue-600" />
                <span className="text-[11px] font-bold leading-tight">AI Misplacement Detection</span>
              </div>
              <div className="flex flex-col items-center text-center space-y-1 px-2 sm:border-l border-slate-200">
                <Crosshair className="w-5 h-5 text-blue-600" />
                <span className="text-[11px] font-bold leading-tight">Location Estimation</span>
              </div>
              <div className="flex flex-col items-center text-center space-y-1 px-2 border-l border-slate-200">
                <ClipboardCheck className="w-5 h-5 text-blue-600" />
                <span className="text-[11px] font-bold leading-tight">Inventory Reconciliation</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Clean White Sign-In Panel */}
        <div className="lg:col-span-5 bg-white flex flex-col justify-center items-center p-6 sm:p-10 relative">
          {/* Subtle Bottom-Right Soft Blue Wave */}
          <div className="absolute bottom-0 right-0 w-72 h-40 bg-gradient-to-tl from-blue-100/80 via-blue-50/40 to-transparent rounded-tl-full pointer-events-none" />

          <div className="w-full max-w-md space-y-6 relative z-10">
            {/* Dynamic Company Logo & Title Header */}
            <div className="text-center space-y-2">
              <div className="inline-flex items-center justify-center space-x-3">
                {settings.logoUrl ? (
                  <img
                    src={settings.logoUrl}
                    alt={displayBrand}
                    className="w-11 h-11 rounded-xl object-cover border border-slate-200 shadow-xs"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center shadow-md shadow-blue-500/20">
                    <Radio className="w-6 h-6 text-white" />
                  </div>
                )}
                <div className="text-left">
                  <div className="text-xl font-extrabold text-slate-900 tracking-tight leading-none">
                    {displayBrand}
                  </div>
                  <div className="text-xs text-slate-500 font-medium mt-1">
                    {displaySub}
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  Intelligent Inventory Reconciliation
                </h1>
                <p className="text-xs text-slate-600 mt-1 font-medium">
                  AIoT System for Misplacement Detection
                </p>
              </div>
            </div>

            {/* Elevated White Sign-In Card */}
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xl shadow-slate-200/70 p-6 sm:p-7 space-y-5">
              <h2 className="text-base font-bold text-slate-900 text-center">
                Sign In to Your Account
              </h2>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {forgotNotice && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs">
                  Contact your Warehouse Administrator to reset your account password.
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email / Username"
                    className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-10 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center space-x-2 text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="font-medium">Remember me</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setForgotNotice((v) => !v)}
                    className="text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-600/25 transition cursor-pointer disabled:opacity-50"
                >
                  {loading ? 'Signing In...' : 'Sign In'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
