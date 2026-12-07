import React, { useState, useEffect } from 'react';
import {
  Terminal,
  Box
} from 'lucide-react';
import { ReaderItem, AntennaItem, RFIDEvent, ShelfItem } from '../../types';
import { api } from '../../services/api';
import { EventStreamRawView } from './EventStreamRawView';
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
  const [activeSubView, setActiveSubView] = useState<'3d' | 'stream'>('3d');

  useEffect(() => {
    api.getShelves().then(setShelves).catch(console.error);
  }, []);

  useEffect(() => {
    if (subPage === 'monitoring-stream') setActiveSubView('stream');
    else if (subPage === 'monitoring-3d') setActiveSubView('3d');
  }, [subPage]);

  const handleSubNav = (view: '3d' | 'stream', id: string) => {
    setActiveSubView(view);
    onNavigateSubPage?.(id);
  };

  return (
    <div className="space-y-6">
      
      {/* Dedicated Subnavigation Tabs */}
      <div className="work-panel work-toolbar">
        <div className="subnav module-nav">
          <button
            aria-pressed={activeSubView === '3d'}
            onClick={() => handleSubNav('3d', 'monitoring-3d')}
          >
            <Box className="w-3.5 h-3.5 text-[#ff4f05]" />
            <span>3D Warehouse</span>
          </button>

          <button
            aria-pressed={activeSubView === 'stream'}
            onClick={() => handleSubNav('stream', 'monitoring-stream')}
          >
            <Terminal className="w-3.5 h-3.5 text-slate-700" />
            <span>Event Stream (Raw)</span>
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
    </div>
  );
};
