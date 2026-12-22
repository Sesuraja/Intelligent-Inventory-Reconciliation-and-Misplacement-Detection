import React, { useState, useEffect, useRef } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { Header, PageHeading } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { SettingsModal } from './components/layout/SettingsModal';
import { VoiceControlOverlay } from './components/layout/VoiceControlOverlay';
import { SettingsPage } from './components/settings/SettingsPage';
import { UserRolesView } from './components/supporting/UserRolesView';
import { DashboardTab } from './components/dashboard/DashboardTab';
import { InventoryTab } from './components/inventory/InventoryTab';
import { LiveMonitoringTab } from './components/monitoring/LiveMonitoringTab';
import { AIExceptionsTab } from './components/exceptions/AIExceptionsTab';
import { AIWarehouseAssistantTab } from './components/assistant/AIWarehouseAssistantTab';
import { HistoryTab } from './components/history/HistoryTab';
import { ReportsTab } from './components/reports/ReportsTab';
import { LoginPage } from './components/auth/LoginPage';
import { useAppSettings } from './context/SettingsContext';
import { useConfirm } from './context/ConfirmContext';
import {
  NavigationTab,
  SubPageId,
  DashboardSummary,
  ReaderItem,
  AntennaItem,
  ShelfItem,
  AIModelItem,
  RFIDEvent
} from './types';
import { api, subscribeRealtimeSync } from './services/api';
import { WifiOff, AlertTriangle, X, ArrowRight } from 'lucide-react';
import {
  getAudioContext,
  triggerAlertSound,
} from './utils/alertAudio';

const pathToTab = (pathname: string): NavigationTab => {
  const clean = pathname.replace(/^\/+/, '').split('/')[0].toLowerCase();
  if (clean === 'wms' || clean === 'wms-portal') return 'inventory';
  if (clean === 'inventory') return 'inventory';
  if (clean === 'monitoring' || clean === 'live' || clean === 'live-monitoring') return 'monitoring';
  if (clean === 'exceptions' || clean === 'ai-exceptions') return 'exceptions';
  if (clean === 'assistant' || clean === 'ai-assistant') return 'assistant';
  if (clean === 'history') return 'history';
  if (clean === 'reports' || clean === 'audit') return 'reports';
  if (clean === 'users' || clean === 'roles') return 'users';
  if (clean === 'settings') return 'settings';
  return 'dashboard';
};

const tabToTitle: Record<NavigationTab, string> = {
  dashboard: 'Warehouse Dashboard | Intelligent Inventory Reconciliation & Misplacement Detection',
  wms: 'WMS Operations Console | Intelligent Inventory Reconciliation',
  inventory: 'Inventory & Shelf Stock Records | Intelligent Inventory Reconciliation',
  monitoring: 'Live UHF RFID Monitoring & Antenna Port Matrix | Intelligent Inventory Reconciliation',
  exceptions: 'AI Discrepancy & Root Cause Analysis | Intelligent Inventory Reconciliation',
  assistant: 'AI Assistant | Intelligent Inventory Reconciliation',
  history: 'System & Inventory History | Intelligent Inventory Reconciliation',
  reports: 'Inventory Audit & AI Performance Reports | Intelligent Inventory Reconciliation',
  users: 'User Roles & Access Control | Intelligent Inventory Reconciliation',
  settings: 'System Configuration & Settings | Intelligent Inventory Reconciliation',
};

export function App() {
  const { isAuthenticated } = useAppSettings();

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return <AuthenticatedApp />;
}

