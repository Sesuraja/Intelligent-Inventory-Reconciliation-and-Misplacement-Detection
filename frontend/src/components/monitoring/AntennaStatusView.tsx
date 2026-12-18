import React, { useState, useEffect } from 'react';
import {
  Radio,
  RefreshCw,
  Search
} from 'lucide-react';
import { AntennaItem, ShelfItem, RFIDEvent } from '../../types';

interface AntennaStatusViewProps {
  antennas: AntennaItem[];
  shelves: ShelfItem[];
  liveEvents?: RFIDEvent[];
  onConfigureAntenna?: (port: number) => void;
  onDeleteAntenna?: (antennaId: number) => void;
  onRefresh: () => void;
}

export const AntennaStatusView: React.FC<AntennaStatusViewProps> = ({
  antennas,
  shelves,
  liveEvents = [],
  onRefresh
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [shelfFilter, setShelfFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL');
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      onRefresh();
      setLastRefreshed(new Date());
    }, 5000);
    return () => clearInterval(timer);
  }, [onRefresh]);

  const filteredAntennas = antennas.filter((ant) => {
    const mappedShelf = shelves.find((s) => s.id === ant.shelf_id || s.shelf_code === ant.shelf_code);
    const shelfCode = ant.shelf_code || mappedShelf?.shelf_code || '';
    const normalizedStatus = (ant.status || 'ACTIVE').toUpperCase();
    const matchesShelf = shelfFilter === 'ALL' || shelfCode === shelfFilter;
    const matchesStatus = statusFilter === 'ALL' || normalizedStatus === statusFilter;
    if (!matchesShelf || !matchesStatus) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (ant.antenna_code || '').toLowerCase().includes(q) ||
      shelfCode.toLowerCase().includes(q) ||
      `port ${ant.port_number}`.includes(q)
    );
  });

  return (
    <div className="space-y-4 text-xs text-slate-800">
      {/* Toolbar (Matches EPC / Tags Row Design) */}
      <div className="work-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            placeholder="Search antenna code, port, mapped shelf..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-[#ebe8e4] rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[var(--utility)] transition"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter antennas by shelf"
            value={shelfFilter}
            onChange={(e) => setShelfFilter(e.target.value)}
            className="bg-white border border-[#ebe8e4] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none shadow-xs"
          >
            <option value="ALL">All Shelves ({shelves.length})</option>
            {shelves.map((s) => (
              <option key={s.id} value={s.shelf_code}>
                {s.shelf_code} {s.name ? `(${s.name})` : ''}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter antennas by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'DISABLED')}
            className="bg-white border border-[#ebe8e4] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none shadow-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="DISABLED">Disabled</option>
          </select>

          {(searchQuery.trim() !== '' || shelfFilter !== 'ALL' || statusFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setShelfFilter('ALL');
                setStatusFilter('ALL');
              }}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#ebe8e4] bg-white text-slate-600 hover:text-[var(--utility)] hover:border-[var(--utility)] transition"
            >
              Reset
            </button>
          )}

          <span className="px-2.5 py-1 rounded-full text-[12px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono inline-flex items-center space-x-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
            <span>{antennas.length} PORTS • {lastRefreshed.toLocaleTimeString()}</span>
          </span>
          <button
            onClick={() => {
              onRefresh();
              setLastRefreshed(new Date());
            }}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Antennas Table (Row Design Matching Tags Table) */}
      <div className="work-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                <th className="py-3.5 px-4">Antenna Code</th>
                <th className="py-3.5 px-4">Port</th>
                <th className="py-3.5 px-4">Mapped Shelf</th>
                <th className="py-3.5 px-4">Live EPCs</th>
                <th className="py-3.5 px-4">Avg RSSI</th>
                <th className="py-3.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredAntennas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    <Radio className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                    No antennas found.
                  </td>
                </tr>
              ) : (
                filteredAntennas.map((ant) => {
                  const mappedShelf = shelves.find((s) => s.id === ant.shelf_id || s.shelf_code === ant.shelf_code);
                  const shelfCode = ant.shelf_code || mappedShelf?.shelf_code || 'Unassigned';
                  const antEvents = (liveEvents || []).filter(
                    (e) => (e.antenna_port || (e as any).antenna_id) === ant.port_number
                  );
                  const activeTagsCount = new Set(antEvents.map((e) => e.epc)).size;
                  const avgRssi =
                    antEvents.length > 0
                      ? Math.round(antEvents.reduce((acc, cur) => acc + (cur.rssi_dbm || 0), 0) / antEvents.length)
                      : null;

                  return (
                    <tr key={ant.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        <div className="flex items-center space-x-2">
                          <Radio className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{ant.antenna_code}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-700">
                        PORT {ant.port_number}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-blue-600">
                        {shelfCode}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 tabular-nums">
                        {activeTagsCount} tags
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 tabular-nums">
                        {avgRssi !== null ? `${avgRssi} dBm` : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-bold border ${
                            ant.is_active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${ant.is_active ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                          <span>{ant.is_active ? 'ACTIVE' : 'DISABLED'}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="py-3 px-4 border-t border-slate-200/80 bg-slate-50/50 flex justify-between items-center text-xs text-slate-500">
          <span>Showing {filteredAntennas.length} of {antennas.length} antenna ports</span>
          <span className="font-mono text-emerald-700 font-medium">RF Array Mapped to Shelves</span>
        </div>
      </div>
    </div>
  );
};
