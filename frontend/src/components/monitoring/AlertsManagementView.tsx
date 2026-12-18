import React, { useState, useEffect } from 'react';
import {
  Bell,
  CheckCircle2,
  RefreshCw,
  Search
} from 'lucide-react';
import { api, subscribeRealtimeSync } from '../../services/api';

export const AlertsManagementView: React.FC = () => {
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    loadAlerts(false);
    const timer = setInterval(() => loadAlerts(true), 5000);
    const unsubscribe = subscribeRealtimeSync(() => loadAlerts(true));
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [statusFilter]);

  const loadAlerts = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.getAlerts(statusFilter || undefined);
      setAlerts(data || []);
    } catch (err) {
      console.warn('Failed to load alerts', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  return (
    <div className="space-y-6 text-xs text-slate-800">
      
      {/* Banner */}
      <div className="work-panel p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Bell className="w-5 h-5 text-[#ff5500]" />
            <h3 className="text-base font-bold text-slate-900">System Alerts & Fault Governance Module</h3>
            <span className="px-2 py-0.5 rounded-full text-[12px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
              Active Monitoring
            </span>
          </div>
          <p className="text-slate-500 text-[13px] mt-1">
            Real-time notifications for RFID reader power outages, misplacements, data staleness, model drift, and failed ingestion jobs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2" />
            <input
              type="text"
              aria-label="Search alerts"
              placeholder="Search alerts, EPC, shelf..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[var(--utility)] w-48"
            />
          </div>

          <select
            aria-label="Filter alerts by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl"
          >
            <option value="ALL">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label="Filter alerts by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="snoozed">Snoozed</option>
            <option value="resolved">Resolved</option>
          </select>

          {(searchQuery || severityFilter !== 'ALL' || statusFilter !== '') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSeverityFilter('ALL');
                setStatusFilter('');
              }}
              className="px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:text-[var(--utility)] hover:border-[var(--utility)] transition"
            >
              Reset
            </button>
          )}

          <button
            onClick={() => loadAlerts(false)}
            className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-600 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Alerts Feed */}
      <div className="space-y-3">
        {(() => {
          const filteredAlerts = alerts.filter((al) => {
            const sev = String(al.severity || '').toLowerCase();
            const matchesSeverity = severityFilter === 'ALL' || sev === severityFilter;
            const q = searchQuery.trim().toLowerCase();
            const matchesSearch =
              !q ||
              String(al.title || '').toLowerCase().includes(q) ||
              String(al.message || '').toLowerCase().includes(q) ||
              String(al.alert_type || '').toLowerCase().includes(q) ||
              String(al.epc || '').toLowerCase().includes(q) ||
              String(al.shelf_code || '').toLowerCase().includes(q);
            return matchesSeverity && matchesSearch;
          });
          if (filteredAlerts.length === 0) {
            return (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <span>
                  {alerts.length === 0
                    ? 'No alerts matching the selected filter. System health is nominal.'
                    : 'No alerts match your current search or severity filter.'}
                </span>
              </div>
            );
          }
          return filteredAlerts.map((al) => {
            const isHigh = al.severity === 'high' || al.severity === 'critical';
            return (
              <div
                key={al.id}
                className={`bg-white border rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 transition ${
                  isHigh ? 'border-rose-200 hover:border-rose-300' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[12px] font-bold uppercase ${
                      isHigh ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {al.severity}
                    </span>
                    <span className="font-mono text-slate-500 text-[12px]">{al.alert_type}</span>
                    <span className="px-2 py-0.5 rounded text-[12px] font-bold bg-slate-100 text-slate-700">
                      Status: {al.status}
                    </span>
                    <span className="text-[12px] text-slate-400">
                      {new Date(al.created_at).toLocaleString()}
                    </span>
                  </div>

                  <h4 className="font-bold text-slate-900 text-sm">{al.title}</h4>
                  <p className="text-slate-600 text-xs">
                    {String(al.description || '').replace(/confidence\s+\d+%,\s*/gi, '')}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px] text-slate-500">
                    <span>Dispatched via:</span>
                    {al.channels?.map((ch: string) => (
                      <span key={ch} className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-600 font-mono">
                        {ch}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            );
          });
        })()}
      </div>

    </div>
  );
};
