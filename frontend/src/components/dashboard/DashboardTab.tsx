import { useState } from 'react';
import { Package, CheckCircle2, MapPin, Search, GitBranch, ArrowUpRight, Bell, BarChart3, TrendingUp, History, AlertTriangle, Radio } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, LineChart, Line } from 'recharts';
import type { DashboardSummary, NavigationTab } from '../../types';
import { useAppSettings, DEFAULT_GRAPH_COLORS } from '../../context/SettingsContext';
import { LoadingState } from '../common/LoadingState';

interface DashboardTabProps {
  summary: DashboardSummary | null;
  onNavigateTab: (tab: NavigationTab, filter?: string) => void;
}

const statusColors: Record<string, string> = {
  'Correctly Located': '#0fbc5f',
  'Misplaced': '#dc2626',
  'Likely Missing': '#f59e0b',
  'Possible Unread': '#94a3b8',
  'Ambiguous Location': '#ff5500',
};

const shelfSeries = [
  { key: 'expected_count', label: 'Expected', color: '#ff5500' },
  { key: 'observed_count', label: 'Observed', color: '#f59e0b' },
  { key: 'misplaced_count', label: 'Misplaced', color: '#dc2626' },
];

const axis = { stroke: '#544f49', fontSize: 12.5, tickLine: false, axisLine: false };
const tooltip = {
  backgroundColor: '#ffffff',
  borderRadius: 14,
  border: '1px solid #eae6df',
  boxShadow: '0 8px 24px rgb(34 34 34 / 8%)',
  fontSize: 13.5,
  color: '#222222',
};
const grid = <CartesianGrid vertical={false} stroke="#eae6df" strokeDasharray="3 4" />;

const miniBarShapes = [
  [12, 22, 16, 26, 18],
  [14, 20, 26, 18, 24],
  [18, 12, 24, 14, 22],
  [10, 18, 14, 24, 12],
  [16, 24, 14, 20, 16],
];

