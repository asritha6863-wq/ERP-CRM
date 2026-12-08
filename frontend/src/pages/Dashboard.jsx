import { useState, useEffect, useCallback } from 'react';
import {
  ComposedChart, BarChart, Bar, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell,
} from 'recharts';
import {
  Users, Briefcase, Trophy, PhoneCall, CheckSquare, Phone, Check, ArrowUpRight, ArrowDownRight,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useGlobalFilter } from '../context/GlobalFilterContext.jsx';
import { useTabs } from '../context/TabContext.jsx';

const PERIODS = ['7D', '30D', '90D', 'YEAR'];
const MONTHS  = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PINK    = '#db2777';
const SENTIMENT = [
  { key: 'POSITIVE', label: 'Positive', color: '#10b981' },
  { key: 'NEUTRAL',  label: 'Neutral',  color: '#60a5fa' },
  { key: 'NEGATIVE', label: 'Negative', color: '#f59e0b' },
];

const inr  = (n) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
const lakh = (n) => `₹${((n || 0) / 100000).toFixed(2)}L`;
const pct  = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const fullName = (x) => `${x?.firstName || ''} ${x?.lastName || ''}`.trim();

// "08:42" for today, "12 Mar" for earlier days
function when(iso) {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

const ACTIVITY_LABEL = {
  CREATED: 'New lead', CALL: 'Call', NOTE: 'Note', VISIT: 'Visit',
  STATUS_CHANGE: 'Status', STAGE_CHANGE: 'Stage', ASSIGNMENT_CHANGE: 'Assigned',
};

export default function Dashboard() {
  const { user } = useAuth();
  const { globalParams } = useGlobalFilter();
  const navigate    = useNavigate();
  const { openTab } = useTabs();
  const todayStr    = new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD

  const [period, setPeriod]   = useState('30D');
  const [crm, setCrm]         = useState(null);
  const [sales, setSales]     = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const [calls, setCalls]       = useState({ data: [], total: 0 });
  const [tasks, setTasks]       = useState({ data: [], total: 0 });
  const [activity, setActivity] = useState(null);   // null = not loaded / unavailable
  const [workLoading, setWorkLoading] = useState(false);
  const [workError, setWorkError]     = useState('');

  const fetchStats = useCallback(async () => {
    setLoading(true); setError('');
    const params = { ...globalParams, period };
    const [crmRes, salesRes] = await Promise.allSettled([
      api.get('/analytics/crm', { params }),
      api.get('/analytics/sales-performance', { params }),
    ]);
    if (crmRes.status === 'fulfilled') setCrm(crmRes.value.data);
    else setError(crmRes.reason?.response?.data?.error || 'Failed to load dashboard');
    setSales(salesRes.status === 'fulfilled' ? salesRes.value.data : null);
    setLoading(false);
  }, [globalParams, period]);

  const fetchWork = useCallback(async () => {
    setWorkLoading(true); setWorkError('');
    const [c, t, a] = await Promise.allSettled([
      api.get('/leads', { params: { ...globalParams, view: 'pendingCalls', today: todayStr, limit: 6 } }),
      api.get('/tasks', { params: { branchId: globalParams.branchId, view: 'today', limit: 20 } }),
      api.get('/leads/recent-activity', { params: { branchId: globalParams.branchId, limit: 8 } }),
    ]);
    if (c.status === 'fulfilled') setCalls({ data: c.value.data.data, total: c.value.data.total });
    if (t.status === 'fulfilled') setTasks({ data: t.value.data.data, total: t.value.data.total });
    setActivity(a.status === 'fulfilled' && Array.isArray(a.value.data) ? a.value.data : null);
    if (c.status === 'rejected' || t.status === 'rejected') setWorkError('Some items could not be loaded');
    setWorkLoading(false);
  }, [globalParams, todayStr]);

  useEffect(() => { fetchStats(); }, [fetchStats]);
  useEffect(() => { fetchWork(); }, [fetchWork]);

  const go = (id, label, path) => { openTab({ id, label, path }); navigate(path); };

  const completeTask = async (task) => {
    try {
      await api.put(`/tasks/${task.id}`, { status: 'DONE' });
      setTasks((s) => ({ data: s.data.filter((x) => x.id !== task.id), total: Math.max(0, s.total - 1) }));
    } catch (err) {
      setWorkError(err.response?.data?.error || 'Could not update task');
    }
  };

  // ── Derived numbers ────────────────────────────────────
  const f       = crm?.funnel;
  const monthly = Array.isArray(crm?.monthly) ? crm.monthly.map((value, i, all) => {
    // Trend line: average of this month and the two before it
    const win = all.slice(Math.max(0, i - 2), i + 1);
    return { month: MONTHS[i], value, trend: win.reduce((s, v) => s + v, 0) / win.length };
  }) : [];
  const m       = new Date().getMonth();
  const thisMon = crm?.monthly?.[m] || 0;
  const lastMon = m > 0 ? crm?.monthly?.[m - 1] || 0 : 0;
  const yearSum = (crm?.monthly || []).reduce((s, v) => s + v, 0);
  const change  = lastMon > 0 ? ((thisMon - lastMon) / lastMon) * 100 : null;
  const stages  = crm?.distribution || [];
  const mood    = SENTIMENT.map((s) => ({ ...s, count: (crm?.behavioral || []).find((b) => b.label === s.key)?.count || 0 }));
  const moodSum = mood.reduce((s, x) => s + x.count, 0);
  const topReps = (sales?.leaderboard || []).slice(0, 5);
  const statsLoading = loading && !crm;

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1>Dashboard</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Welcome back{user?.name ? `, ${user.name}` : ''}. Here is how your business is doing.
          </p>
        </div>
        <div className="flex items-center gap-1 bg-white rounded-xl p-1 shadow-soft">
          {PERIODS.map((p) => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                period === p ? 'bg-brand-600 text-white' : 'text-gray-500 hover:bg-brand-50 hover:text-brand-700'
              }`}>
              {p}
            </button>
          ))}
        </div>
      </div>

      {error     && <Alert tone="red">{error}</Alert>}
      {workError && <Alert tone="amber">{workError}</Alert>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* ── Left: KPIs + revenue ───────────────────────── */}
        <div className="xl:col-span-9 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <RingCard icon={Users} tile="bg-brand-600" ring={PINK} loading={statsLoading}
              title="Total Leads" total={f?.totalLeads} sub={`${f?.qualifiedLeads ?? 0} qualified`}
              value={pct(f?.qualifiedLeads, f?.totalLeads)} />
            <RingCard icon={Briefcase} tile="bg-sky-500" ring="#0ea5e9" loading={statsLoading}
              title="Open Deals" total={crm?.activePipelineDeals} sub={`${lakh(crm?.totalPipeline)} pipeline`}
              value={pct(crm?.activePipelineDeals, f?.pipelineDeals)} />
            <RingCard icon={Trophy} tile="bg-emerald-600" ring="#059669" loading={statsLoading}
              title="Closed Won" total={f?.closedWon} sub={`${(f?.conversionRate ?? 0).toFixed(1)}% conversion`}
              value={Math.round(f?.conversionRate || 0)} />
          </div>

          <Card title={`Revenue Analytics${crm?.year ? ` · ${crm.year}` : ''}`} subtitle="Won deal value by month, with 3-month trend">
            <div className="h-64 sm:h-72">
              {statsLoading ? <Skeleton /> : !monthly.some((x) => x.value > 0) ? <Empty text="No won deals yet this year" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f1f5" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false}
                      tickFormatter={(v) => `${(v / 100000).toFixed(0)}L`} width={36} />
                    <Tooltip formatter={(v, k) => [inr(v), k === 'trend' ? 'Trend' : 'Won revenue']} cursor={{ fill: '#fdf2f7' }} />
                    <Bar dataKey="value" fill={PINK} radius={[6, 6, 0, 0]} barSize={18} />
                    <Line type="monotone" dataKey="trend" stroke="#10b981" strokeWidth={2.5} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
              <MiniStat label="This Month" value={inr(thisMon)} change={change} />
              <MiniStat label="Last Month" value={inr(lastMon)} />
              <MiniStat label="This Year"  value={inr(yearSum)} />
            </div>
          </Card>
        </div>

        {/* ── Right: recent activity ─────────────────────── */}
        <Card className="xl:col-span-3" title="Recent Activity" subtitle="Latest updates on leads">
          {activity === null ? (
            <Empty text={workLoading ? 'Loading…' : 'Activity will show here once the backend is updated'} />
          ) : activity.length === 0 ? (
            <Empty text="No activity yet" />
          ) : (
            <ol className="relative max-h-[34rem] overflow-y-auto pr-1">
              {activity.map((a, i) => (
                <li key={a.id} className="flex gap-3">
                  <span className="w-11 shrink-0 text-xs font-medium text-gray-500 pt-0.5 text-right">{when(a.createdAt)}</span>
                  <span className="relative flex flex-col items-center">
                    <span className={`w-2.5 h-2.5 rounded-full mt-1.5 ring-4 ${i === 0 ? 'bg-brand-600 ring-brand-100' : 'bg-gray-300 ring-gray-100'}`} />
                    {i < activity.length - 1 && <span className="flex-1 w-px bg-gray-200 my-1" />}
                  </span>
                  <button onClick={() => a.lead && go(`lead-${a.lead.id}`, fullName(a.lead), `/leads/${a.lead.id}`)}
                    className="flex-1 min-w-0 pb-4 text-left">
                    <p className="text-sm font-semibold text-gray-800 truncate">
                      {fullName(a.lead) || 'Lead'}
                      <span className="ml-1.5 text-[11px] font-medium text-brand-600">{ACTIVITY_LABEL[a.type] || a.type}</span>
                    </p>
                    <p className="text-xs text-gray-500 line-clamp-2">{a.description}</p>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      {/* ── Daily work + sales mix ─────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        <Card title="Pending Calls" count={calls.total} subtitle="Due follow-ups and new leads"
          action={{ label: 'View all', onClick: () => go('pending-calls', 'Pending Calls', '/pending-calls') }}>
          <List loading={workLoading} empty={calls.data.length === 0} emptyText="No pending calls">
            {calls.data.map((l) => {
              const due = l.followUpDate ? String(l.followUpDate).slice(0, 10) : '';
              const badge = !due ? ['Not contacted', 'bg-gray-100 text-gray-600']
                : due < todayStr ? ['Overdue', 'bg-red-50 text-red-600'] : ['Today', 'bg-amber-50 text-amber-700'];
              return (
                <li key={l.id} className="flex items-center gap-3 py-2.5">
                  <Avatar name={fullName(l)} />
                  <button onClick={() => go(`lead-${l.id}`, fullName(l), `/leads/${l.id}`)} className="min-w-0 flex-1 text-left">
                    <p className="text-sm font-medium text-gray-800 truncate">{fullName(l)}</p>
                    <p className="text-xs text-gray-400 truncate">{[l.area, l.assignedTo?.name].filter(Boolean).join(' · ') || '—'}</p>
                  </button>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${badge[1]}`}>{badge[0]}</span>
                  {l.phone && (
                    <a href={`tel:${l.phone}`} title={`Call ${l.phone}`}
                      className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 flex items-center justify-center shrink-0">
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                  )}
                </li>
              );
            })}
          </List>
        </Card>

        <Card title="Today's Tasks" count={tasks.total} subtitle="Tick a task to mark it done"
          action={{ label: 'View all', onClick: () => go('tasks', 'Tasks', '/activity/tasks') }}>
          <List loading={workLoading} empty={tasks.data.length === 0} emptyText="No tasks due today">
            {tasks.data.map((t) => {
              const who = t.lead ? fullName(t.lead) : t.contact ? fullName(t.contact) : '';
              return (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <button onClick={() => completeTask(t)} title="Mark as done"
                    className="group w-5 h-5 shrink-0 rounded-md border-2 border-gray-300 hover:border-emerald-500 hover:bg-emerald-50 flex items-center justify-center">
                    <Check className="w-3 h-3 text-emerald-600 opacity-0 group-hover:opacity-100" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-800 truncate">{t.title}</p>
                    <p className="text-xs text-gray-400 truncate">{[who, t.assignedTo?.name].filter(Boolean).join(' · ') || '—'}</p>
                  </div>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                    t.priority === 'HIGH' ? 'bg-red-50 text-red-600' : t.priority === 'LOW' ? 'bg-gray-100 text-gray-500' : 'bg-brand-50 text-brand-700'
                  }`}>{t.priority}</span>
                </li>
              );
            })}
          </List>
        </Card>

        <Card title="Lead Sentiment" subtitle="Leads in the selected period" className="md:col-span-2 xl:col-span-1">
          {statsLoading ? <div className="h-56"><Skeleton /></div> : moodSum === 0 ? <div className="h-56"><Empty text="No leads in this period" /></div> : (
            <>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={mood.filter((x) => x.count > 0)} dataKey="count" nameKey="label"
                      innerRadius="62%" outerRadius="88%" paddingAngle={3} stroke="none">
                      {mood.filter((x) => x.count > 0).map((x) => <Cell key={x.key} fill={x.color} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex justify-center gap-4 mt-2 flex-wrap">
                {mood.map((x) => (
                  <span key={x.key} className="flex items-center gap-1.5 text-xs text-gray-600">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: x.color }} />
                    {x.label} <span className="text-gray-400">{pct(x.count, moodSum)}%</span>
                  </span>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>

      {/* ── Pipeline + people ──────────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <Card className="xl:col-span-2" title="Open Pipeline by Stage" subtitle="Deal value in each stage">
          <div className="h-64">
            {statsLoading ? <Skeleton /> : stages.length === 0 ? <Empty text="No open deals" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stages} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f1f5" vertical={false} />
                  <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false}
                    tickFormatter={(v) => `${(v / 100000).toFixed(0)}L`} width={36} />
                  <Tooltip formatter={(v) => inr(v)} cursor={{ fill: '#fdf2f7' }} />
                  <Bar dataKey="value" fill="#f472ab" radius={[6, 6, 0, 0]} barSize={28} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card title="Top Performers" subtitle="Ranked by sales in the selected period">
          <List loading={loading && !sales} empty={topReps.length === 0} emptyText="No sales data for this period">
            {topReps.map((r, i) => (
              <li key={r.id ?? r.name ?? i} className="flex items-center gap-3 py-2.5">
                <span className={`w-6 text-xs font-bold text-center ${i === 0 ? 'text-brand-600' : 'text-gray-400'}`}>{i + 1}</span>
                <Avatar name={r.name} />
                <span className="flex-1 text-sm font-medium text-gray-800 truncate">{r.name}</span>
                <span className="text-sm font-semibold text-gray-900">{inr(r.sales)}</span>
              </li>
            ))}
          </List>
        </Card>
      </div>
    </div>
  );
}

// ── Building blocks ──────────────────────────────────────

function Card({ title, subtitle, count, action, className = '', children }) {
  return (
    <section className={`bg-white rounded-2xl shadow-soft p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-gray-900">
            {title}
            {count !== undefined && (
              <span className="ml-2 align-middle text-xs font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full">{count}</span>
            )}
          </h3>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        {action && (
          <button onClick={action.onClick} className="text-xs font-semibold text-brand-600 hover:text-brand-700 shrink-0">{action.label}</button>
        )}
      </div>
      {children}
    </section>
  );
}

// KPI card: coloured icon tile, title and sub-line on the left; progress ring with the total on the right
function RingCard({ icon: Icon, tile, ring, title, total, sub, value, loading }) {
  const r = 30, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="bg-white rounded-2xl shadow-soft p-5 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <span className={`inline-flex w-10 h-10 rounded-xl ${tile} text-white items-center justify-center`}>
          <Icon className="w-5 h-5" />
        </span>
        <p className="mt-4 text-sm font-semibold text-gray-900">{title}</p>
        <p className="text-xs text-gray-400 mt-0.5 truncate">{loading ? '…' : sub}</p>
      </div>
      <div className="relative w-[84px] h-[84px] shrink-0">
        <svg viewBox="0 0 76 76" className="w-full h-full -rotate-90">
          <circle cx="38" cy="38" r={r} fill="none" stroke="#f1f1f5" strokeWidth="7" />
          <circle cx="38" cy="38" r={r} fill="none" stroke={ring} strokeWidth="7" strokeLinecap="round"
            strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: 'stroke-dashoffset .6s ease' }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] text-gray-400 leading-none">Total</span>
          <span className="text-lg font-bold text-gray-900 leading-tight">{loading ? '…' : (total ?? 0).toLocaleString('en-IN')}</span>
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value, change }) {
  const up = change !== null && change !== undefined && change >= 0;
  return (
    <div className="rounded-xl bg-gray-50 px-4 py-3">
      <p className="text-lg font-bold text-gray-900">{value}</p>
      <div className="flex items-center justify-between mt-0.5">
        <span className="text-xs text-gray-500">{label}</span>
        {change !== null && change !== undefined && (
          <span className={`flex items-center text-xs font-semibold ${up ? 'text-emerald-600' : 'text-red-500'}`}>
            {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
            {Math.abs(change).toFixed(1)}%
          </span>
        )}
      </div>
    </div>
  );
}

function Avatar({ name }) {
  return (
    <span className="w-8 h-8 rounded-full bg-brand-50 text-brand-700 text-xs font-semibold flex items-center justify-center shrink-0">
      {(name || '?').trim()[0]?.toUpperCase() || '?'}
    </span>
  );
}

function List({ loading, empty, emptyText, children }) {
  if (loading && empty) return <p className="text-sm text-gray-400 py-8 text-center">Loading…</p>;
  if (empty) return <p className="text-sm text-gray-400 py-8 text-center">{emptyText}</p>;
  return <ul className="divide-y divide-gray-100 -my-2.5 max-h-80 overflow-y-auto">{children}</ul>;
}

const Skeleton = () => <div className="w-full h-full rounded-xl bg-gray-50 animate-pulse" />;
const Empty = ({ text }) => <div className="w-full h-full min-h-[8rem] flex items-center justify-center text-sm text-gray-400 text-center px-4">{text}</div>;

function Alert({ tone, children }) {
  const cls = tone === 'red' ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-700';
  return <div className={`rounded-xl border text-sm px-4 py-2.5 ${cls}`}>{children}</div>;
}
