import React, { useState, useEffect } from 'react';
import { api, subscribeRealtimeSync } from '../../services/api';
import { InventoryReconciliationReportView } from './InventoryReconciliationReportView';

interface ReportsTabProps {
  subPage?: string;
  onNavigateSubPage?: (subPageId: string) => void;
}

export const ReportsTab: React.FC<ReportsTabProps> = () => {
  const [reconciliationRows, setReconciliationRows] = useState<any[]>([]);
  const [accuracyStats, setAccuracyStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadReportsData(false);
    const timer = setInterval(() => loadReportsData(true), 5000);
    const unsubscribe = subscribeRealtimeSync(() => loadReportsData(true));
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);

  const loadReportsData = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const [recon, acc] = await Promise.all([
        api.getReconciliationReport(),
        api.getAccuracyReport()
      ]);
      setReconciliationRows(recon.records || []);
      setAccuracyStats(acc);
    } catch (err) {
      console.error('Error fetching reports data:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <InventoryReconciliationReportView
        reconciliationRows={reconciliationRows}
        accuracyStats={accuracyStats}
        loading={loading}
        onRefresh={() => loadReportsData(false)}
      />
    </div>
  );
};
