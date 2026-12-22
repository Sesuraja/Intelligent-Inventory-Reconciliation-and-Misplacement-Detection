import React, { useEffect, useRef, useState } from 'react';
import {
  Menu, Warehouse, Boxes, Radio, AlertTriangle, History, BarChart3, Settings, Users,
  Building2,
  Bell,
  Volume2,
  VolumeX,
  EyeOff,
  HelpCircle,
  Siren,
  ArrowRight,
  PanelLeftOpen,
  Bot,
  Mic
} from 'lucide-react';
import { NavigationTab } from '../../types';
import { useAppSettings } from '../../context/SettingsContext';
import { ProfileModal } from './ProfileModal';

interface HeaderProps {
  currentTab: NavigationTab;
  onOpenMobileMenu: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onOpenSettings: () => void;
  isLiveConnected: boolean;
  readerOnline: boolean;
  accuracyPercentage?: number;
  onRefresh?: () => void;
  misplacedCount?: number;
  missingCount?: number;
  ambiguousCount?: number;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  onNavigateExceptions?: (filter?: string) => void;
  voiceControlActive?: boolean;
  onToggleVoiceControl?: () => void;
}

const pages: Record<NavigationTab, [string, string, React.ComponentType<{ size?: number; className?: string }>]> = {
  dashboard: ['Dashboard', '', Warehouse],
  inventory: ['Inventory', '', Boxes],
  wms: ['WMS Operations', 'Manage master stock and authorised movements.', Boxes],
  monitoring: ['Live Monitoring', '', Radio],
  exceptions: ['AI Exceptions', '', AlertTriangle],
  assistant: ['AI Assistant', '', Bot],
  history: ['History', '', History],
  reports: ['Reports', '', BarChart3],
  settings: ['Settings', '', Settings],
  users: ['User & Roles', '', Users],
};

