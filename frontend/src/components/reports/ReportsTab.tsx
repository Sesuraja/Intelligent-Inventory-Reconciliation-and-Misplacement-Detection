import React, { useState, useEffect, useCallback } from 'react';
import { api, subscribeRealtimeSync } from '../../services/api';
import { InventoryReconciliationReportView, ReportFilterParams } from './InventoryReconciliationReportView';

interface ReportsTabProps {
  subPage?: string;
  onNavigateSubPage?: (subPageId: string) => void;
}

export const ReportsTab: React.FC<ReportsTabProps> = () => {
  const [reconciliationRows, setReconciliationRows] = useState<any[]>([]);
  const [accuracyStats, setAccuracyStats] = useState<any>(null);
  const [historyStoredCount, setHistoryStoredCount] = useState<number>(0);
  const [allShelves, setAllShelves] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterParams, setFilterParams] = useState<ReportFilterParams>({
    mode: 'live',
    days: 7,
    startDate: '',
    endDate: '',
    shelf: 'ALL',
    status: 'ALL',
  });

  const loadReportsData = useCallback(async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const [recon, acc, shelvesRes] = await Promise.all([
        api.getReconciliationReport({
          mode: filterParams.mode,
          days: filterParams.days,
          start_date: filterParams.startDate || undefined,
          end_date: filterParams.endDate || undefined,
          shelf: filterParams.shelf,
          status: filterParams.status,
        }),
        api.getAccuracyReport(),
        api.getShelves().catch(() => [])
      ]);
      setReconciliationRows(recon.records || []);
      setHistoryStoredCount(recon.history_stored_count || 0);
      setAccuracyStats(acc);
      if (Array.isArray(shelvesRes) && shelvesRes.length > 0) {
        setAllShelves(
          Array.from(new Set(shelvesRes.map((s: any) => String(s.shelf_code || '')).filter(Boolean))).sort()
        );
      }
    } catch (err) {
      console.error('Error fetching reports data:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [filterParams]);

  useEffect(() => {
    loadReportsData(false);
    const timer = setInterval(() => loadReportsData(true), 5000);
    const unsubscribe = subscribeRealtimeSync(() => loadReportsData(true));
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [loadReportsData]);

  return (
    <div className="space-y-6">
      <InventoryReconciliationReportView
        reconciliationRows={reconciliationRows}
        accuracyStats={accuracyStats}
        historyStoredCount={historyStoredCount}
        allShelves={allShelves}
        filterParams={filterParams}
        onChangeFilterParams={setFilterParams}
        loading={loading}
        onRefresh={() => loadReportsData(false)}
      />
    </div>
  );
};
