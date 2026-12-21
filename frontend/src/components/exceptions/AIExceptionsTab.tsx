import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  ShieldCheck,
  Layers,
  Bell,
  Brain
} from 'lucide-react';
import { DiscrepancyItem, ShelfItem } from '../../types';
import { api, subscribeRealtimeSync } from '../../services/api';
import { DiscrepanciesListView } from './DiscrepanciesListView';
import { VerificationActionsView } from './VerificationActionsView';
import { SessionGroundTruthView } from './SessionGroundTruthView';
import { AlertsManagementView } from '../monitoring/AlertsManagementView';
import { AIIntelligenceView } from './AIIntelligenceView';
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
  const [activeSubView, setActiveSubView] = useState<'discrepancies' | 'actions' | 'ground-truth' | 'alerts' | 'intelligence'>('discrepancies');

  const [loadError, setLoadError] = useState(false);

  // Modals
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);

  useEffect(() => {
    loadExceptions(false);
    const timer = setInterval(() => loadExceptions(true), 15000);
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
    else if (subPage === 'exceptions-intelligence') setActiveSubView('intelligence');
    else if (subPage === 'exceptions-discrepancies') setActiveSubView('discrepancies');
  }, [subPage]);

  const loadExceptions = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.getExceptions();
      setLoadError(false);
      setExceptions(data);
      setSelectedException((prev) => {
        if (prev) {
          const updated = data.find((d) => d.id === prev.id || d.epc === prev.epc);
          if (updated) return updated;
        }
        return data.length > 0 ? data[0] : null;
      });
    } catch (err) {
      setLoadError(true);
      console.error('Error fetching exceptions:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleSubNav = (view: 'discrepancies' | 'actions' | 'ground-truth' | 'alerts' | 'intelligence', id: string) => {
    setActiveSubView(view);
    onNavigateSubPage?.(id);
  };

  return (
    <div className="space-y-6">
      {/* Subnavigation Tabs */}
      <div className="work-panel work-toolbar">
        <div className="subnav module-nav">
          <button
            aria-pressed={activeSubView === 'discrepancies'}
            onClick={() => handleSubNav('discrepancies', 'exceptions-discrepancies')}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>Discrepancies ({exceptions.length})</span>
          </button>

          <button
            aria-pressed={activeSubView === 'actions'}
            onClick={() => handleSubNav('actions', 'exceptions-actions')}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Verification & Actions</span>
          </button>

          <button
            aria-pressed={activeSubView === 'ground-truth'}
            onClick={() => handleSubNav('ground-truth', 'exceptions-ground-truth')}
          >
            <Layers className="w-3.5 h-3.5 text-[var(--action)]" />
            <span>Session & Ground Truth</span>
          </button>

          <button
            aria-pressed={activeSubView === 'alerts'}
            onClick={() => handleSubNav('alerts', 'exceptions-alerts')}
          >
            <Bell className="w-3.5 h-3.5 text-rose-600" />
            <span>Alerts &amp; Faults</span>
          </button>

          <button
            aria-pressed={activeSubView === 'intelligence'}
            onClick={() => handleSubNav('intelligence', 'exceptions-intelligence')}
          >
            <Brain className="w-3.5 h-3.5 text-[var(--action)]" />
            <span>AI Intelligence</span>
          </button>
        </div>

        <div className="flex items-center space-x-2 text-xs text-slate-500 font-mono">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>Real-Time Exception Engine Active</span>
        </div>
      </div>

      {/* Render Sub-Page View */}
      <div hidden={activeSubView !== 'discrepancies'}>
        {loadError && <p role="status" className="tone-warn rounded-xl p-3 text-sm">Exception updates unavailable. <button className="underline" onClick={() => loadExceptions(true)}>Retry</button></p>}
        {(!loadError || exceptions.length > 0) && (
        <DiscrepanciesListView
          exceptions={exceptions}
          loading={loading}
          selectedException={selectedException}
          onSelectException={setSelectedException}
          initialFilter={initialFilter}
          onNavigateDetail={(subId) => {
            if (subId === 'exceptions-actions') handleSubNav('actions', 'exceptions-actions');
          }}
        />)}
      </div>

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

      {activeSubView === 'intelligence' && (
        <AIIntelligenceView />
      )}

      {/* Verification Modal */}
      {showVerificationModal && selectedException && (
        <VerificationModal
          key={selectedException.id}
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