export function PageHeading({ tab }: { tab: NavigationTab }) {
  const [title, description, Icon] = pages[tab];
  return (
    <section className="relative mb-5 overflow-hidden rounded-[20px] border border-[var(--peach)] bg-[var(--action)] text-white shadow-sm">
      <img
        src="/warehouse-login-hero.jpg?v=3"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover object-center opacity-35 sm:w-2/3"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--action)] via-[var(--action)]/95 to-[var(--utility-light)]/35"
      />
      <div className="relative z-10 flex items-center gap-3.5 px-4 py-3.5 sm:gap-4 sm:px-7 sm:py-5">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-xs sm:size-11 sm:rounded-2xl">
          <Icon size={20} className="text-white" />
        </div>
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold tracking-tight text-white sm:text-[25px]">{title}</h1>
          {description && <p className="mt-0.5 text-[13px] text-white/95 sm:text-sm line-clamp-2">{description}</p>}
        </div>
      </div>
    </section>
  );
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onOpenMobileMenu,
  isSidebarCollapsed = false,
  onToggleSidebar,
  onOpenSettings,
  isLiveConnected,
  readerOnline = true,
  accuracyPercentage,
  onRefresh,
  misplacedCount = 0,
  missingCount = 0,
  ambiguousCount = 0,
  soundEnabled = true,
  onToggleSound,
  onNavigateExceptions,
  voiceControlActive = false,
  onToggleVoiceControl
}) => {
  const { settings } = useAppSettings();
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showAlertsMenu, setShowAlertsMenu] = useState(false);
  const totalAlerts = misplacedCount + missingCount + ambiguousCount;

  const bell = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!showAlertsMenu) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setShowAlertsMenu(false); bell.current?.focus(); }
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !bell.current?.parentElement?.contains(event.target)) setShowAlertsMenu(false);
    };
    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('keydown', dismiss); document.removeEventListener('pointerdown', outside); };
  }, [showAlertsMenu]);

  return (
    <header className="topbar sticky top-0 z-30">
      <div className="px-3 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <button onClick={onOpenMobileMenu} aria-controls="workspace-navigation" title="Open navigation" className="grid place-items-center xl:hidden"><Menu size={19} /></button>
          {isSidebarCollapsed && onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-controls="workspace-navigation"
              aria-expanded={false}
              title="Show navigation menu"
              aria-label="Show navigation menu"
              className="hidden xl:grid place-items-center w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition cursor-pointer shrink-0"
            >
              <PanelLeftOpen size={18} />
            </button>
          )}
          <span className="hidden min-[540px]:block truncate font-semibold text-[var(--ink)]">{currentTab === 'dashboard' ? 'Dashboard' : pages[currentTab][0]}</span>
        </div>

        {/* Right: Telemetry Badges & Quick Action Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2.5">

          {/* Professional Header Warning / Blinking Alarm Link (Misplaced / Active Exceptions) */}
          {onNavigateExceptions && totalAlerts > 0 && (
            <button
              type="button"
              onClick={() => onNavigateExceptions(misplacedCount > 0 ? 'MISPLACED' : undefined)}
              title={
                misplacedCount > 0
                  ? `${misplacedCount} misplaced tag(s) detected — click to inspect`
                  : `${totalAlerts} active exception warning(s) — click to inspect`
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold transition cursor-pointer ${misplacedCount > 0
                  ? 'misplaced-alarm-pill text-rose-700 border-rose-500'
                  : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                }`}
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${misplacedCount > 0 ? 'bg-rose-500' : 'bg-amber-400'}`} />
                <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${misplacedCount > 0 ? 'bg-rose-600' : 'bg-amber-500'}`} />
              </span>
              {misplacedCount > 0 ? (
                <Siren className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
              )}
              <span className="whitespace-nowrap">
                {misplacedCount > 0
                  ? `${misplacedCount} Misplaced`
                  : `${totalAlerts} Warning${totalAlerts === 1 ? '' : 's'}`}
              </span>
              {misplacedCount > 0 && (
                <ArrowRight className="hidden sm:inline w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          )}

          {/* Live WebSocket & Reader/Gateway Status Pill */}
          <div role="status" className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-slate-50 border border-slate-200 text-xs">
            <span
              className={`w-2 h-2 rounded-full ${isLiveConnected && readerOnline ? 'bg-[var(--online)]' : 'bg-rose-500'
                }`}
            />
            <span className="hidden sm:inline whitespace-nowrap font-medium text-slate-700 text-xs">
              {!isLiveConnected ? 'Stream offline' : !readerOnline ? 'Reader offline' : 'Live stream'}
            </span>
          </div>

          {/* Global Voice Control Mode Toggle */}
          {onToggleVoiceControl && (
            <button
              type="button"
              aria-pressed={voiceControlActive}
              onClick={onToggleVoiceControl}
              title={voiceControlActive ? 'Close Voice Control Mode' : 'Open Voice Control Mode (Navigate & Check All Pages)'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-semibold transition cursor-pointer ${
                voiceControlActive
                  ? 'bg-[var(--action)] text-white border-[var(--action)]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-[var(--brand-tint)] hover:text-[var(--action)] hover:border-[var(--peach)]'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Voice Control</span>
            </button>
          )}

          {/* Sound Alert Chime Toggle */}
          {onToggleSound && (
            <button
              type="button"
              aria-pressed={soundEnabled}
              onClick={onToggleSound}
              title={soundEnabled ? 'Mute Anomaly Alert Sound' : 'Enable Anomaly Alert Sound'}
              className={`p-2 rounded-full border transition cursor-pointer ${soundEnabled
                  ? 'bg-[var(--brand-tint)] text-[var(--action)] border-[var(--peach)] hover:opacity-90'
                  : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-700 hover:bg-slate-100'
                }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          )}

          {/* Anomaly Notification Bell */}
          {onNavigateExceptions && <div className="relative">
            <button
              type="button"
              onClick={() => setShowAlertsMenu((v) => !v)}
              ref={bell}
              aria-expanded={showAlertsMenu}
              aria-label="Active anomaly notifications"
              title="Active Anomaly Notifications"
              className={`relative p-2 rounded-full border transition cursor-pointer ${totalAlerts > 0
                  ? 'bg-[var(--brand-tint)] text-[var(--action)] border-[var(--peach)] hover:opacity-90'
                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-800'
                }`}
            >
              <Bell className="w-4 h-4" />
              {totalAlerts > 0 && (
                <span className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[12px] font-bold font-mono flex items-center justify-center shadow-xs ${misplacedCount > 0 ? 'bg-rose-600' : 'bg-[var(--action)]'}`}>
                  {totalAlerts}
                </span>
              )}
            </button>

            {showAlertsMenu && (
              <div className="fixed right-3 top-14 sm:absolute sm:right-0 sm:top-auto mt-2 w-72 max-w-[calc(100vw-24px)] bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden text-xs">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-bold text-slate-800">Active Anomaly Alerts</span>
                  <span className="font-mono text-[13px] font-semibold text-slate-500">{totalAlerts} total</span>
                </div>
                <div className="divide-y divide-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAlertsMenu(false);
                      onNavigateExceptions?.('MISPLACED');
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-rose-50/80 transition text-left cursor-pointer"
                  >
                    <span className="flex items-center space-x-2 text-rose-700 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                      <span>Misplaced Tags</span>
                    </span>
                    <span className="font-mono font-bold text-rose-700">{misplacedCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAlertsMenu(false);
                      onNavigateExceptions?.('LIKELY_MISSING');
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-rose-50/60 transition text-left cursor-pointer"
                  >
                    <span className="flex items-center space-x-2 text-slate-700 font-medium">
                      <EyeOff className="w-3.5 h-3.5 text-rose-500" />
                      <span>Missing Tags</span>
                    </span>
                    <span className="font-mono font-bold text-rose-700">{missingCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAlertsMenu(false);
                      onNavigateExceptions?.('AMBIGUOUS');
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-amber-50/60 transition text-left cursor-pointer"
                  >
                    <span className="flex items-center space-x-2 text-slate-700 font-medium">
                      <HelpCircle className="w-3.5 h-3.5 text-amber-500" />
                      <span>Ambiguous Overlap</span>
                    </span>
                    <span className="font-mono font-bold text-amber-700">{ambiguousCount}</span>
                  </button>
                </div>
                <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAlertsMenu(false);
                      onNavigateExceptions?.();
                    }}
                    className="text-[13px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    Open AI Exceptions →
                  </button>
                </div>
              </div>
            )}
          </div>}

          {/* Dynamic Facility & Active User Profile Button */}
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="flex items-center space-x-2 px-3 py-1.5 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs cursor-pointer transition"
            title="Open Operator Profile (Edit Name, Password & Photo)"
          >
            {settings.currentUser.avatarUrl ? (
              <img
                src={settings.currentUser.avatarUrl}
                alt={settings.currentUser.name}
                className="w-5 h-5 rounded-full object-cover border border-slate-300"
              />
            ) : (
              <Building2 className="w-3.5 h-3.5 text-blue-600" />
            )}
            <span className="hidden sm:block font-semibold text-slate-700">{settings.currentUser.name || 'Operator'}</span>
          </button>

        </div>

      </div>

      <ProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
      />
    </header>
  );
};
