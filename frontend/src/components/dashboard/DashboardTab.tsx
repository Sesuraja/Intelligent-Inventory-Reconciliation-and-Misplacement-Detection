import { Package, CheckCircle2, MapPin, Search, GitBranch, ArrowUpRight, ClipboardCheck, Sparkles } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, AreaChart, Area } from 'recharts';
import type { DashboardSummary, NavigationTab } from '../../types';
import { useAppSettings } from '../../context/SettingsContext';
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
  'Ambiguous Location': '#ff4f05',
};

const shelfSeries = [
  { key: 'expected_count', label: 'Expected', color: '#ff4f05' },
  { key: 'observed_count', label: 'Observed', color: '#f59e0b' },
  { key: 'misplaced_count', label: 'Misplaced', color: '#dc2626' },
];

const axis = { stroke: '#6b655e', fontSize: 11, tickLine: false, axisLine: false };
const tooltip = {
  backgroundColor: '#ffffff',
  borderRadius: 14,
  border: '1px solid #eae6df',
  boxShadow: '0 8px 24px rgb(34 34 34 / 8%)',
  fontSize: 12.5,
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
  const { hasModuleAccess } = useAppSettings();
  if (!summary) return <LoadingState message="Loading warehouse inventory…" />;
  const { kpis, status_distribution, discrepancy_trends, shelf_distribution, latest_verifications } = summary;
  if (!kpis?.total_tags) {
    return (
      <section className="analysis-panel space-y-3 text-center">
        <Package className="mx-auto text-slate-500" />
        <h2>No registered RFID tags</h2>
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
    { label: 'Registered tags', count: kpis.total_tags, detail: kpis.total_products + ' master SKUs', icon: Package, iconColor: 'text-[#ff4f05]', barColor: '#ff4f05' },
    { label: 'In place', count: kpis.correctly_located, detail: 'On expected shelf', icon: CheckCircle2, iconColor: 'text-[#0fbc5f]', barColor: '#0fbc5f' },
    { label: 'Misplaced', count: kpis.misplaced, detail: 'Wrong shelf detected', icon: MapPin, iconColor: 'text-[#dc2626]', barColor: '#dc2626', filter: 'MISPLACED' },
    { label: 'Likely missing', count: kpis.likely_missing, detail: 'Awaiting check', icon: Search, iconColor: 'text-[#f59e0b]', barColor: '#f59e0b', filter: 'LIKELY_MISSING' },
    { label: 'Ambiguous', count: kpis.ambiguous, detail: 'Conflicting reads', icon: GitBranch, iconColor: 'text-[#ff702f]', barColor: '#ff702f', filter: 'AMBIGUOUS' },
  ];

  const distribution = status_distribution.map((item) => ({
    ...item,
    color: statusColors[item.name] || item.color,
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
                <Icon size={15} className={iconColor} />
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
              <h2>Shelf distribution</h2>
              <p className="mt-0.5 text-xs text-slate-500">Expected vs. observed &amp; misplaced items by rack</p>
            </div>
            <div className="chart-key">
              {shelfSeries.map((s) => (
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
                  {shelfSeries.map((s) => (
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
            <h2>Inventory status</h2>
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
              <strong className="text-2xl font-bold tabular-nums text-[#222222]">{classified}</strong>
              <small className="text-[11px] font-medium text-[#6b655e]">Classified</small>
            </div>
          </div>
          <ul className="space-y-2 border-t border-slate-200 pt-3">
            {distribution.map((d) => (
              <li key={d.name} className="flex items-center gap-2.5 text-xs text-[#6b655e]">
                <i className="chart-dot" style={{ background: d.color }} />
                <span>{d.name === 'Correctly Located' ? 'In place' : d.name}</span>
                <strong className="ml-auto font-semibold tabular-nums text-[#222222]">{d.count}</strong>
              </li>
            ))}
          </ul>
        </section>

        {/* Shift Discrepancy Timeline */}
        <section className="analysis-panel">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2>Shift discrepancy timeline</h2>
              <p className="mt-0.5 text-xs text-slate-500">In-place vs. misplaced trend over recent scans</p>
            </div>
            <div className="chart-key">
              <span><i className="chart-dot bg-[#0fbc5f]" />In place</span>
              <span><i className="chart-dot bg-[#dc2626]" />Misplaced</span>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={discrepancy_trends} margin={{ top: 8, left: -18, right: 12, bottom: 4 }}>
                <defs>
                  <linearGradient id="gradInPlace" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0fbc5f" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#0fbc5f" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="gradMisplaced" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#dc2626" stopOpacity={0.24} />
                    <stop offset="100%" stopColor="#dc2626" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                {grid}
                <XAxis dataKey="timestamp" {...axis} tickMargin={8} />
                <YAxis {...axis} allowDecimals={false} />
                <Tooltip contentStyle={tooltip} />
                <Area
                  type="monotone"
                  dataKey="in_place"
                  name="In place"
                  stroke="#0fbc5f"
                  fill="url(#gradInPlace)"
                  strokeWidth={2.25}
                  activeDot={{ r: 4, fill: '#0fbc5f', stroke: '#ffffff', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="misplaced"
                  name="Misplaced"
                  stroke="#dc2626"
                  fill="url(#gradMisplaced)"
                  strokeWidth={2.25}
                  activeDot={{ r: 4, fill: '#dc2626', stroke: '#ffffff', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Verification Feed & Optimization Insight */}
        <section className="analysis-panel flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2>Verification feed</h2>
                <p className="mt-0.5 text-xs text-slate-500">Recent operator shelf checks</p>
              </div>
              {review && (
                <button
                  onClick={() => onNavigateTab('exceptions')}
                  className="rounded-full p-2 text-[#ff4f05] transition-colors hover:bg-[#fff0e7]"
                  aria-label="Open verification and exceptions"
                >
                  <ArrowUpRight size={17} />
                </button>
              )}
            </div>
            {latest_verifications.length ? (
              <ul className="mt-3 divide-y divide-slate-200">
                {latest_verifications.map((v) => (
                  <li key={v.id} className="py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="truncate font-mono text-xs text-[#222222]">{v.epc}</strong>
                      <span className="status-pill tone-ok">{v.result}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {v.verified_by} · {new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                    {v.notes && <p className="mt-1 text-xs text-slate-600">{v.notes}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-4 rounded-2xl bg-[var(--inset)] p-4 text-sm">
                <ClipboardCheck size={18} className="mb-2 text-[#ff4f05]" />
                <strong className="text-[#222222]">No verifications yet</strong>
                <p className="mt-1 text-xs text-slate-500">Completed shelf checks appear here with the EPC and operator.</p>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#f4cbb4] bg-[#fff5ef] p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ff4f05]">
              <Sparkles size={14} />
              <span>AI Optimization Insight</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3f3b36]">
              {kpis.misplaced > 0 || kpis.ambiguous > 0
                ? `${kpis.misplaced + kpis.ambiguous} tag(s) need shelf verification. Review exceptions to keep shelf accuracy above 95%.`
                : 'All scanned shelves are balanced and within normal RFID read thresholds.'}
            </p>
            {review && (kpis.misplaced > 0 || kpis.ambiguous > 0) && (
              <button
                onClick={() => onNavigateTab('exceptions')}
                className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[#ff4f05] hover:underline"
              >
                <span>Review exceptions</span>
                <ArrowUpRight size={13} />
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
