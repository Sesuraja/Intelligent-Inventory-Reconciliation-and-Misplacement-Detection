import React, { useState } from 'react';
import {
  Menu,
  Building2,
  RefreshCw,
  Boxes,
  ExternalLink,
  Bell,
  Volume2,
  VolumeX,
  AlertTriangle,
  EyeOff,
  HelpCircle
} from 'lucide-react';
import { NavigationTab } from '../../types';
import { useAppSettings } from '../../context/SettingsContext';
import { ProfileModal } from './ProfileModal';

interface HeaderProps {
  currentTab: NavigationTab;
  onOpenMobileMenu: () => void;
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
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onOpenMobileMenu,
  onOpenSettings,
  isLiveConnected,
  accuracyPercentage,
  onRefresh,
  misplacedCount = 0,
  missingCount = 0,
  ambiguousCount = 0,
  soundEnabled = true,
  onToggleSound,
  onNavigateExceptions
}) => {
  const { settings } = useAppSettings();
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showAlertsMenu, setShowAlertsMenu] = useState(false);
  const totalAlerts = misplacedCount + missingCount + ambiguousCount;

  const getTabTitle = () => {
    switch (currentTab) {
      case 'dashboard':
        return { title: 'Warehouse Intelligence Dashboard', desc: 'Real-time UHF RFID reconciliation, inventory accuracy and anomaly alerts' };
      case 'inventory':
        return { title: 'Inventory & WMS Master Records', desc: 'Tracked products, serialized EPC tags, shelf mappings and authorized movements' };
      case 'monitoring':
        return { title: 'Live RFID Hardware Monitoring', desc: '2-Port live antenna sweeps, raw UHF telemetry observations, signal meters and gateway status' };
      case 'exceptions':
        return { title: 'AI Discrepancy & Root-Cause Exceptions', desc: 'Automated misplacement detection, empirical evidence analysis and operator ground-truth audit' };
      case 'history':
        return { title: 'Real-Time System & Inventory History', desc: 'Unified chronological audit trail of reconciliation snapshots, movements, tag assignments and logs' };
      case 'reports':
        return { title: 'Inventory Audits, Demand & Cycle Counting', desc: 'Full reconciliation logs, accuracy trends, P1 demand forecasting and risk prioritizer' };
      case 'users':
        return { title: 'User Roles & Access Control', desc: 'Role-based access privileges, operator accounts and system security matrix' };
      case 'help':
        return { title: 'Help, Documentation & System Architecture', desc: 'Hardware setup guides, OpenAPI endpoints, LLRP protocols and troubleshooting' };
      case 'settings':
        return { title: 'System Configuration & Settings', desc: 'Tune RF power thresholds, model parameters and external WMS API integrations' };
      default:
        return { title: 'Warehouse Operations', desc: 'Intelligent Inventory Reconciliation' };
    }
  };

  const { title, desc } = getTabTitle();

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200/90 shadow-xs">
      <div className="px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
        
        {/* Left: Mobile Menu Toggle & Title */}
        <div className="flex items-center space-x-3">
          <button
            onClick={onOpenMobileMenu}
            className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 lg:hidden"
            title="Open Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight leading-tight">
                {title}
              </h1>
            </div>
            <p className="text-xs text-slate-500 hidden sm:block mt-0.5">{desc}</p>
          </div>
        </div>

        {/* Right: Telemetry Badges & Quick Action Controls */}
        <div className="flex items-center space-x-2 sm:space-x-3">

          {/* Live WebSocket Status Pill */}
          <div className="hidden md:flex items-center space-x-2 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200 text-xs">
            <span className={`w-2 h-2 rounded-full ${isLiveConnected ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
            <span className="font-semibold text-slate-700 font-mono text-[11px]">
              {isLiveConnected ? 'LIVE STREAM' : 'OFFLINE'}
            </span>
          </div>

          {/* Sound Alert Chime Toggle */}
          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              title={soundEnabled ? 'Mute Anomaly Alert Sound' : 'Enable Anomaly Alert Sound'}
              className={`p-2 rounded-lg border transition cursor-pointer ${
                soundEnabled
                  ? 'bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100'
                  : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          )}

          {/* Anomaly Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAlertsMenu((v) => !v)}
              title="Active Anomaly Notifications"
              className={`relative p-2 rounded-lg border transition cursor-pointer ${
                totalAlerts > 0
                  ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-800'
              }`}
            >
              <Bell className="w-4 h-4" />
              {totalAlerts > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono flex items-center justify-center shadow-xs">
                  {totalAlerts}
                </span>
              )}
            </button>

            {showAlertsMenu && (
              <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden text-xs">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-bold text-slate-800">Active Anomaly Alerts</span>
                  <span className="font-mono text-[11px] font-semibold text-slate-500">{totalAlerts} total</span>
                </div>
                <div className="divide-y divide-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAlertsMenu(false);
                      onNavigateExceptions?.('MISPLACED');
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-amber-50/60 transition text-left cursor-pointer"
                  >
                    <span className="flex items-center space-x-2 text-slate-700 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                      <span>Misplaced Tags</span>
                    </span>
                    <span className="font-mono font-bold text-amber-700">{misplacedCount}</span>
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
                    className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-purple-50/60 transition text-left cursor-pointer"
                  >
                    <span className="flex items-center space-x-2 text-slate-700 font-medium">
                      <HelpCircle className="w-3.5 h-3.5 text-purple-500" />
                      <span>Ambiguous Overlap</span>
                    </span>
                    <span className="font-mono font-bold text-purple-700">{ambiguousCount}</span>
                  </button>
                </div>
                <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAlertsMenu(false);
                      onNavigateExceptions?.();
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    Open AI Exceptions →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quick Refresh Button */}
          {onRefresh && (
            <button
              onClick={onRefresh}
              title="Refresh Data"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}

          {/* Dynamic Facility & Active User Profile Button */}
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="hidden lg:flex items-center space-x-2 px-3 py-1.5 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs cursor-pointer transition"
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
            <span className="font-semibold text-slate-700">{settings.currentUser.name || 'Operator'}</span>
          </button>

          {/* Open Basic WMS in New Tab */}
          <a
            href="/wms-portal"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            title="Open Basic WMS (Tag-to-Shelf & Box Assignment) in a new tab"
          >
            <Boxes className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Basic WMS</span>
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>

        </div>

      </div>

      <ProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
      />
    </header>
  );
};
