import React, { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Radio,
  Search,
  Layers,
  Activity,
  Package,
  Wifi,
  ArrowRight
} from 'lucide-react';
import { AntennaItem, InventoryItem, RFIDEvent, ShelfItem } from '../../types';
import { api, subscribeRealtimeSync } from '../../services/api';
import { StatusBadge } from '../common/StatusBadge';
import { useAppSettings } from '../../context/SettingsContext';

interface Warehouse3DViewProps {
  shelves: ShelfItem[];
  antennas: AntennaItem[];
  liveEvents: RFIDEvent[];
  isLiveConnected: boolean;
}

interface BoxNode {
  epc: string;
  productName: string;
  sku: string;
  expectedShelfId: number;
  expectedShelfCode: string;
  observedShelfId: number | null;
  observedShelfCode: string;
  status: string;
  confidence: number;
  lastObservedAt?: string | null;
  latestRssi?: number;
  isRecentlyPinged: boolean;
}

export const Warehouse3DView: React.FC<Warehouse3DViewProps> = ({
  shelves: propShelves,
  antennas,
  liveEvents,
  isLiveConnected
}) => {
  const { settings } = useAppSettings();
  const pollMs = settings.pollingIntervalMs || 5000;

  const [shelves, setShelves] = useState<ShelfItem[]>(propShelves);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBox, setSelectedBox] = useState<BoxNode | null>(null);
  const [selectedShelfCode, setSelectedShelfCode] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [shelfFilter, setShelfFilter] = useState<string>('ALL');

  useEffect(() => {
    if (propShelves && propShelves.length > 0) {
      setShelves(propShelves);
    }
  }, [propShelves]);

  const loadLiveData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [invData, shelfData] = await Promise.all([
        api.getInventory(),
        api.getShelves()
      ]);
      setInventory(Array.isArray(invData) ? invData : []);
      if (Array.isArray(shelfData) && shelfData.length > 0) {
        setShelves(shelfData);
      }
    } catch (err) {
      console.error('3D Warehouse live fetch error:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadLiveData(false);
    const timer = setInterval(() => loadLiveData(true), pollMs);
    const unsub = subscribeRealtimeSync(() => loadLiveData(true));
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, [pollMs]);

  const liveEpcMap = useMemo(() => {
    const map = new Map<string, RFIDEvent>();
    for (const ev of liveEvents) {
      if (!ev.epc) continue;
      const existing = map.get(ev.epc);
      if (!existing) {
        map.set(ev.epc, ev);
      } else {
        const tNew = new Date(ev.observed_at).getTime();
        const tOld = new Date(existing.observed_at).getTime();
        if (tNew > tOld) map.set(ev.epc, ev);
      }
    }
    return map;
  }, [liveEvents]);

  const shelfCodeById = useMemo(() => {
    const m = new Map<number, string>();
    shelves.forEach((s) => m.set(s.id, s.shelf_code));
    return m;
  }, [shelves]);

  const allBoxes: BoxNode[] = useMemo(() => {
    const now = Date.now();
    const activeWindowMs = Math.max(30000, pollMs * 12);
    return inventory.map((item) => {
      const liveEv = liveEpcMap.get(item.epc);
      const evtTime = liveEv ? new Date(liveEv.observed_at).getTime() : 0;
      const isRecentlyPinged = Boolean(liveEv && now - evtTime < activeWindowMs);
      return {
        epc: item.epc,
        productName: item.product_name || 'Tagged Item',
        sku: item.product_sku || '—',
        expectedShelfId: item.expected_location_id,
        expectedShelfCode: item.expected_shelf_code || shelfCodeById.get(item.expected_location_id) || 'N/A',
        observedShelfId: item.observed_location_id ?? null,
        observedShelfCode:
          item.observed_shelf_code ||
          (item.observed_location_id ? shelfCodeById.get(item.observed_location_id) || 'N/A' : 'Unread'),
        status: item.status,
        confidence: item.confidence,
        lastObservedAt: liveEv?.observed_at || item.last_observed_at,
        latestRssi: liveEv?.rssi_dbm,
        isRecentlyPinged
      };
    });
  }, [inventory, liveEpcMap, shelfCodeById, pollMs]);

  const matchesFilter = (b: BoxNode) => {
    if (statusFilter === 'AMBIGUOUS') {
      if (b.status !== 'AMBIGUOUS' && b.status !== 'uncertain_verify') return false;
    } else if (statusFilter === 'LIKELY_MISSING') {
      if (b.status !== 'LIKELY_MISSING' && b.status !== 'POSSIBLE_UNREAD') return false;
    } else if (statusFilter !== 'ALL' && b.status !== statusFilter) {
      return false;
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      return (
        b.epc.toLowerCase().includes(q) ||
        b.productName.toLowerCase().includes(q) ||
        b.sku.toLowerCase().includes(q) ||
        b.expectedShelfCode.toLowerCase().includes(q) ||
        b.observedShelfCode.toLowerCase().includes(q)
      );
    }
    return true;
  };

  const boxesByShelf = useMemo(() => {
    const map = new Map<number, BoxNode[]>();
    shelves.forEach((s) => map.set(s.id, []));
    for (const b of allBoxes) {
      const targetId = b.observedShelfId && map.has(b.observedShelfId) ? b.observedShelfId : b.expectedShelfId;
      if (!map.has(targetId)) map.set(targetId, []);
      map.get(targetId)!.push(b);
    }
    return map;
  }, [allBoxes, shelves]);

  const counts = useMemo(
    () => ({
      total: allBoxes.length,
      inPlace: allBoxes.filter((b) => b.status === 'IN_PLACE').length,
      misplaced: allBoxes.filter((b) => b.status === 'MISPLACED').length,
      ambiguous: allBoxes.filter((b) => b.status === 'AMBIGUOUS' || b.status === 'uncertain_verify').length,
      missing: allBoxes.filter((b) => b.status === 'LIKELY_MISSING' || b.status === 'POSSIBLE_UNREAD').length,
      blinking: allBoxes.filter((b) => b.isRecentlyPinged).length
    }),
    [allBoxes]
  );

  // Chunk shelf boxes into clean 3-box shelf tiers (3 boxes per steel beam level)
  const chunkRows = (list: BoxNode[], size = 3): BoxNode[][] => {
    const rows: BoxNode[][] = [];
    for (let i = 0; i < list.length; i += size) {
      rows.push(list.slice(i, i + size));
    }
    return rows;
  };

  const visibleShelves = useMemo(
    () => (shelfFilter === 'ALL' ? shelves : shelves.filter((s) => s.shelf_code === shelfFilter)),
    [shelves, shelfFilter]
  );

  const rackGridCols =
    visibleShelves.length <= 1
      ? 'grid-cols-1 max-w-md mx-auto'
      : visibleShelves.length === 2
        ? 'grid-cols-1 md:grid-cols-2'
        : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';

  return (
    <div className="space-y-4 text-xs text-slate-800">
      {/* Top Control & Telemetry Strip */}
      <div className="work-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--brand-tint)] border border-[var(--peach)] text-[var(--action)] flex items-center justify-center">
            <Box className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-bold text-slate-900">
                {settings.companyName ? `${settings.companyName} — ` : ''}Rack &amp; Box Twin
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[12px] font-bold border ${isLiveConnected && antennas.some((a) => a.is_active !== false)
                    ? 'bg-[#fff3eb] text-[#b83b00] border-[#ffd1b3]'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
              >
                {isLiveConnected && antennas.some((a) => a.is_active !== false)
                  ? 'LIVE STREAM'
                  : 'GATEWAY OFFLINE'}
              </span>
            </div>
            <p className="text-[13px] text-slate-500">
              Live carton bay elevation with real-time blinking RFID tags, antenna overhead beams, and misplacement tracking.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2" />
            <input
              type="text"
              aria-label="Find a tag in the warehouse"
              placeholder="Find EPC, SKU or product"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs focus:bg-white focus:outline-none w-52"
            />
          </div>

          <select
            aria-label="Filter racks by shelf"
            value={shelfFilter}
            onChange={(e) => setShelfFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Shelves ({shelves.length})</option>
            {shelves.map((s) => (
              <option key={s.id} value={s.shelf_code}>
                {s.shelf_code} {s.name ? `(${s.name})` : ''}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter boxes by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Boxes ({counts.total})</option>
            <option value="IN_PLACE">Detected &amp; In Place ({counts.inPlace})</option>
            <option value="MISPLACED">Misplaced ({counts.misplaced})</option>
            <option value="AMBIGUOUS">Ambiguous ({counts.ambiguous})</option>
            <option value="LIKELY_MISSING">Missing ({counts.missing})</option>
          </select>

          {(searchTerm || statusFilter !== 'ALL' || shelfFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('ALL');
                setShelfFilter('ALL');
              }}
              className="px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:text-[var(--utility)] hover:border-[var(--utility)] transition"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main White Rack Elevation + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="work-panel lg:col-span-8 overflow-hidden flex flex-col">
          {/* Clean Status Legend */}
          <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70">
            <div className="flex flex-wrap items-center gap-2.5 text-[13px] font-medium">
              <span
                className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full border"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--online) 12%, white)',
                  borderColor: 'color-mix(in srgb, var(--online) 40%, white)',
                  color: 'color-mix(in srgb, var(--online) 82%, black)',
                }}
              >
                <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: 'var(--online)' }} />
                <span>Detected &amp; In Place ({counts.inPlace})</span>
              </span>
              <span
                className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full border"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--misplaced) 12%, white)',
                  borderColor: 'color-mix(in srgb, var(--misplaced) 40%, white)',
                  color: 'var(--misplaced)',
                }}
              >
                <span className="w-2 h-2 rounded-full animate-ping" style={{ backgroundColor: 'var(--misplaced)' }} />
                <span>Misplaced ({counts.misplaced})</span>
              </span>
              <span
                className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full border"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--amber-mark) 12%, white)',
                  borderColor: 'color-mix(in srgb, var(--amber-mark) 40%, white)',
                  color: 'color-mix(in srgb, var(--amber-mark) 78%, black)',
                }}
              >
                <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: 'var(--amber-mark)' }} />
                <span>Missing / Unread ({counts.missing})</span>
              </span>
              <span
                className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full border"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--ambiguous) 12%, white)',
                  borderColor: 'color-mix(in srgb, var(--ambiguous) 40%, white)',
                  color: 'var(--ambiguous)',
                }}
              >
                <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: 'var(--ambiguous)' }} />
                <span>Ambiguous ({counts.ambiguous})</span>
              </span>
              <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-[var(--inset)] border border-[var(--line)] text-[var(--ink)] font-mono">
                <Radio className="w-3 h-3 text-[var(--action)] animate-pulse" />
                <span>Live Pinged: {counts.blinking}</span>
              </span>
            </div>

            <span className="text-[13px] font-mono text-slate-400">
              {visibleShelves.length} Active {visibleShelves.length === 1 ? 'Rack' : 'Racks'}
            </span>
          </div>

          {/* Crisp White Warehouse Rack Bays */}
          <div className="p-3 sm:p-6 bg-[var(--inset)]">
            {loading && shelves.length === 0 ? (
              <div className="py-20 text-center text-slate-400 font-mono">Loading live warehouse racks...</div>
            ) : shelves.length === 0 ? (
              <div className="py-20 text-slate-500 text-center space-y-1">
                <Package className="w-8 h-8 mx-auto text-slate-300" />
                <p className="font-semibold">No shelves configured in database yet.</p>
              </div>
            ) : (
              <div className={`grid gap-6 ${rackGridCols}`}>
                {visibleShelves.map((shelf) => {
                  const shelfAntennas = antennas.filter((a) => a.shelf_id === shelf.id);
                  const hasActiveAntenna = shelfAntennas.some((a) => a.is_active);
                  const shelfBoxes = boxesByShelf.get(shelf.id) || [];
                  const tiers = chunkRows(shelfBoxes, 3);
                  const isShelfSelected = selectedShelfCode === shelf.shelf_code;
                  const occupancyPct = shelf.capacity ? Math.round((shelfBoxes.length / shelf.capacity) * 100) : 0;
                  const isOverCapacity = shelf.capacity > 0 && shelfBoxes.length > shelf.capacity;

                  return (
                    <div
                      key={shelf.id}
                      onClick={() => setSelectedShelfCode(shelf.shelf_code)}
                      className={`rounded-2xl border-2 bg-white transition-all cursor-pointer overflow-hidden flex flex-col ${isShelfSelected
                          ? 'border-[var(--action)] shadow-lg'
                          : 'border-slate-200 hover:border-[var(--peach)] shadow-xs'
                        }`}
                    >
                      {/* Overhead Antenna & Rack Header Beam */}
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-mono font-bold text-slate-900 text-sm">{shelf.shelf_code}</span>
                            {shelf.capacity > 0 && (
                              <span
                                className={`text-[12px] font-mono px-1.5 py-0.5 rounded ${
                                  isOverCapacity
                                    ? 'bg-rose-100 text-rose-700 font-bold'
                                    : 'bg-slate-200/70 text-slate-700'
                                }`}
                              >
                                {occupancyPct}% {isOverCapacity ? 'over capacity' : 'full'}
                              </span>
                            )}
                          </div>
                          <span className="text-[12px] text-slate-500">
                            {shelfBoxes.length} / {shelf.capacity || '—'} {shelfBoxes.length === 1 ? 'box' : 'boxes'} on rack
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          {shelfAntennas.length > 0 ? (
                            shelfAntennas.map((ant) => (
                              <span
                                key={ant.id}
                                className={`px-2 py-0.5 rounded-lg border text-[12px] font-mono font-bold inline-flex items-center space-x-1 ${ant.is_active
                                    ? 'bg-[#fff3eb] border-[#ffd1b3] text-[#b83b00]'
                                    : 'bg-rose-50 border-rose-300 text-rose-700'
                                  }`}
                                title={`UHF Antenna Port ${ant.port_number}`}
                              >
                                <Wifi className={`w-3 h-3 ${ant.is_active ? 'animate-pulse' : ''}`} />
                                <span>P{ant.port_number}</span>
                              </span>
                            ))
                          ) : (
                            <span className="text-[12px] font-mono text-slate-400">No Antenna</span>
                          )}
                        </div>
                      </div>

                      {/* Subtle RF Beam Strip */}
                      <div
                        className={`h-1 w-full ${hasActiveAntenna
                            ? 'bg-gradient-to-r from-[var(--action)] via-[var(--peach)] to-[var(--action)] opacity-90'
                            : 'bg-slate-200'
                          }`}
                      />

                      {/* Steel Rack Uprights + Shelf Tiers */}
                      <div className="p-4 space-y-4 bg-white flex-1">
                        {tiers.length === 0 ? (
                          <div className="h-28 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 flex items-center justify-center text-[13px] font-mono text-slate-400">
                            Empty Rack Bay
                          </div>
                        ) : (
                          tiers.map((tierBoxes, tierIdx) => (
                            <div key={tierIdx} className="space-y-1.5">
                              {/* 3D Boxes aligned on this tier */}
                              <div className="grid grid-cols-3 gap-3 items-end px-1 pt-2">
                                {tierBoxes.map((box) => {
                                  const visible = matchesFilter(box);
                                  const isSelected = selectedBox?.epc === box.epc;
                                  const isInPlace = box.status === 'IN_PLACE';
                                  const isMisplaced = box.status === 'MISPLACED';
                                  const isAmbiguous = box.status === 'AMBIGUOUS' || box.status === 'uncertain_verify';
                                  const isUnread = box.status === 'POSSIBLE_UNREAD' || box.status === 'likely_unread';

                                  const statusColor = isInPlace
                                    ? 'var(--online)'
                                    : isMisplaced
                                      ? 'var(--misplaced)'
                                      : isAmbiguous
                                        ? 'var(--ambiguous)'
                                        : isUnread
                                          ? 'var(--muted-ink)'
                                          : 'var(--amber-mark)';

                                  const isDashed = !isInPlace && !isMisplaced && !isAmbiguous;
                                  const boxStyle = {
                                    top: {
                                      backgroundColor: `color-mix(in srgb, ${statusColor} 32%, white)`,
                                      borderColor: statusColor,
                                    },
                                    front: {
                                      background: `linear-gradient(to bottom, color-mix(in srgb, ${statusColor} 12%, white), color-mix(in srgb, ${statusColor} 24%, white))`,
                                      borderColor: statusColor,
                                      color: `color-mix(in srgb, ${statusColor} 80%, black)`,
                                    },
                                    side: {
                                      backgroundColor: `color-mix(in srgb, ${statusColor} 52%, white)`,
                                      borderColor: statusColor,
                                    },
                                    led: {
                                      backgroundColor: statusColor,
                                    },
                                  };

                                  return (
                                    <button
                                      key={box.epc}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedBox(box);
                                        setSelectedShelfCode(shelf.shelf_code);
                                      }}
                                      className={`relative group text-left transition-all cursor-pointer pt-2 pr-2 ${!visible ? 'opacity-20 scale-95' : 'opacity-100 hover:-translate-y-1'
                                        }`}
                                      title={`${box.productName} (${box.epc})`}
                                    >
                                      {/* True 3D Top Lid */}
                                      <div
                                        className={`h-2.5 ml-1.5 mr-0.5 border border-b-0 rounded-t-sm -skew-x-[35deg] origin-bottom-left ${isDashed ? 'border-dashed' : ''}`}
                                        style={boxStyle.top}
                                      />
                                      <div className="flex items-stretch">
                                        {/* 3D Front Carton Face */}
                                        <div
                                          className={`flex-1 min-w-0 border rounded-bl-md px-2 py-2 relative transition ${isDashed ? 'border-dashed' : ''} ${isSelected ? 'ring-2 ring-[var(--action)] ring-offset-1' : ''
                                            }`}
                                          style={boxStyle.front}
                                        >
                                          {/* Blinking RFID Tag LED */}
                                          <span
                                            className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${isMisplaced || isAmbiguous || box.isRecentlyPinged ? 'animate-ping' : 'animate-pulse'
                                              }`}
                                            style={boxStyle.led}
                                          />
                                          <span
                                            className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full"
                                            style={boxStyle.led}
                                          />

                                          <div className="text-[12px] font-mono font-bold truncate pr-3">
                                            {box.epc.slice(-6)}
                                          </div>
                                          <div className="text-[8px] font-semibold opacity-80 truncate mt-0.5">
                                            {box.sku !== '—' ? box.sku : box.productName}
                                          </div>
                                        </div>

                                        {/* True 3D Right Depth Face */}
                                        <div
                                          className={`w-2 border border-l-0 rounded-br-sm -skew-y-[45deg] origin-top-left ${isDashed ? 'border-dashed' : ''}`}
                                          style={boxStyle.side}
                                        />
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Horizontal Shelf Steel Beam */}
                              <div className="h-2 rounded-full bg-gradient-to-b from-slate-200 to-slate-300 border border-slate-300/80 shadow-xs" />
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Live Box & Tag Inspector */}
        <div className="lg:col-span-4 space-y-4">
          <div className="work-panel p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <Activity className="w-4 h-4 text-[var(--action)]" />
                <h4 className="font-bold text-slate-900 text-xs">Box &amp; Tag Inspector</h4>
              </div>
              {selectedBox && <StatusBadge status={selectedBox.status} />}
            </div>

            {!selectedBox ? (
              <div className="py-10 text-center text-slate-400 space-y-2">
                <Box className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-xs">Click any box on a shelf rack to inspect its RFID tag, expected shelf, and live RSSI.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <span className="text-[12px] uppercase font-bold text-slate-400">Product / Box</span>
                  <div className="font-bold text-slate-900 text-sm">{selectedBox.productName}</div>
                  <div className="font-mono text-[13px] text-slate-600">SKU: {selectedBox.sku}</div>
                </div>

                <div className="p-3 rounded-xl bg-[var(--brand-tint)]/70 border border-[var(--peach)] font-mono text-[13px] text-slate-900 break-all">
                  <span className="text-[12px] uppercase text-[#a13406] font-bold block mb-0.5">RFID Tag EPC</span>
                  {selectedBox.epc}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex-1 p-2.5 rounded-xl bg-[#fff3eb] border border-[#ffd1b3]">
                    <span className="text-[12px] uppercase font-bold text-[var(--action)] block">Expected</span>
                    <span className="font-mono font-bold text-[#b83b00] text-xs">{selectedBox.expectedShelfCode}</span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                  <div
                    className={`flex-1 p-2.5 rounded-xl border ${selectedBox.status === 'IN_PLACE'
                        ? 'bg-[#e7f7ee] border-[#8ce0b3]'
                        : selectedBox.status === 'MISPLACED'
                          ? 'bg-[#fef2f2] border-[#fca5a5]'
                          : selectedBox.status === 'AMBIGUOUS' || selectedBox.status === 'uncertain_verify'
                            ? 'bg-[#fff3eb] border-[#ffd1b3]'
                            : selectedBox.status === 'POSSIBLE_UNREAD' || selectedBox.status === 'likely_unread'
                              ? 'bg-slate-100 border-slate-300'
                              : 'bg-[#fffbeb] border-[#fcd34d]'
                      }`}
                  >
                    <span className="text-[12px] uppercase font-bold text-slate-500 block">Observed</span>
                    <span className={`font-mono font-bold text-xs ${selectedBox.status === 'IN_PLACE'
                        ? 'text-[#047857]'
                        : selectedBox.status === 'MISPLACED'
                          ? 'text-[#dc2626]'
                          : selectedBox.status === 'AMBIGUOUS' || selectedBox.status === 'uncertain_verify'
                            ? 'text-[var(--action)]'
                            : selectedBox.status === 'POSSIBLE_UNREAD' || selectedBox.status === 'likely_unread'
                              ? 'text-[#64748b]'
                              : 'text-[#d97706]'
                      }`}>{selectedBox.observedShelfCode}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-[13px]">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[12px] text-slate-400 uppercase font-bold block">Confidence</span>
                    <span className="font-mono font-bold text-slate-900">
                      {Math.round((selectedBox.confidence || 0) * 100)}%
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[12px] text-slate-400 uppercase font-bold block">Latest RSSI</span>
                    <span className="font-mono font-bold text-slate-900">
                      {selectedBox.latestRssi !== undefined ? `${selectedBox.latestRssi} dBm` : '—'}
                    </span>
                  </div>
                </div>

                <div className="text-[13px] text-slate-500 font-mono pt-1 border-t border-slate-100">
                  Last Seen: {selectedBox.lastObservedAt ? new Date(selectedBox.lastObservedAt).toLocaleString() : 'Never'}
                </div>
              </div>
            )}
          </div>

          <div className="work-panel p-4 space-y-2.5">
            <div className="flex items-center space-x-2">
              <Layers className="w-4 h-4 text-[var(--action)]" />
              <h4 className="font-bold text-slate-900 text-xs">Shelf Rack Telemetry</h4>
            </div>
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {shelves.map((s) => {
                const count = (boxesByShelf.get(s.id) || []).length;
                const misplaced = (boxesByShelf.get(s.id) || []).filter((b) => b.status === 'MISPLACED').length;
                return (
                  <button
                    key={s.id}
                    onClick={() => setSelectedShelfCode(s.shelf_code)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition cursor-pointer ${selectedShelfCode === s.shelf_code
                        ? 'bg-[var(--brand-tint)] border-[var(--peach)]'
                        : 'bg-slate-50 border-slate-200/80 hover:bg-slate-100'
                      }`}
                  >
                    <span className="font-mono font-bold text-slate-800">{s.shelf_code}</span>
                    <span className="font-mono text-[13px] text-slate-600">
                      {count} boxes{' '}
                      {misplaced > 0 ? <strong className="text-[#dc2626]">({misplaced} misplaced)</strong> : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
