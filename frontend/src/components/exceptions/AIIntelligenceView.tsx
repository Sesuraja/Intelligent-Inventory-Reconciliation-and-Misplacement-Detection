import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Brain,
  Search,
  AlertTriangle,
  CalendarClock,
  CopyCheck,
  GitBranch,
  RefreshCw,
  MapPin,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldAlert,
  Sparkles,
  Loader2,
  Wrench
} from 'lucide-react';
import { api } from '../../services/api';
import {
  DiscrepancyPredictionItem,
  DuplicateDetectionResponse,
  MovementPatternResponse,
  AuditScheduleItem,
  SearchIntelligenceItem
} from '../../types';

type IntelligenceTab = 'overview' | 'locate' | 'audit' | 'anomalies';

const formatLabel = (raw?: string | null): string => {
  if (!raw) return '—';
  return raw
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

const renderInlineMd = (line: string): React.ReactNode[] => {
  const tokens = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return <strong key={i} className="font-semibold text-slate-900">{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('*') && tok.endsWith('*')) {
      return <em key={i} className="italic text-slate-700">{tok.slice(1, -1)}</em>;
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded bg-slate-100 text-[#0f294a] font-mono text-[11px]">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
};

const FormattedDiagnosis: React.FC<{ text: string }> = ({ text }) => {
  const lines = (text || '').split('\n');
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-slate-700">
      {lines.map((raw, idx) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return <h5 key={idx} className="text-xs font-bold text-[#0f294a] pt-2">{renderInlineMd(line.slice(4))}</h5>;
        }
        if (line.startsWith('## ')) {
          return <h4 key={idx} className="text-[13px] font-bold text-[#0f294a] pt-2.5 border-b border-slate-100 pb-1">{renderInlineMd(line.slice(3))}</h4>;
        }
        if (line.startsWith('# ')) {
          return <h3 key={idx} className="text-sm font-bold text-[#0f294a] pt-2">{renderInlineMd(line.slice(2))}</h3>;
        }
        if (line.startsWith('> ')) {
          return (
            <blockquote key={idx} className="border-l-3 border-blue-500 bg-blue-50/70 px-3 py-1.5 rounded-r-lg text-[11px] text-slate-700">
              {renderInlineMd(line.slice(2))}
            </blockquote>
          );
        }
        const numbered = line.match(/^\s*(\d+\.)\s+(.*)$/);
        if (numbered) {
          return (
            <div key={idx} className="pl-1 flex items-start gap-2">
              <span className="font-bold text-[#0f294a] shrink-0">{numbered[1]}</span>
              <span>{renderInlineMd(numbered[2])}</span>
            </div>
          );
        }
        const nestedBullet = line.match(/^\s{2,}[-•*]\s+(.*)$/);
        if (nestedBullet) {
          return (
            <div key={idx} className="pl-5 flex items-start gap-2">
              <span className="text-slate-400 mt-0.5">◦</span>
              <span>{renderInlineMd(nestedBullet[1])}</span>
            </div>
          );
        }
        const bullet = line.match(/^\s*[-•*]\s+(.*)$/);
        if (bullet) {
          return (
            <div key={idx} className="pl-2 flex items-start gap-2">
              <span className="text-blue-600 font-bold mt-0.5">•</span>
              <span>{renderInlineMd(bullet[1])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMd(line)}</p>;
      })}
    </div>
  );
};

export const AIIntelligenceView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<IntelligenceTab>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [discrepancyRisks, setDiscrepancyRisks] = useState<DiscrepancyPredictionItem[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateDetectionResponse | null>(null);
  const [movements, setMovements] = useState<MovementPatternResponse | null>(null);
  const [auditSchedule, setAuditSchedule] = useState<AuditScheduleItem[]>([]);
  const [scoredEvents, setScoredEvents] = useState<any[]>([]);

  // Locate Missing Item (#13 & #5)
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchIntelligenceItem[] | null>(null);

  // Filter for Read-Reliability table
  const [showOnlyIssues, setShowOnlyIssues] = useState(true);

  // Automatic Live AI Diagnosis & Solutions (no chatbot UI, no hardcoded data)
  const [aiDiagnosis, setAiDiagnosis] = useState<string>('');
  const [aiDiagLoading, setAiDiagLoading] = useState<boolean>(false);

  const loadAIDiagnosis = useCallback(async () => {
    setAiDiagLoading(true);
    try {
      const res = await api.queryAIAssistant(
        'Analyze all current live inventory discrepancies, misplaced or missing items, RFID reader and antenna health, gateway status, and system error logs. List each detected issue and its concrete step-by-step solution.'
      );
      setAiDiagnosis(res?.answer || '');
    } catch {
      setAiDiagnosis('');
    } finally {
      setAiDiagLoading(false);
    }
  }, []);

  const loadAll = useCallback(async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const [riskRes, dupRes, movRes, auditRes, scoredRes] = await Promise.allSettled([
        api.getDiscrepancyPrediction(),
        api.getDuplicateDetection(),
        api.getMovementPatterns(),
        api.getAuditSchedule(),
        api.getScoredEvents()
      ]);
      if (riskRes.status === 'fulfilled') setDiscrepancyRisks(riskRes.value || []);
      if (dupRes.status === 'fulfilled') setDuplicates(dupRes.value || null);
      if (movRes.status === 'fulfilled') setMovements(movRes.value || null);
      if (auditRes.status === 'fulfilled') setAuditSchedule(auditRes.value || []);
      if (scoredRes.status === 'fulfilled') setScoredEvents(scoredRes.value || []);
    } catch (err) {
      console.error('Error loading AI Intelligence data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
    loadAIDiagnosis();
  }, [loadAll, loadAIDiagnosis]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const res = await api.getSearchIntelligence(q, 12);
      setSearchResults(res.results || []);
    } catch (err) {
      console.error('Search intelligence error:', err);
    } finally {
      setSearching(false);
    }
  };

  const attentionItems = useMemo(
    () => scoredEvents.filter((ev) => ev.predicted_state && ev.predicted_state !== 'present_ok'),
    [scoredEvents]
  );

  const highRiskShelves = useMemo(
    () => discrepancyRisks.filter((r) => r.risk_level === 'HIGH'),
    [discrepancyRisks]
  );

  const urgentAudits = useMemo(
    () => auditSchedule.filter((a) => a.recommended_window === 'TODAY' || a.recommended_window === 'BEFORE_NEXT_SHIPMENT'),
    [auditSchedule]
  );

  const conflictCount = (duplicates?.conflicts_detected || 0) + (movements?.abnormal_movements?.length || 0);

  const badgeTone = (level: string) => {
    const v = (level || '').toUpperCase();
    if (v === 'HIGH' || v === 'TODAY') return 'bg-rose-50 text-rose-700 border-rose-200';
    if (v === 'MEDIUM' || v === 'BEFORE_NEXT_SHIPMENT' || v === 'THIS_WEEK') return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  };

  if (loading) {
    return (
      <div className="work-panel p-10 flex flex-col items-center justify-center text-sm text-slate-500 space-y-2">
        <RefreshCw className="w-5 h-5 animate-spin text-[var(--action)]" />
        <span>Analyzing live RFID telemetry, shelf risk, and audit priorities...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Header & Refresh */}
      <div className="work-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand-tint)] text-[var(--action)] flex items-center justify-center">
            <Brain className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">AI Warehouse Intelligence</h2>
            <p className="text-xs text-slate-500">
              Actionable priorities, item location tracking, and risk alerts built from live warehouse data
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => loadAll(true)}
          disabled={refreshing}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh Live Insights</span>
        </button>
      </div>

      {/* Executive KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('anomalies')}
          className="work-panel p-4 text-left hover:border-[var(--action)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Items Needing Attention</span>
            <ShieldAlert className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{attentionItems.length}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {attentionItems.length === 0 ? 'All tracked items verified' : 'Misplaced, unread, or uncertain'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className="work-panel p-4 text-left hover:border-[var(--action)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">High-Risk Shelves</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{highRiskShelves.length}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Out of {discrepancyRisks.length} monitored shelf/shelves
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className="work-panel p-4 text-left hover:border-[var(--action)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Urgent Audits</span>
            <CalendarClock className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{urgentAudits.length}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {urgentAudits.length > 0 ? `Next: ${urgentAudits[0].shelf_code}` : 'No urgent audits today'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('anomalies')}
          className="work-panel p-4 text-left hover:border-[var(--action)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Conflicts &amp; Unusual Moves</span>
            <CopyCheck className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{conflictCount}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {duplicates?.conflicts_detected || 0} EPC conflicts · {movements?.abnormal_movements?.length || 0} unusual moves
          </p>
        </button>
      </div>

      {/* Focused Section Switcher */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Priority Actions' },
          { id: 'locate', label: 'Locate Missing Item' },
          { id: 'audit', label: 'Audit & Risk Planner' },
          { id: 'anomalies', label: 'Anomalies & Patterns' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as IntelligenceTab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PRIORITY ACTIONS (What should the user do right now?) */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Automatic Live AI Diagnosis & Solutions (Inventory, Hardware, Gateway & Software) */}
          <div className="work-panel p-4 space-y-2.5 border-blue-200 bg-blue-50/40">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[#0f294a]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f294a]">
                  Live AI Issue Diagnosis &amp; Solutions
                </h3>
              </div>
              <button
                type="button"
                onClick={loadAIDiagnosis}
                disabled={aiDiagLoading}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-[#0f294a] hover:bg-slate-50 cursor-pointer"
              >
                {aiDiagLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                <span>Re-analyze</span>
              </button>
            </div>
            {aiDiagLoading ? (
              <div className="flex items-center gap-2 text-xs text-slate-600 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                <span>Analyzing live inventory, RFID hardware, gateway, and system logs...</span>
              </div>
            ) : aiDiagnosis ? (
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <FormattedDiagnosis text={aiDiagnosis} />
              </div>
            ) : (
              <p className="text-xs text-slate-500">No active issues detected.</p>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Top Audit Recommendations */}
          <div className="work-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                What to Audit First
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className="text-xs font-semibold text-[var(--action)] hover:underline inline-flex items-center cursor-pointer"
              >
                <span>Full Schedule</span>
                <ArrowRight className="w-3 h-3 ml-1" />
              </button>
            </div>
            {auditSchedule.length === 0 ? (
              <p className="text-xs text-slate-500">No shelves configured yet.</p>
            ) : (
              <div className="space-y-2.5">
                {auditSchedule.slice(0, 3).map((item, idx) => (
                  <div key={item.shelf_id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        #{idx + 1} · {item.shelf_code} ({item.zone_name})
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${badgeTone(item.recommended_window)}`}>
                        {formatLabel(item.recommended_window)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{item.reasons.slice(0, 2).join(' · ')}</p>
                    <div className="flex items-center space-x-3 text-[11px] text-slate-500">
                      <span className="inline-flex items-center">
                        <Clock className="w-3 h-3 mr-1" /> ~{item.estimated_minutes} min
                      </span>
                      <span>Risk Score: <strong>{item.risk_score}/100</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Items Needing Attention */}
          <div className="work-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Items Needing Verification
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('anomalies')}
                className="text-xs font-semibold text-[var(--action)] hover:underline inline-flex items-center cursor-pointer"
              >
                <span>View All</span>
                <ArrowRight className="w-3 h-3 ml-1" />
              </button>
            </div>
            {attentionItems.length === 0 ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center space-x-2 text-xs text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>All tracked items are present and reading normally.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {attentionItems.slice(0, 4).map((ev) => {
                  const cause = typeof ev.root_cause === 'object' && ev.root_cause !== null
                    ? ev.root_cause.label
                    : ev.root_cause;
                  const topShelf = typeof ev.candidate_zones?.[0] === 'object' && ev.candidate_zones?.[0] !== null
                    ? ev.candidate_zones[0].shelf_code
                    : ev.candidate_zones?.[0];
                  return (
                    <div key={ev.epc} className="p-3 rounded-xl border border-slate-200 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-slate-900">{ev.epc}</span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          {formatLabel(ev.predicted_state)} · {Math.round((Number(ev.score) || 0) * 100)}%
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        Likely Cause: <strong>{formatLabel(cause)}</strong>
                        {topShelf ? ` · Check ${topShelf}` : ''}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {/* TAB 2: LOCATE MISSING ITEM (#13 Search Intelligence & #5 Destination Inference) */}
      {activeTab === 'locate' && (
        <div className="work-panel p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Locate Missing or Misplaced Item</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter an EPC, SKU, or product name. AI ranks the most likely shelves using live RFID signal strength and movement history.
            </p>
          </div>
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by EPC, SKU, or product name..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[var(--action)]"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-4 py-2 rounded-xl bg-[var(--action)] text-white text-xs font-bold hover:bg-[var(--action-hover)] cursor-pointer"
            >
              {searching ? 'Searching...' : 'Find Likely Location'}
            </button>
          </form>

          {searchResults !== null && (
            <div className="space-y-3 pt-1">
              {searchResults.length === 0 ? (
                <p className="text-xs text-slate-500">No matching items found for "{searchQuery}".</p>
              ) : (
                searchResults.map((item) => (
                  <div key={item.epc} className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-slate-900">{item.epc}</span>
                        <span className="text-xs text-slate-500 ml-2">
                          {item.product_name || 'Tracked Product'} {item.sku ? `(${item.sku})` : ''}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-800">
                        {formatLabel(item.status)} · Expected: {item.expected_shelf}
                      </span>
                    </div>

                    {item.candidate_locations.length === 0 ? (
                      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        Insufficient RF evidence to rank candidate shelves — suggest manual rescan.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {item.candidate_locations.map((cand, idx) => (
                          <div key={cand.shelf_code} className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                              <span className="inline-flex items-center">
                                <MapPin className="w-3.5 h-3.5 text-[var(--action)] mr-1" />
                                {idx + 1}. {cand.shelf_code}
                              </span>
                              <span>{cand.confidence_pct}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full bg-[var(--action)] rounded-full"
                                style={{ width: `${Math.min(100, cand.confidence_pct)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AUDIT & RISK PLANNER (#4, #8, #12) */}
      {activeTab === 'audit' && (
        <div className="work-panel p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Smart Audit &amp; Discrepancy Risk Planner</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Shelves ranked by discrepancy risk, audit staleness, item value, and upcoming WMS shipments.
            </p>
          </div>
          <div className="space-y-2.5">
            {auditSchedule.map((item, idx) => (
              <div key={item.shelf_id} className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-slate-900">
                      Priority {idx + 1}: {item.shelf_code}
                    </span>
                    <span className="text-[11px] text-slate-500">({item.zone_name})</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${badgeTone(item.risk_level)}`}>
                      {item.risk_level} Risk · {item.risk_score}/100
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{item.reasons.join(' · ')}</p>
                </div>
                <div className="flex items-center space-x-3">
                  <span className="text-xs text-slate-500">~{item.estimated_minutes} min</span>
                  <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badgeTone(item.recommended_window)}`}>
                    {formatLabel(item.recommended_window)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: ANOMALIES & PATTERNS (#1, #2, #10, #11) */}
      {activeTab === 'anomalies' && (
        <div className="space-y-5">
          {/* Duplicates & Movement Anomalies */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="work-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <CopyCheck className="w-4 h-4 text-rose-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Duplicate EPC Conflicts
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500">
                  {duplicates?.conflicts_detected || 0} conflict(s)
                </span>
              </div>
              {!duplicates || duplicates.conflicts.length === 0 ? (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  No duplicate EPC mappings or cross-shelf conflicts detected.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {duplicates.conflicts.map((c, i) => (
                    <div key={`${c.epc}-${i}`} className="p-3 rounded-xl border border-rose-200 bg-rose-50/40 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-slate-900">{c.epc}</span>
                        <span className="text-[11px] font-bold text-rose-700">{formatLabel(c.conflict_type)}</span>
                      </div>
                      <p className="text-xs text-slate-700">{c.reason}</p>
                      <p className="text-[11px] text-slate-500">Recommended: {c.recommended_action}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="work-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <GitBranch className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Movement Patterns &amp; Anomalies
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500">
                  {movements?.total_movements_analyzed || 0} moves analyzed
                </span>
              </div>
              {!movements || (movements.abnormal_movements.length === 0 && movements.learned_patterns.length === 0) ? (
                <p className="text-xs text-slate-500">No historical movement records yet.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {movements.abnormal_movements.slice(0, 5).map((m) => (
                    <div key={m.movement_id} className="p-2.5 rounded-xl border border-amber-200 bg-amber-50/50 text-xs">
                      <div className="font-bold text-slate-900">
                        {m.epc}: {m.from_shelf} → {m.to_shelf}
                      </div>
                      <p className="text-[11px] text-slate-600">{m.reasons.join(' · ')}</p>
                    </div>
                  ))}
                  {movements.learned_patterns.slice(0, 4).map((p, idx) => (
                    <div key={idx} className="p-2 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
                      <span><strong>{p.sku}</strong>: {p.from_shelf} → {p.to_shelf}</span>
                      <span className="text-[11px] text-slate-500">{formatLabel(p.typical_time_window)} ({p.occurrences}x)</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Read-Reliability & Root Cause */}
          <div className="work-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Read-Reliability &amp; Root-Cause Diagnosis
              </h3>
              <label className="inline-flex items-center space-x-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOnlyIssues}
                  onChange={(e) => setShowOnlyIssues(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Show only items needing attention ({attentionItems.length})</span>
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="py-2 pr-3">EPC</th>
                    <th className="py-2 pr-3">AI Diagnosis</th>
                    <th className="py-2 pr-3">Confidence</th>
                    <th className="py-2 pr-3">Likely Root Cause</th>
                    <th className="py-2">Top Candidate Shelf</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(showOnlyIssues ? attentionItems : scoredEvents).slice(0, 20).map((ev) => {
                    const cause = typeof ev.root_cause === 'object' && ev.root_cause !== null
                      ? ev.root_cause.label
                      : ev.root_cause;
                    const topShelf = typeof ev.candidate_zones?.[0] === 'object' && ev.candidate_zones?.[0] !== null
                      ? ev.candidate_zones[0].shelf_code
                      : ev.candidate_zones?.[0];
                    return (
                      <tr key={ev.epc} className="hover:bg-slate-50/70">
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-900">{ev.epc}</td>
                        <td className="py-2 pr-3 font-semibold text-slate-700">{formatLabel(ev.predicted_state)}</td>
                        <td className="py-2 pr-3">{Math.round((Number(ev.score) || 0) * 100)}%</td>
                        <td className="py-2 pr-3 text-slate-600">{formatLabel(cause)}</td>
                        <td className="py-2 text-slate-600">{topShelf || '—'}</td>
                      </tr>
                    );
                  })}
                  {(showOnlyIssues ? attentionItems : scoredEvents).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-500">
                        No items match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