function AuthenticatedApp() {
  const { settings, hasModuleAccess } = useAppSettings();
  const { confirm, notify } = useConfirm();

  const [currentTab, setCurrentTab] = useState<NavigationTab>(() => {
    if (typeof window !== 'undefined') {
      return pathToTab(window.location.pathname);
    }
    return 'dashboard';
  });
  const DEFAULT_SUBPAGE: Partial<Record<NavigationTab, SubPageId>> = {
    dashboard: 'dashboard-home',
    inventory: 'inventory-products',
    monitoring: 'monitoring-3d',
    exceptions: 'exceptions-discrepancies',
    reports: 'reports-reconciliation',
  };
  const [currentSubPage, setCurrentSubPage] = useState<SubPageId>(() => {
    const initial = typeof window !== 'undefined' ? pathToTab(window.location.pathname) : 'dashboard';
    return DEFAULT_SUBPAGE[initial] || 'dashboard-home';
  });
  const [navNonce, setNavNonce] = useState(0);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryError, setSummaryError] = useState(false);
  const [summaryTime, setSummaryTime] = useState<Date | null>(null);
  const receiveSummary = (value: DashboardSummary) => {
    setSummary(value);
    setSummaryError(false);
    setSummaryTime(new Date());
  };
  const [readers, setReaders] = useState<ReaderItem[]>([]);
  const [antennas, setAntennas] = useState<AntennaItem[]>([]);
  const [shelves, setShelves] = useState<ShelfItem[]>([]);
  const [models, setModels] = useState<AIModelItem[]>([]);
  const [liveEvents, setLiveEvents] = useState<RFIDEvent[]>([]);
  const [isLiveConnected, setIsLiveConnected] = useState<boolean>(false);
  const [exceptionsFilter, setExceptionsFilter] = useState<string | undefined>(undefined);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [voiceControlActive, setVoiceControlActive] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('app_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('app_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('app_alert_sound');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [anomalyToast, setAnomalyToast] = useState<{ misplaced: number; missing: number; ambiguous: number } | null>(null);
  const [toastPos, setToastPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = localStorage.getItem('app_toast_pos');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const toastDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const toastBoxRef = useRef<HTMLDivElement | null>(null);
  const prevAnomalyRef = useRef<{ misplaced: number; missing: number; ambiguous: number } | null>(null);

  useEffect(() => {
    if (!anomalyToast) return;
    const timer = window.setTimeout(() => {
      setAnomalyToast(null);
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [anomalyToast]);

  const handleToastPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const box = toastBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    toastDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };
    const onMove = (ev: PointerEvent) => {
      if (!toastDragRef.current || !toastBoxRef.current) return;
      const dx = ev.clientX - toastDragRef.current.startX;
      const dy = ev.clientY - toastDragRef.current.startY;
      const maxX = Math.max(8, window.innerWidth - toastBoxRef.current.offsetWidth - 8);
      const maxY = Math.max(8, window.innerHeight - toastBoxRef.current.offsetHeight - 8);
      const nextPos = {
        x: Math.min(maxX, Math.max(8, toastDragRef.current.origX + dx)),
        y: Math.min(maxY, Math.max(8, toastDragRef.current.origY + dy)),
      };
      setToastPos(nextPos);
    };
    const onUp = () => {
      toastDragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setToastPos((curr) => {
        if (curr) {
          try {
            localStorage.setItem('app_toast_pos', JSON.stringify(curr));
          } catch {}
        }
        return curr;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('app_alert_sound', String(next));
      } catch {}
      if (next) {
        getAudioContext();
        triggerAlertSound({
          mode: settings.alertSoundMode || 'alarm',
          misplacedCount,
          missingCount,
          ambiguousCount,
          accuracyPercentage: accuracyPct,
          shelfDistribution: summary?.shelf_distribution,
          voiceGender: settings.alertVoiceGender || 'female',
          voiceName: settings.alertVoiceName || '',
          criticalEnabled: settings.voiceCriticalEnabled !== false,
          warningEnabled: settings.voiceWarningEnabled !== false,
          normalEnabled: Boolean(settings.voiceNormalEnabled),
        });
      }
      return next;
    });
  };

  useEffect(() => {
    const unlock = () => {
      getAudioContext();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef<boolean>(false);
  const wsReconnectTimerRef = useRef<number | null>(null);
  const eventBufferRef = useRef<RFIDEvent[]>([]);
  const flushTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (settings.currentUser?.token) {
      loadBaseData();
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        initWebSocket();
      }
    }
  }, [settings.currentUser?.token]);

  useEffect(() => {
    loadBaseData();
    initWebSocket();

    const initialTab = pathToTab(window.location.pathname);
    setCurrentTab(initialTab);
    document.title = tabToTitle[initialTab] || tabToTitle.dashboard;

    const handlePopState = () => {
      const tab = pathToTab(window.location.pathname);
      setCurrentTab(tab);
      document.title = tabToTitle[tab] || tabToTitle.dashboard;
    };

    window.addEventListener('popstate', handlePopState);

    // Periodic real-time synchronization every 5 seconds for telemetry, antennas, readers, shelves & KPIs
    const interval = setInterval(() => {
      refreshRealtimeData();
    }, 5000);

    // Instant cross-tab sync when updates happen in Basic WMS (/wms-portal)
    const unsubscribeSync = subscribeRealtimeSync(() => {
      refreshRealtimeData();
    });

    return () => {
      window.removeEventListener('popstate', handlePopState);
      clearInterval(interval);
      unsubscribeSync();
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
      }
      if (wsReconnectTimerRef.current) {
        clearTimeout(wsReconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  const loadBaseData = async () => {
    try {
      // 1. Fetch KPI summary immediately for instantaneous dashboard render
      const sum = await api.getDashboardSummary();
      receiveSummary(sum);
      if (sum.recent_events && sum.recent_events.length > 0) {
        setLiveEvents(sum.recent_events);
      } else {
        try {
          const events = await api.getRFIDEvents(50);
          if (events && events.length > 0) {
            setLiveEvents(events);
          }
        } catch (e) {
          console.warn('Initial events fetch notice:', e);
        }
      }

      // 2. Fetch auxiliary config concurrently in background
      const [rdsRes, antsRes, shsRes] = await Promise.allSettled([
        api.getReaders(),
        api.getAntennas(),
        api.getShelves()
      ]);
      if (rdsRes.status === 'fulfilled') setReaders(rdsRes.value || []);
      if (antsRes.status === 'fulfilled') setAntennas(antsRes.value || []);
      if (shsRes.status === 'fulfilled') setShelves(shsRes.value || []);
    } catch (err) {
      console.error('Error loading warehouse data:', err);
    }
  };

  const refreshRealtimeData = async () => {
    const token =
      settings.currentUser?.token ||
      (typeof window !== 'undefined' ? localStorage.getItem('app_auth_token') : null);
    if (!token) return;

    try {
      // HTTP polling fallback when WebSocket stream is unavailable (e.g. cPanel Passenger WSGI)
      if (!wsConnectedRef.current) {
        await api.syncGateway().catch(() => null);
      }

      const [sumRes, antsRes, rdsRes, shsRes, eventsRes] = await Promise.allSettled([
        api.getDashboardSummary(),
        api.getAntennas(),
        api.getReaders(),
        api.getShelves(),
        api.getRFIDEvents(50)
      ]);
      if (sumRes.status === 'fulfilled') {
        receiveSummary(sumRes.value);
        setIsLiveConnected(true);
      } else {
        setSummaryError(true);
        if (!wsConnectedRef.current) {
          setIsLiveConnected(false);
        }
      }
      if (antsRes.status === 'fulfilled') setAntennas(antsRes.value || []);
      if (rdsRes.status === 'fulfilled') setReaders(rdsRes.value || []);
      if (shsRes.status === 'fulfilled') setShelves(shsRes.value || []);
      if (eventsRes.status === 'fulfilled' && eventsRes.value && eventsRes.value.length > 0) {
        setLiveEvents(eventsRes.value);
      }
    } catch (err) {
      console.error('Error refreshing realtime data:', err);
      if (!wsConnectedRef.current) {
        setIsLiveConnected(false);
      }
    }
  };

  const loadSummary = async () => {
    try {
      // Fast polling hits summary endpoint
      const sum = await api.getDashboardSummary();
      receiveSummary(sum);
    } catch (err) {
      console.error('Error refreshing summary:', err);
    }
  };

  const handleDeleteAntenna = async (id: number) => {
    const ok = await confirm({
      title: 'Remove Antenna',
      message: 'Are you sure you want to remove this antenna?',
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteAntenna(id);
      refreshRealtimeData();
    } catch (err: any) {
      await notify({ title: 'Remove Failed', message: `Error removing antenna: ${err.message}`, tone: 'danger' });
    }
  };

  const handleOpenSettings = async () => {
    handleNavigateTab('settings');
  };

  const initWebSocket = () => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token =
      settings.currentUser?.token ||
      (typeof window !== 'undefined' ? localStorage.getItem('app_auth_token') : null);
    if (!token) return;
    const wsUrl = `${protocol}//${window.location.host}/ws/rfid-events?token=${encodeURIComponent(token)}`;

    try {
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        wsConnectedRef.current = true;
        setIsLiveConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === 'RFID_OBSERVATIONS' && payload.events) {
            // Buffer events and throttle root state updates to max once per 600ms
            eventBufferRef.current = [...payload.events, ...eventBufferRef.current].slice(0, 50);
            if (!flushTimerRef.current) {
              flushTimerRef.current = window.setTimeout(() => {
                setLiveEvents([...eventBufferRef.current]);
                flushTimerRef.current = null;
              }, 600);
            }
          }
        } catch (e) {
          console.error('Error parsing WS message:', e);
        }
      };

      socket.onclose = () => {
        wsConnectedRef.current = false;
        if (wsReconnectTimerRef.current) {
          clearTimeout(wsReconnectTimerRef.current);
        }
        wsReconnectTimerRef.current = window.setTimeout(initWebSocket, 30000);
      };

      socket.onerror = () => {
        wsConnectedRef.current = false;
      };
    } catch (err) {
      console.error('WebSocket connection error:', err);
    }
  };

  const handleNavigateTab = (tab: NavigationTab, subPageId?: SubPageId, filter?: string) => {
    if (filter) {
      setExceptionsFilter(filter);
    } else {
      setExceptionsFilter(undefined);
    }
    setCurrentTab(tab);
    setCurrentSubPage(subPageId || DEFAULT_SUBPAGE[tab] || 'dashboard-home');
    if (!subPageId) {
      setNavNonce((n) => n + 1);
    }
    const targetPath = tab === 'dashboard' ? '/' : `/${tab}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab, subPageId }, '', targetPath);
    }
    document.title = tabToTitle[tab] || tabToTitle.dashboard;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRetrainModel = async (id: number) => {
    try {
      await api.retrainModel(id);
      const mods = await api.getAIModels();
      setModels(mods);
    } catch (err: any) {
      await notify({ title: 'Retrain Failed', message: `Retraining failed: ${err.message}`, tone: 'danger' });
    }
  };

  const readerOnline = summary?.kpis ? summary.kpis.readers_online > 0 : true;
  const misplacedCount = summary?.kpis?.misplaced || 0;
  const missingCount = summary?.kpis?.likely_missing || 0;
  const ambiguousCount = summary?.kpis?.ambiguous || 0;
  const openExceptions = summary?.kpis ? (misplacedCount + missingCount + summary.kpis.possible_unread + ambiguousCount) : 0;
  const accuracyPct = summary?.kpis && summary.kpis.total_tags > 0 ? summary.kpis.accuracy_percentage : 0;

  useEffect(() => {
    if (!summary?.kpis) return;
    const prev = prevAnomalyRef.current;
    const increased =
      !prev
        ? (misplacedCount + missingCount + ambiguousCount) > 0
        : misplacedCount > prev.misplaced || missingCount > prev.missing || ambiguousCount > prev.ambiguous;

    if (increased) {
      setAnomalyToast({ misplaced: misplacedCount, missing: missingCount, ambiguous: ambiguousCount });
      if (soundEnabled) {
        triggerAlertSound({
          mode: settings.alertSoundMode || 'alarm',
          misplacedCount,
          missingCount,
          ambiguousCount,
          accuracyPercentage: accuracyPct,
          shelfDistribution: summary?.shelf_distribution,
          voiceGender: settings.alertVoiceGender || 'female',
          voiceName: settings.alertVoiceName || '',
          criticalEnabled: settings.voiceCriticalEnabled !== false,
          warningEnabled: settings.voiceWarningEnabled !== false,
          normalEnabled: Boolean(settings.voiceNormalEnabled),
        });
      }
    } else if (misplacedCount === 0 && missingCount === 0 && ambiguousCount === 0) {
      setAnomalyToast(null);
      if (soundEnabled && prev && (prev.misplaced > 0 || prev.missing > 0 || prev.ambiguous > 0) && settings.voiceNormalEnabled) {
        triggerAlertSound({
          mode: settings.alertSoundMode || 'alarm',
          misplacedCount: 0,
          missingCount: 0,
          ambiguousCount: 0,
          accuracyPercentage: accuracyPct,
          shelfDistribution: summary?.shelf_distribution,
          voiceGender: settings.alertVoiceGender || 'female',
          voiceName: settings.alertVoiceName || '',
          criticalEnabled: false,
          warningEnabled: false,
          normalEnabled: true,
        });
      }
    }
    prevAnomalyRef.current = { misplaced: misplacedCount, missing: missingCount, ambiguous: ambiguousCount };
  }, [
    misplacedCount,
    missingCount,
    ambiguousCount,
    accuracyPct,
    soundEnabled,
    summary?.kpis,
    summary?.shelf_distribution,
    settings.alertSoundMode,
    settings.alertVoiceGender,
    settings.alertVoiceName,
    settings.voiceCriticalEnabled,
    settings.voiceWarningEnabled,
    settings.voiceNormalEnabled,
  ]);

  // Repeat alarm/voice alert at a controlled interval while Critical (Misplaced) items remain active
  useEffect(() => {
    const repeatControlled = settings.voiceRepeatControlled !== false;
    const criticalEnabled = settings.voiceCriticalEnabled !== false;
    const repeatMs = Math.max(3, Number(settings.voiceRepeatSeconds) || 12) * 1000;
    if (!soundEnabled || !repeatControlled || !criticalEnabled || misplacedCount <= 0) return;
    const interval = window.setInterval(() => {
      triggerAlertSound({
        mode: settings.alertSoundMode || 'alarm',
        misplacedCount,
        missingCount: 0,
        ambiguousCount: 0,
        accuracyPercentage: accuracyPct,
        shelfDistribution: summary?.shelf_distribution,
        voiceGender: settings.alertVoiceGender || 'female',
        voiceName: settings.alertVoiceName || '',
        criticalEnabled: true,
        warningEnabled: false,
        normalEnabled: false,
      });
    }, repeatMs);
    return () => window.clearInterval(interval);
  }, [
    soundEnabled,
    misplacedCount,
    accuracyPct,
    summary?.shelf_distribution,
    settings.alertSoundMode,
    settings.alertVoiceGender,
    settings.alertVoiceName,
    settings.voiceRepeatControlled,
    settings.voiceRepeatSeconds,
    settings.voiceCriticalEnabled,
  ]);

  return (
    <div className="workspace flex font-sans antialiased">
      
      {/* Workspace navigation */}
      <Sidebar
        currentTab={currentTab}
        currentSubPage={currentSubPage}
        onSelectTab={handleNavigateTab}
        openExceptionsCount={openExceptions}
        readerOnline={readerOnline}
        onOpenSettings={handleOpenSettings}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={toggleSidebar}
      />

      {/* Main Content Area (Offset by sidebar width on lg screens) */}
      <div className={`workspace-body flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'is-sidebar-hidden' : ''}`}>
        
        {/* Top Header */}
        <Header
          currentTab={currentTab}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={toggleSidebar}
          onOpenSettings={handleOpenSettings}
          isLiveConnected={isLiveConnected}
          readerOnline={readerOnline}
          accuracyPercentage={accuracyPct}
          onRefresh={loadSummary}
          misplacedCount={misplacedCount}
          missingCount={missingCount}
          ambiguousCount={ambiguousCount}
          soundEnabled={soundEnabled}
          onToggleSound={toggleSound}
          onNavigateExceptions={hasModuleAccess('exceptions') ? (filter) => handleNavigateTab('exceptions', 'exceptions-discrepancies', filter) : undefined}
          voiceControlActive={voiceControlActive}
          onToggleVoiceControl={() => setVoiceControlActive((v) => !v)}
        />

        {/* Reader Outage Warning Banner if Offline */}
        {!readerOnline && (
          <div className="bg-rose-50 border-b border-rose-200 px-6 py-2.5 flex items-center justify-between text-xs text-rose-800">
            <div className="flex items-center space-x-2">
              <WifiOff className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>
                <strong>Fixed Reader Outage Active (READER_01):</strong> RF scanning suspended. Missing tag exceptions temporarily held in unread state per warehouse policy.
              </span>
            </div>
            <button
              onClick={() => handleNavigateTab('inventory', 'inventory-readers')}
              className="font-bold underline text-rose-700 hover:text-rose-900"
            >
              Hardware Console
            </button>
          </div>
        )}

        {/* Tab Content Page */}
        <main className="workspace-main">
          <PageHeading tab={currentTab} />
          {currentTab === 'dashboard' && summaryError && <div role="status" className="tone-warn mb-4 rounded-xl px-4 py-3 text-sm">
            {summaryTime ? 'Inventory update unavailable. Last updated ' + summaryTime.toLocaleTimeString() + '.' : 'Inventory data is unavailable.'}
            <button onClick={loadSummary} className="ml-2 font-semibold underline">Retry</button>
          </div>}
          {currentTab === 'dashboard' && (summary || !summaryError) && (
            <DashboardTab
              summary={summary}
              onNavigateTab={(tab, filter) => handleNavigateTab(tab, undefined, filter)}
            />
          )}

          {currentTab === 'inventory' && (
            <InventoryTab
              key={`inventory-${navNonce}`}
              liveEvents={liveEvents}
              isLiveConnected={isLiveConnected}
              onRefreshData={refreshRealtimeData}
              onDeleteAntenna={handleDeleteAntenna}
              subPage={currentSubPage}
              onNavigateSubPage={(subId) => handleNavigateTab('inventory', subId as SubPageId)}
            />
          )}

          {currentTab === 'monitoring' && (
            <LiveMonitoringTab
              key={`monitoring-${navNonce}`}
              readers={readers}
              antennas={antennas}
              liveEvents={liveEvents}
              isLiveConnected={isLiveConnected}
              onRefreshData={refreshRealtimeData}
              onDeleteAntenna={handleDeleteAntenna}
              subPage={currentSubPage}
              onNavigateSubPage={(subId) => handleNavigateTab('monitoring', subId as SubPageId)}
            />
          )}

          {currentTab === 'exceptions' && (
            <AIExceptionsTab
              key={`exceptions-${navNonce}`}
              initialFilter={exceptionsFilter}
              shelves={shelves}
              onRefreshData={loadSummary}
              subPage={currentSubPage}
              onNavigateSubPage={(subId) => handleNavigateTab('exceptions', subId as SubPageId)}
            />
          )}

          {currentTab === 'assistant' && (
            <AIWarehouseAssistantTab key={`assistant-${navNonce}`} />
          )}

          {currentTab === 'history' && (
            <HistoryTab key={`history-${navNonce}`} />
          )}

          {currentTab === 'reports' && (
            <ReportsTab
              subPage={currentSubPage}
              onNavigateSubPage={(subId) => handleNavigateTab('reports', subId as SubPageId)}
            />
          )}

          {currentTab === 'users' && (
            <UserRolesView />
          )}

          {currentTab === 'settings' && (
            <SettingsPage onRefreshData={loadSummary} />
          )}
        </main>

        {/* Responsive Clean Footer */}
        <Footer />

        {/* Live Anomaly Notification Toast (Auto-hides in 10s, draggable anywhere) */}
        {hasModuleAccess('exceptions') && anomalyToast && (anomalyToast.misplaced > 0 || anomalyToast.missing > 0 || anomalyToast.ambiguous > 0) && (
          <div
            ref={toastBoxRef}
            onPointerDown={handleToastPointerDown}
            style={
              toastPos
                ? { left: `${toastPos.x}px`, top: `${toastPos.y}px`, right: 'auto', bottom: 'auto' }
                : undefined
            }
            title="Drag to move notification anywhere"
            className={`fixed z-40 max-w-sm w-[calc(100%-2rem)] bg-white border border-amber-300 rounded-2xl shadow-xl p-4 cursor-grab active:cursor-grabbing select-none animate-in fade-in slide-in-from-bottom-2 ${
              toastPos ? '' : 'bottom-4 right-4'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start space-x-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">Inventory Anomaly Detected</h4>
                  <p className="text-[13px] text-slate-600 mt-0.5">
                    {[
                      anomalyToast.misplaced > 0 ? `${anomalyToast.misplaced} Misplaced` : null,
                      anomalyToast.missing > 0 ? `${anomalyToast.missing} Missing` : null,
                      anomalyToast.ambiguous > 0 ? `${anomalyToast.ambiguous} Ambiguous` : null
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAnomalyToast(null);
                      handleNavigateTab('exceptions', 'exceptions-discrepancies');
                    }}
                    className="mt-2 inline-flex items-center space-x-1 text-[13px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    <span>Review Exceptions</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAnomalyToast(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

      </div>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        models={models}
        onRetrainModel={handleRetrainModel}
        readers={readers}
        antennas={antennas}
        shelves={shelves}
      />

      {/* Global Voice Control Overlay */}
      <VoiceControlOverlay
        isActive={voiceControlActive}
        currentTab={currentTab}
        onClose={() => setVoiceControlActive(false)}
        onNavigate={(tab, subPage) => handleNavigateTab(tab, subPage)}
      />

    </div>
  );
}

export default App;
