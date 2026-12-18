import React, { useState, useEffect } from 'react';
import {
  Server,
  Activity,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Plus,
  Power,
  X
} from 'lucide-react';
import { ReaderItem } from '../../types';
import { api } from '../../services/api';
import { useConfirm } from '../../context/ConfirmContext';

interface ReaderStatusViewProps {
  readers: ReaderItem[];
  onRefresh: () => void;
}

export const ReaderStatusView: React.FC<ReaderStatusViewProps> = ({ readers, onRefresh }) => {
  const { notify } = useConfirm();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL');
  const [probingId, setProbingId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [probeResults, setProbeResults] = useState<Record<number, { reachable: boolean; latencyMs?: number; message?: string }>>({});
  const [showAddModal, setShowAddModal] = useState(false);
  const [readerCode, setReaderCode] = useState('READER_01');
  const [readerName, setReaderName] = useState('Fixed UHF Reader #1');
  const [ipAddress, setIpAddress] = useState('');
  const [port, setPort] = useState('443');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  const handleToggleStatus = async (reader: ReaderItem) => {
    const isOnline = (reader.status || '').toUpperCase() === 'ONLINE';
    const nextStatus = isOnline ? 'OFFLINE' : 'ONLINE';
    setTogglingId(reader.id);
    try {
      await api.updateReaderStatus(reader.id, nextStatus);
      onRefresh();
    } catch (err: any) {
      await notify({ title: 'Reader Error', message: err?.message || 'Failed to update reader status', tone: 'danger' });
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreateReader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readerCode.trim()) {
      setFormError('Reader code is required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await api.createReader({
        reader_code: readerCode.trim(),
        name: readerName.trim() || readerCode.trim(),
        ip_address: ipAddress.trim(),
        port: Number(port) || 443,
        protocol: 'HTTP_GATEWAY',
        status: 'ONLINE',
      });
      setShowAddModal(false);
      onRefresh();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to add reader');
    } finally {
      setSaving(false);
    }
  };

  const filteredReaders = readers.filter((r) => {
    const normalizedStatus = (r.status || 'OFFLINE').toUpperCase();
    const matchesStatus = statusFilter === 'ALL' || normalizedStatus === statusFilter;
    if (!matchesStatus) return false;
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
      {/* Toolbar */}
      <div className="work-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            placeholder="Search reader code, host/IP, status..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-[#ebe8e4] rounded-full pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[var(--utility)] transition"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter readers by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ONLINE' | 'OFFLINE')}
            className="bg-white border border-[#ebe8e4] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none shadow-xs"
          >
            <option value="ALL">All Statuses ({readers.length})</option>
            <option value="ONLINE">Online</option>
            <option value="OFFLINE">Offline</option>
          </select>

          {(searchQuery.trim() !== '' || statusFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
              }}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#ebe8e4] bg-white text-slate-600 hover:text-[var(--utility)] hover:border-[var(--utility)] transition"
            >
              Reset
            </button>
          )}

          <span className="px-2.5 py-1 rounded-full text-[12px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono inline-flex items-center space-x-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
            <span>LIVE 5S SYNC</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setShowAddModal(true);
            }}
            className="action-primary"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Reader</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="action-secondary"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Readers Table */}
      <div className="work-panel overflow-hidden">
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
                    <p>No RFID readers configured. Click <strong>Add Reader</strong> to register one.</p>
                  </td>
                </tr>
              ) : (
                filteredReaders.map((r) => {
                  const isOnline = (r.status || '').toUpperCase() === 'ONLINE';
                  const probe = probeResults[r.id];
                  const isProbing = probingId === r.id;
                  const isToggling = togglingId === r.id;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        <div className="flex items-center space-x-2">
                          <Server className="w-3.5 h-3.5 text-[#ff5500] shrink-0" />
                          <span>{r.reader_code}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{r.ip_address || '—'}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">{r.port || '—'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-bold border ${
                            isOnline
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                          <span>{r.status || 'UNKNOWN'}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[13px] text-slate-500">
                        {r.last_heartbeat ? new Date(r.last_heartbeat).toLocaleString() : '—'}
                      </td>
                      <td className="py-3 px-4 text-[13px]">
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
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(r)}
                            disabled={isToggling}
                            className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[13px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
                              isOnline
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            <Power className="w-3 h-3" />
                            <span>{isToggling ? 'Saving…' : isOnline ? 'Set Offline' : 'Set Online'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTestPhysicalReader(r.id)}
                            disabled={isProbing}
                            className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-[#fff3eb] hover:bg-[#ffe4d4] text-[#ff5500] border border-[#ffd1b3] rounded-full text-[13px] font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <Activity className={`w-3 h-3 ${isProbing ? 'animate-spin' : ''}`} />
                            <span>{isProbing ? 'Probing...' : 'Probe'}</span>
                          </button>
                        </div>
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

      {/* Add Reader Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="form-panel w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#fff3eb] flex items-center justify-center text-[#ff5500]">
                  <Server className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Register Fixed RFID Reader</h3>
                  <p className="text-[13px] text-slate-500">Saves reader to backend database as ONLINE</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateReader} className="p-6 space-y-3.5 text-xs">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[13px]">
                  {formError}
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reader Code / Serial *</label>
                <input
                  type="text"
                  required
                  value={readerCode}
                  onChange={(e) => setReaderCode(e.target.value)}
                  placeholder="READER_01"
                  className="w-full bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reader Name</label>
                <input
                  type="text"
                  value={readerName}
                  onChange={(e) => setReaderName(e.target.value)}
                  placeholder="Fixed UHF Reader #1"
                  className="w-full bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Host / IP Address</label>
                  <input
                    type="text"
                    value={ipAddress}
                    onChange={(e) => setIpAddress(e.target.value)}
                    placeholder="gateway.apertureventurestudio.com"
                    className="w-full bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Port</label>
                  <input
                    type="number"
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                    placeholder="443"
                    className="w-full bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddModal(false)} className="action-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="action-primary">
                  {saving ? 'Saving…' : 'Save Reader'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
