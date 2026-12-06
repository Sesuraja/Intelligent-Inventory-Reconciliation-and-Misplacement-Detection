import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  ShieldCheck,
  Layers,
  Bell
} from 'lucide-react';
import { DiscrepancyItem, ShelfItem } from '../../types';
import { api, subscribeRealtimeSync } from '../../services/api';
import { DiscrepanciesListView } from './DiscrepanciesListView';
import { VerificationActionsView } from './VerificationActionsView';
import { SessionGroundTruthView } from './SessionGroundTruthView';
import { AlertsManagementView } from '../monitoring/AlertsManagementView';
import { VerificationModal } from './VerificationModal';
import { HandheldBatchModal } from './HandheldBatchModal';

interface AIExceptionsTabProps {
  initialFilter?: string;
  shelves: ShelfItem[];
  onRefreshData: () => void;
  subPage?: string;
  onNavigateSubPage?: (subPageId: string) => void;
}

export const AIExceptionsTab: React.FC<AIExceptionsTabProps> = ({
  initialFilter,
  shelves,
  onRefreshData,
  subPage,
  onNavigateSubPage
}) => {
  const [exceptions, setExceptions] = useState<DiscrepancyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedException, setSelectedException] = useState<DiscrepancyItem | null>(null);
  const [activeSubView, setActiveSubView] = useState<'discrepancies' | 'actions' | 'ground-truth' | 'alerts'>('discrepancies');

  // Modals
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);

  useEffect(() => {
    loadExceptions(false);
    const timer = setInterval(() => loadExceptions(true), 5000);
    const unsub = subscribeRealtimeSync(() => loadExceptions(true));
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (subPage === 'exceptions-actions') setActiveSubView('actions');
    else if (subPage === 'exceptions-ground-truth') setActiveSubView('ground-truth');
    else if (subPage === 'exceptions-alerts') setActiveSubView('alerts');
    else if (subPage === 'exceptions-discrepancies') setActiveSubView('discrepancies');
  }, [subPage]);

  const loadExceptions = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.getExceptions();
      setExceptions(data);
      setSelectedException((prev) => {
        if (prev) {
          const updated = data.find((d) => d.id === prev.id || d.epc === prev.epc);
          if (updated) return updated;
        }
        return data.length > 0 ? data[0] : null;
      });
    } catch (err) {
      console.error('Error fetching exceptions:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleSubNav = (view: 'discrepancies' | 'actions' | 'ground-truth' | 'alerts', id: string) => {
    setActiveSubView(view);
    onNavigateSubPage?.(id);
  };

  return (
    <div className="space-y-6">
      {/* Subnavigation Tabs */}
      <div className="bg-white border border-slate-200/90 p-3 rounded-2xl shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => handleSubNav('discrepancies', 'exceptions-discrepancies')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeSubView === 'discrepancies'
                ? 'bg-white text-slate-900 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>Discrepancies ({exceptions.length})</span>
          </button>

          <button
            onClick={() => handleSubNav('actions', 'exceptions-actions')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeSubView === 'actions'
                ? 'bg-white text-emerald-900 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Verification & Actions</span>
          </button>

          <button
            onClick={() => handleSubNav('ground-truth', 'exceptions-ground-truth')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeSubView === 'ground-truth'
                ? 'bg-white text-purple-900 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-purple-600" />
            <span>Session & Ground Truth</span>
          </button>

          <button
            onClick={() => handleSubNav('alerts', 'exceptions-alerts')}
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
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>Real-Time Exception Engine Active</span>
        </div>
      </div>

      {/* Render Sub-Page View */}
      {activeSubView === 'discrepancies' && (
        <DiscrepanciesListView
          exceptions={exceptions}
          loading={loading}
          selectedException={selectedException}
          onSelectException={setSelectedException}
          initialFilter={initialFilter}
          onNavigateDetail={(subId) => {
            if (subId === 'exceptions-actions') handleSubNav('actions', 'exceptions-actions');
          }}
        />
      )}

      {activeSubView === 'actions' && (
        <VerificationActionsView
          selectedException={selectedException}
          shelves={shelves}
          onRefresh={() => {
            loadExceptions();
            onRefreshData();
          }}
          onOpenVerificationModal={() => setShowVerificationModal(true)}
        />
      )}

      {activeSubView === 'ground-truth' && (
        <SessionGroundTruthView
          onRefresh={() => {
            loadExceptions();
            onRefreshData();
          }}
          onOpenBatchModal={() => setShowBatchModal(true)}
        />
      )}

      {activeSubView === 'alerts' && (
        <AlertsManagementView />
      )}

      {/* Verification Modal */}
      {selectedException && (
        <VerificationModal
          isOpen={showVerificationModal}
          onClose={() => setShowVerificationModal(false)}
          discrepancy={selectedException}
          shelves={shelves}
          onSubmitVerification={async (id: number, result: string, shelfId: number | null, notes: string) => {
            await api.verifyException(id, {
              verification_result: result,
              actual_location_id: shelfId,
              notes
            });
            await loadExceptions();
            onRefreshData();
          }}
        />
      )}

      {/* Handheld Batch Modal */}
      <HandheldBatchModal
        isOpen={showBatchModal}
        onClose={() => setShowBatchModal(false)}
        onSuccess={() => {
          loadExceptions();
          onRefreshData();
        }}
      />

    </div>
  );
};
