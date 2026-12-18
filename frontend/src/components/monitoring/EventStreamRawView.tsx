import React, { useState } from 'react';
import {
  Terminal,
  Copy,
  Check,
  Pause,
  Play,
  Trash2,
  Download,
  Filter,
  CheckCircle2,
  Code2
} from 'lucide-react';
import { RFIDEvent } from '../../types';

interface EventStreamRawViewProps {
  liveEvents: RFIDEvent[];
  isLiveConnected: boolean;
}

export const EventStreamRawView: React.FC<EventStreamRawViewProps> = ({
  liveEvents,
  isLiveConnected
}) => {
  const [isPaused, setIsPaused] = useState(false);
  const [pausedEvents, setPausedEvents] = useState<RFIDEvent[]>([]);
  const [copied, setCopied] = useState(false);
  const [format, setFormat] = useState<'json' | 'llrp_binary'>('json');

  // Filter controls
  const [epcFilter, setEpcFilter] = useState('');
  const [antennaFilter, setAntennaFilter] = useState('');
  const [readerFilter, setReaderFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'PHYSICAL' | 'SIMULATION'>('ALL');
  const [minRssi, setMinRssi] = useState<number>(-90);

  // Dynamic available antenna ports from real live stream
  const availableAntennaPorts = Array.from(
    new Set(
      liveEvents
        .map((e) => e.antenna_port || e.antenna_id)
        .filter((p): p is number => typeof p === 'number' && p > 0)
    )
  ).sort((a, b) => a - b);

  const baseEvents = isPaused ? pausedEvents : liveEvents;
  const eventsToShow = baseEvents.filter((evt) => {
    if (epcFilter && !evt.epc.toLowerCase().includes(epcFilter.toLowerCase())) return false;
    if (antennaFilter) {
      const port = String(evt.antenna_port || evt.antenna_id || '');
      if (port !== antennaFilter) return false;
    }
    if (readerFilter) {
      const rCode = String(evt.reader_code || evt.reader_id || '');
      if (!rCode.toLowerCase().includes(readerFilter.toLowerCase())) return false;
    }
    if (sourceFilter !== 'ALL') {
      const src = String((evt as any).source || 'PHYSICAL').toUpperCase();
      if (src !== sourceFilter) return false;
    }
    if (evt.rssi_dbm !== undefined && evt.rssi_dbm < minRssi) return false;
    return true;
  });

  const handleTogglePause = () => {
    if (!isPaused) {
      setPausedEvents([...liveEvents]);
    }
    setIsPaused(!isPaused);
  };

  const handleCopy = () => {
    const jsonStr = JSON.stringify(eventsToShow, null, 2);
    navigator.clipboard.writeText(jsonStr);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const jsonStr = JSON.stringify(eventsToShow, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rfid-event-stream-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 text-xs text-slate-800">
      
      {/* Top Banner */}
      <div className="work-panel p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Terminal className="w-5 h-5 text-slate-700" />
            <h3 className="text-base font-bold text-slate-900">RFID event stream</h3>
            <span className={`px-2 py-0.5 rounded-full text-[12px] font-bold border flex items-center space-x-1 ${
              isLiveConnected && !isPaused
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${isLiveConnected && !isPaused ? 'bg-emerald-500 animate-ping' : 'bg-amber-500'}`} />
              <span>{isPaused ? 'Paused' : isLiveConnected ? 'Live stream' : 'Disconnected'}</span>
            </span>
          </div>
          <p className="text-slate-500 text-[13px] mt-1">
            Inspect incoming reader frames before deduplication. Pause the stream to compare readings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            aria-pressed={isPaused}
            onClick={handleTogglePause}
            className={isPaused ? "action-primary" : "action-secondary"}
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{isPaused ? 'Resume Stream' : 'Pause Stream'}</span>
          </button>

          <button
            onClick={handleCopy}
            className="action-secondary"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied!' : 'Copy JSON'}</span>
          </button>

          <button
            onClick={handleDownload}
            className="action-secondary"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Log</span>
          </button>
        </div>
      </div>

      {/* Stream Filter Bar */}
      <div className="work-panel flex flex-wrap items-center gap-3 p-4">
        <div className="flex items-center space-x-1.5 text-slate-500 font-medium">
          <Filter className="w-3.5 h-3.5" />
          <span>Filters:</span>
        </div>
        <input
          type="text"
          placeholder="Filter EPC..."
          aria-label="Filter stream by EPC"
          value={epcFilter}
          onChange={(e) => setEpcFilter(e.target.value)}
          className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:border-[var(--utility)] w-36 font-mono"
        />
        <input
          type="text"
          placeholder="Reader Code..."
          aria-label="Filter stream by reader"
          value={readerFilter}
          onChange={(e) => setReaderFilter(e.target.value)}
          className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:border-[var(--utility)] w-32 font-mono"
        />
        <select
          aria-label="Filter stream by antenna"
          value={antennaFilter}
          onChange={(e) => setAntennaFilter(e.target.value)}
          className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:border-[var(--utility)]"
        >
          <option value="">All Antennas</option>
          {availableAntennaPorts.map((p) => (
            <option key={p} value={String(p)}>
              Port {p}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter stream by source"
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as 'ALL' | 'PHYSICAL' | 'SIMULATION')}
          className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:border-[var(--utility)]"
        >
          <option value="ALL">All Sources</option>
          <option value="PHYSICAL">Physical</option>
          <option value="SIMULATION">Simulation</option>
        </select>
        <div className="flex items-center space-x-2 text-[13px] text-slate-500">
          <span>Min RSSI:</span>
          <input
            type="range"
            min="-90"
            max="-30"
            aria-label="Minimum RSSI in dBm"
            value={minRssi}
            onChange={(e) => setMinRssi(Number(e.target.value))}
            className="w-20 accent-[var(--utility)]"
          />
          <span className="font-mono text-slate-700 font-bold">{minRssi} dBm</span>
        </div>
        {(epcFilter || readerFilter || antennaFilter || sourceFilter !== 'ALL' || minRssi > -90) && (
          <button
            onClick={() => {
              setEpcFilter('');
              setReaderFilter('');
              setAntennaFilter('');
              setSourceFilter('ALL');
              setMinRssi(-90);
            }}
            className="text-[13px] text-[var(--utility)] hover:underline ml-auto font-medium"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Raw Payload Terminal Viewer */}
      <div className="work-panel overflow-hidden font-mono">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[var(--inset)] px-4 py-3">
          <h4 className="font-sans">Reader frames</h4>
          <span className="text-xs text-slate-600">{eventsToShow.length} matching / {baseEvents.length} buffered</span>
        </div>
        <div className="p-4 max-h-[500px] overflow-y-auto space-y-2 text-xs leading-relaxed">
          {eventsToShow.length === 0 ? (
            <div className="py-16 text-center text-slate-500">
              {baseEvents.length ? 'No frames match these filters.' : 'Waiting for the first reader frame.'}
            </div>
          ) : (
            eventsToShow.map((evt, idx) => {
              const port = evt.antenna_port || evt.antenna_id || 1;
              const formattedObj = {
                event_id: evt.event_id || `EVT-${1000 + idx}`,
                epc: evt.epc,
                antenna_port: port,
                rssi_dbm: evt.rssi_dbm,
                frequency_mhz: evt.frequency || 866.3,
                protocol: 'EPC_GEN2_V2',
                timestamp: evt.observed_at
              };

              return (
                <div key={idx} className="rounded-xl border border-slate-200 bg-[var(--inset)] p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 pb-2 text-xs">
                    <span className="text-[var(--utility)] font-semibold">FRAME #{eventsToShow.length - idx}</span>
                    <span className="text-slate-500">{new Date(evt.observed_at).toISOString()}</span>
                  </div>
                  <pre className="overflow-x-auto whitespace-pre-wrap break-all text-xs text-slate-800">
                    {JSON.stringify(formattedObj, null, 2)}
                  </pre>
                </div>
              );
            })
          )}
        </div>

        <div className="border-t border-slate-200 bg-[var(--inset)] px-4 py-3 text-xs text-slate-600">
          RFID event feed · /ws/rfid-events
        </div>
      </div>

    </div>
  );
};
