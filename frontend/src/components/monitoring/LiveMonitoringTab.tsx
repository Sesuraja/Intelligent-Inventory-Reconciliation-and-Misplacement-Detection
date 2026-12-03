import React, { useState, useEffect } from 'react';
import {
  Terminal,
  Bell,
  Box
} from 'lucide-react';
import { ReaderItem, AntennaItem, RFIDEvent, ShelfItem } from '../../types';
import { api } from '../../services/api';
import { EventStreamRawView } from './EventStreamRawView';
import { AlertsManagementView } from './AlertsManagementView';
import { Warehouse3DView } from './Warehouse3DView';

interface LiveMonitoringTabProps {
  readers: ReaderItem[];
  antennas: AntennaItem[];
  liveEvents: RFIDEvent[];
  isLiveConnected: boolean;
  onRefreshData: () => void;
  onDeleteAntenna?: (antennaId: number) => void;
  subPage?: string;
  onNavigateSubPage?: (subPageId: string) => void;
}

export const LiveMonitoringTab: React.FC<LiveMonitoringTabProps> = ({
  readers,
  antennas,
  liveEvents,
  isLiveConnected,
  subPage,
  onNavigateSubPage
}) => {
  const [shelves, setShelves] = useState<ShelfItem[]>([]);
  const [activeSubView, setActiveSubView] = useState<'3d' | 'stream' | 'alerts'>('3d');

  useEffect(() => {
    api.getShelves().then(setShelves).catch(console.error);
  }, []);

  useEffect(() => {
    if (subPage === 'monitoring-stream') setActiveSubView('stream');
    else if (subPage === 'monitoring-alerts') setActiveSubView('alerts');
    else if (subPage === 'monitoring-3d') setActiveSubView('3d');
  }, [subPage]);

  const handleSubNav = (view: '3d' | 'stream' | 'alerts', id: string) => {
    setActiveSubView(view);
    onNavigateSubPage?.(id);
  };

  return (
    <div className="space-y-6">
      
      {/* Dedicated Subnavigation Tabs */}
      <div className="bg-white border border-slate-200/90 p-3 rounded-2xl shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => handleSubNav('3d', 'monitoring-3d')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeSubView === '3d'
                ? 'bg-white text-cyan-900 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Box className="w-3.5 h-3.5 text-cyan-600" />
            <span>3D Warehouse</span>
          </button>

          <button
            onClick={() => handleSubNav('stream', 'monitoring-stream')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeSubView === 'stream'
                ? 'bg-white text-slate-900 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-slate-700" />
            <span>Event Stream (Raw)</span>
          </button>

          <button
            onClick={() => handleSubNav('alerts', 'monitoring-alerts')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeSubView === 'alerts'
                ? 'bg-white text-rose-900 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Bell className="w-3.5 h-3.5 text-rose-600" />
            <span>Alerts &amp; Faults</span>
          </button>
        </div>

        <div className="flex items-center space-x-2 text-xs text-slate-500 font-mono">
          <span className={`w-2 h-2 rounded-full ${isLiveConnected ? 'bg-emerald-500 animate-ping' : 'bg-blue-500'}`} />
          <span>
            {readers[0]?.reader_code || 'RFID Gateway'} • {antennas.filter((a) => a.is_active).length} Active Ports
          </span>
        </div>
      </div>

      {/* Render Active Sub-Page */}
      {activeSubView === '3d' && (
        <Warehouse3DView
          shelves={shelves}
          antennas={antennas}
          liveEvents={liveEvents}
          isLiveConnected={isLiveConnected}
        />
      )}

      {activeSubView === 'stream' && (
        <EventStreamRawView
          liveEvents={liveEvents}
          isLiveConnected={isLiveConnected}
        />
      )}

      {activeSubView === 'alerts' && (
        <AlertsManagementView />
      )}
    </div>
  );
};
