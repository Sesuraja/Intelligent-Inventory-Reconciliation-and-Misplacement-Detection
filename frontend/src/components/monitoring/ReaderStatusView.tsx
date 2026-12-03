import React, { useState, useEffect } from 'react';
import {
  Server,
  Activity,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search
} from 'lucide-react';
import { ReaderItem } from '../../types';
import { api } from '../../services/api';

interface ReaderStatusViewProps {
  readers: ReaderItem[];
  onRefresh: () => void;
}

export const ReaderStatusView: React.FC<ReaderStatusViewProps> = ({ readers, onRefresh }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [probingId, setProbingId] = useState<number | null>(null);
  const [probeResults, setProbeResults] = useState<Record<number, { reachable: boolean; latencyMs?: number; message?: string }>>({});

  useEffect(() => {
    const timer = setInterval(() => {
      onRefresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [onRefresh]);

  const handleTestPhysicalReader = async (readerId: number) => {
    setProbingId(readerId);
    try {
      const res = await api.testReaderPhysicalConnection(readerId);
      setProbeResults((prev) => ({
        ...prev,
        [readerId]: {
          reachable: res.physical_reachable,
          latencyMs: res.latency_ms,
          message: res.message
        }
      }));
    } catch (err: any) {
      setProbeResults((prev) => ({
        ...prev,
        [readerId]: {
          reachable: false,
          message: err.message || 'Gateway probe failed'
        }
      }));
    } finally {
      setProbingId(null);
    }
  };

  const filteredReaders = readers.filter((r) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (r.reader_code || '').toLowerCase().includes(q) ||
      (r.ip_address || '').toLowerCase().includes(q) ||
      (r.status || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 text-xs text-slate-800">
      {/* Toolbar (Matches EPC / Tags Row Design) */}
      <div className="bg-white border border-slate-200/90 p-4 rounded-2xl shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            placeholder="Search reader code, host/IP, status..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200/90 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-500 transition"
          />
        </div>

        <div className="flex items-center space-x-2">
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono inline-flex items-center space-x-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
            <span>LIVE 5S SYNC</span>
          </span>
          <button
            onClick={onRefresh}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Readers Table (Row Design Matching Tags Table) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                <th className="py-3.5 px-4">Reader Serial / Code</th>
                <th className="py-3.5 px-4">Host / IP Address</th>
                <th className="py-3.5 px-4">Port</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Last Heartbeat</th>
                <th className="py-3.5 px-4">Socket Probe</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredReaders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    <Server className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                    No RFID readers found.
                  </td>
                </tr>
              ) : (
                filteredReaders.map((r) => {
                  const isOnline = (r.status || '').toUpperCase() === 'ONLINE';
                  const probe = probeResults[r.id];
                  const isProbing = probingId === r.id;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        <div className="flex items-center space-x-2">
                          <Server className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>{r.reader_code}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{r.ip_address || '—'}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">{r.port || '—'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            isOnline
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                          <span>{r.status || 'UNKNOWN'}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                        {r.last_heartbeat ? new Date(r.last_heartbeat).toLocaleString() : '—'}
                      </td>
                      <td className="py-3 px-4 text-[11px]">
                        {probe ? (
                          <span className={`inline-flex items-center space-x-1 font-medium ${probe.reachable ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {probe.reachable ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                            <span>{probe.reachable ? `Reachable (${probe.latencyMs ?? 0}ms)` : (probe.message || 'Unreachable')}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">Not tested</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => handleTestPhysicalReader(r.id)}
                          disabled={isProbing}
                          className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                        >
                          <Activity className={`w-3 h-3 ${isProbing ? 'animate-spin' : ''}`} />
                          <span>{isProbing ? 'Probing...' : 'Probe'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="py-3 px-4 border-t border-slate-200/80 bg-slate-50/50 flex justify-between items-center text-xs text-slate-500">
          <span>Showing {filteredReaders.length} of {readers.length} readers</span>
          <span className="font-mono text-emerald-700 font-medium">Hardware Gateway Synchronized</span>
        </div>
      </div>
    </div>
  );
};