export function DashboardTab({ summary, onNavigateTab }: DashboardTabProps) {
  const { hasModuleAccess, settings } = useAppSettings();
  const [timelineMode, setTimelineMode] = useState<'bar' | 'line'>('bar');
  const gc = settings.graphColors || DEFAULT_GRAPH_COLORS;
  const themeColor = settings.themeColor || '#ff5500';
  const dynamicStatusColors: Record<string, string> = {
    'Correctly Located': gc.in_place,
    'Misplaced': gc.misplaced,
    'Likely Missing': gc.missing,
    'Possible Unread': gc.unread,
    'Ambiguous Location': gc.ambiguous,
  };
  const dynamicShelfSeries = [
    { key: 'expected_count', label: 'Expected', color: gc.expected },
    { key: 'observed_count', label: 'Observed', color: gc.observed },
    { key: 'misplaced_count', label: 'Misplaced', color: gc.misplaced },
  ];
  if (!summary) return <LoadingState message="Loading warehouse inventory…" />;
  const { kpis, status_distribution, discrepancy_trends, shelf_distribution } = summary;
  if (!kpis?.total_tags) {
    return (
      <section className="analysis-panel space-y-3 text-center">
        <Package className="mx-auto text-slate-500" />
        <h2>No Registered RFID Tags</h2>
        <p className="text-sm text-slate-500">Register a tag to see shelf counts and reconciliation results.</p>
        {hasModuleAccess('inventory') && (
          <div className="flex flex-wrap justify-center gap-2">
            <button className="action-primary" onClick={() => onNavigateTab('inventory')}>Go to inventory</button>
            <a className="action-secondary" href="/wms-portal">Open WMS portal</a>
          </div>
        )}
      </section>
    );
  }

  const review = hasModuleAccess('exceptions');
  const metrics = [
    { label: 'Registered Tags', count: kpis.total_tags, detail: kpis.total_products + ' Master SKUs', icon: Package, iconColor: '', barColor: themeColor },
    { label: 'In Place', count: kpis.correctly_located, detail: 'On expected shelf', icon: CheckCircle2, iconColor: '', barColor: gc.in_place },
    { label: 'Misplaced', count: kpis.misplaced, detail: 'Wrong shelf detected', icon: MapPin, iconColor: '', barColor: gc.misplaced, filter: 'MISPLACED' },
    { label: 'Likely Missing', count: kpis.likely_missing, detail: 'Awaiting check', icon: Search, iconColor: '', barColor: gc.missing, filter: 'LIKELY_MISSING' },
    { label: 'Ambiguous', count: kpis.ambiguous, detail: 'Conflicting reads', icon: GitBranch, iconColor: '', barColor: gc.ambiguous, filter: 'AMBIGUOUS' },
  ];

  const distribution = status_distribution.map((item) => ({
    ...item,
    color: dynamicStatusColors[item.name] || statusColors[item.name] || item.color,
  }));
  const classified = distribution.reduce((total, item) => total + item.count, 0);

  return (
    <div className="space-y-5">
      {/* WareSync KPI Strip with Color-Matched 5-Bar Mini Graphics */}
      <div className="kpi-strip">
        {metrics.map(({ label, count, detail, icon: Icon, iconColor, barColor, filter }, idx) => {
          const bars = miniBarShapes[idx % miniBarShapes.length];
          const content = (
            <>
              <span className="metric-head">
                <Icon size={15} className={iconColor} style={{ color: barColor }} />
                <span>{label}</span>
              </span>
              <div className="flex items-end justify-between gap-3">
                <strong>{count.toLocaleString()}</strong>
                <div className="metric-bars" aria-hidden="true">
                  {bars.map((h, i) => (
                    <span key={i} style={{ height: `${h}px`, background: barColor }} />
                  ))}
                </div>
              </div>
              <small className="flex items-center justify-between gap-1">
                <span>{detail}</span>
                {filter && review && <ArrowUpRight size={13} style={{ color: barColor }} />}
              </small>
            </>
          );
          return filter && review ? (
            <button key={label} className="metric" onClick={() => onNavigateTab('exceptions', filter)}>
              {content}
            </button>
          ) : (
            <div key={label} className="metric">
              {content}
            </div>
          );
        })}
      </div>

      {/* Main Analytics Grid */}
      <div className="analysis-grid">
        {/* Shelf Distribution */}
        <section className="analysis-panel flex flex-col">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2>Shelf Distribution</h2>
              <p className="mt-0.5 text-xs text-slate-500">Expected vs. observed &amp; misplaced items by rack</p>
            </div>
            <div className="chart-key">
              {dynamicShelfSeries.map((s) => (
                <span key={s.key}>
                  <i className="chart-dot" style={{ background: s.color }} />
                  {s.label}
                </span>
              ))}
            </div>
          </div>
          <div className="min-h-64 flex-1">
            {shelf_distribution.length ? (
              <ResponsiveContainer width="100%" height="100%" minHeight={250}>
                <BarChart data={shelf_distribution} margin={{ top: 10, right: 8, left: -18, bottom: 4 }} barGap={6}>
                  {grid}
                  <XAxis dataKey="shelf_code" {...axis} tickMargin={10} />
                  <YAxis {...axis} allowDecimals={false} />
                  <Tooltip contentStyle={tooltip} cursor={{ fill: '#faf8f4' }} />
                  {dynamicShelfSeries.map((s) => (
                    <Bar
                      key={s.key}
                      dataKey={s.key}
                      name={s.label}
                      fill={s.color}
                      maxBarSize={36}
                      radius={[7, 7, 0, 0]}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-500">Shelf counts will appear after a shelf is assigned.</p>
            )}
          </div>
        </section>

        {/* Inventory Status Donut */}
        <section className="analysis-panel flex flex-col justify-between">
          <div>
            <h2>Inventory Status</h2>
            <p className="mt-0.5 text-xs text-slate-500">Live tag classification</p>
          </div>
          <div className="relative my-3 h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={distribution}
                  dataKey="count"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={70}
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={2}
                  isAnimationActive={false}
                >
                  {distribution.map((d) => (
                    <Cell key={d.name} fill={d.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltip} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <strong className="text-[28px] font-bold tabular-nums text-[#222222]">{classified}</strong>
              <small className="text-[13px] font-medium text-[#544f49]">Classified</small>
            </div>
          </div>
          <ul className="space-y-2 border-t border-slate-200 pt-3">
            {distribution.map((d) => (
              <li key={d.name} className="flex items-center gap-2.5 text-[13px] font-medium text-[#3f3b36]">
                <i className="chart-dot" style={{ background: d.color }} />
                <span>{d.name === 'Correctly Located' ? 'In Place' : d.name}</span>
                <strong className="ml-auto font-semibold tabular-nums text-[#222222]">{d.count}</strong>
              </li>
            ))}
          </ul>
        </section>

        {/* Discrepancy Timeline (Bar & Line Graph + Full History Button) */}
        <section className="analysis-panel">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2>Discrepancy Timeline</h2>
              <p className="mt-0.5 text-xs text-slate-500">Hourly in-place, misplaced, missing &amp; ambiguous counts</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="subnav" role="group" aria-label="Discrepancy timeline chart type">
                <button
                  type="button"
                  aria-pressed={timelineMode === 'bar'}
                  onClick={() => setTimelineMode('bar')}
                >
                  <BarChart3 size={14} />
                  <span>Bar</span>
                </button>
                <button
                  type="button"
                  aria-pressed={timelineMode === 'line'}
                  onClick={() => setTimelineMode('line')}
                >
                  <TrendingUp size={14} />
                  <span>Line</span>
                </button>
              </div>
              {hasModuleAccess('history') && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('history')}
                  className="action-secondary text-xs"
                >
                  <History size={14} className="text-[var(--action)]" />
                  <span>Full History</span>
                </button>
              )}
            </div>
          </div>
          <div className="chart-key mb-3">
            <span><i className="chart-dot" style={{ background: gc.in_place }} />In Place</span>
            <span><i className="chart-dot" style={{ background: gc.misplaced }} />Misplaced</span>
            <span><i className="chart-dot" style={{ background: gc.missing }} />Missing</span>
            <span><i className="chart-dot" style={{ background: gc.ambiguous }} />Ambiguous</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              {timelineMode === 'bar' ? (
                <BarChart data={discrepancy_trends} margin={{ top: 10, left: -18, right: 12, bottom: 4 }} barGap={3} barCategoryGap="20%">
                  {grid}
                  <XAxis dataKey="timestamp" {...axis} tickMargin={8} />
                  <YAxis {...axis} allowDecimals={false} />
                  <Tooltip
                    contentStyle={tooltip}
                    cursor={{ fill: '#faf8f4' }}
                    labelFormatter={(lbl) => (lbl === 'Current' ? 'Current (Live)' : `Hour: ${lbl}`)}
                  />
                  <Bar dataKey="in_place" name="In place" fill={gc.in_place} maxBarSize={18} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="misplaced" name="Misplaced" fill={gc.misplaced} maxBarSize={18} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="missing" name="Missing" fill={gc.missing} maxBarSize={18} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="ambiguous" name="Ambiguous" fill={gc.ambiguous} maxBarSize={18} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              ) : (
                <LineChart data={discrepancy_trends} margin={{ top: 10, left: -18, right: 14, bottom: 4 }}>
                  {grid}
                  <XAxis dataKey="timestamp" {...axis} tickMargin={8} />
                  <YAxis {...axis} allowDecimals={false} />
                  <Tooltip
                    contentStyle={tooltip}
                    labelFormatter={(lbl) => (lbl === 'Current' ? 'Current (Live)' : `Hour: ${lbl}`)}
                  />
                  <Line
                    type="monotone"
                    dataKey="in_place"
                    name="In place"
                    stroke={gc.in_place}
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#ffffff', stroke: gc.in_place, strokeWidth: 2 }}
                    activeDot={{ r: 5, fill: gc.in_place, stroke: '#ffffff', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="misplaced"
                    name="Misplaced"
                    stroke={gc.misplaced}
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#ffffff', stroke: gc.misplaced, strokeWidth: 2 }}
                    activeDot={{ r: 5, fill: gc.misplaced, stroke: '#ffffff', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="missing"
                    name="Missing"
                    stroke={gc.missing}
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#ffffff', stroke: gc.missing, strokeWidth: 2 }}
                    activeDot={{ r: 5, fill: gc.missing, stroke: '#ffffff', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="ambiguous"
                    name="Ambiguous"
                    stroke={gc.ambiguous}
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    dot={{ r: 3, fill: '#ffffff', stroke: gc.ambiguous, strokeWidth: 2 }}
                    activeDot={{ r: 5, fill: gc.ambiguous, stroke: '#ffffff', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>

        {/* Live Notifications & Optimization Insight */}
        <section className="analysis-panel flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h2>Live Notifications</h2>
                  {(kpis.misplaced + kpis.likely_missing + kpis.ambiguous) > 0 && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[13px] font-bold text-rose-700">
                      {kpis.misplaced + kpis.likely_missing + kpis.ambiguous}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">Active warehouse alerts &amp; hardware status</p>
              </div>
              {review && (
                <button
                  onClick={() => onNavigateTab('exceptions')}
                  className="rounded-full p-2 text-[var(--action)] transition-colors hover:bg-[var(--brand-tint)]"
                  aria-label="Open notifications and exceptions"
                >
                  <ArrowUpRight size={17} />
                </button>
              )}
            </div>

            <div className="mt-3 space-y-2.5">
              {kpis.misplaced > 0 && (
                <button
                  type="button"
                  onClick={() => review && onNavigateTab('exceptions', 'MISPLACED')}
                  className="w-full text-left rounded-xl border border-rose-200 bg-rose-50/90 p-3 transition hover:bg-rose-100/80 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800">
                      <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                      <span>Misplaced Product Alert</span>
                    </span>
                    <span className="font-mono text-xs font-bold text-rose-700">{kpis.misplaced}</span>
                  </div>
                  <p className="mt-1 text-[13px] text-rose-700">
                    {kpis.misplaced} tag{kpis.misplaced === 1 ? '' : 's'} detected on an unexpected shelf.
                  </p>
                </button>
              )}

              {kpis.likely_missing > 0 && (
                <button
                  type="button"
                  onClick={() => review && onNavigateTab('exceptions', 'LIKELY_MISSING')}
                  className="w-full text-left rounded-xl border border-amber-200 bg-amber-50/90 p-3 transition hover:bg-amber-100/70 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                      <Bell size={14} className="text-amber-600 shrink-0" />
                      <span>Likely Missing Stock</span>
                    </span>
                    <span className="font-mono text-xs font-bold text-amber-800">{kpis.likely_missing}</span>
                  </div>
                  <p className="mt-1 text-[13px] text-amber-800">
                    {kpis.likely_missing} expected tag{kpis.likely_missing === 1 ? '' : 's'} not observed recently.
                  </p>
                </button>
              )}

              {kpis.ambiguous > 0 && (
                <button
                  type="button"
                  onClick={() => review && onNavigateTab('exceptions', 'AMBIGUOUS')}
                  className="w-full text-left rounded-xl border border-[var(--peach)] bg-[var(--brand-tint)] p-3 transition hover:opacity-90 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#222222]">
                      <GitBranch size={14} className="text-[var(--action)] shrink-0" />
                      <span>Ambiguous Reader Overlap</span>
                    </span>
                    <span className="font-mono text-xs font-bold text-[var(--action)]">{kpis.ambiguous}</span>
                  </div>
                  <p className="mt-1 text-[13px] text-slate-600">
                    {kpis.ambiguous} tag{kpis.ambiguous === 1 ? '' : 's'} read across multiple zones.
                  </p>
                </button>
              )}

              {kpis.readers_online < kpis.readers_total && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800">
                      <Radio size={14} className="text-rose-600 shrink-0" />
                      <span>Reader Offline</span>
                    </span>
                    <span className="font-mono text-xs font-bold text-rose-700">
                      {kpis.readers_online}/{kpis.readers_total}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-rose-700">
                    {kpis.readers_total - kpis.readers_online} RFID reader offline — check gateway power.
                  </p>
                </div>
              )}

              {kpis.misplaced === 0 && kpis.likely_missing === 0 && kpis.ambiguous === 0 && kpis.readers_online >= kpis.readers_total && (
                <div className="rounded-2xl bg-[var(--inset)] p-4 text-sm">
                  <CheckCircle2 size={18} className="mb-2 text-[#0fbc5f]" />
                  <strong className="text-[#222222]">All clear — no active alerts</strong>
                  <p className="mt-1 text-xs text-slate-500">
                    {kpis.readers_online}/{kpis.readers_total} readers online · {kpis.accuracy_percentage}% shelf accuracy.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
