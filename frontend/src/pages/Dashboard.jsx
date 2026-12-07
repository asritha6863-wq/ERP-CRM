import { useState, useEffect, useCallback } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  LineChart, Line, PieChart, Pie, Cell,
} from 'recharts';
import { IndianRupee, Briefcase, Target, Users, PhoneCall, CheckSquare, Phone, Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useGlobalFilter } from '../context/GlobalFilterContext.jsx';
import { useTabs } from '../context/TabContext.jsx';
import KpiCard from '../components/ui/KpiCard.jsx';
import ChartCard from '../components/ui/ChartCard.jsx';

const PERIODS = ['7D', '30D', '90D', 'YEAR'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SENTIMENT_COLORS = { POSITIVE: '#10b981', NEUTRAL: '#94a3b8', NEGATIVE: '#ef4444' };

const inr  = (n) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
const lakh = (n) => `₹${((n || 0) / 100000).toFixed(2)}L`;

export default function Dashboard() {
  const { user } = useAuth();
  const { globalParams } = useGlobalFilter();
  const [period, setPeriod]   = useState('30D');
  const [crm, setCrm]         = useState(null);
  const [sales, setSales]     = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const fetchData = useCallback(async () => {
    setLoading(true); setError('');
    const params = { ...globalParams, period };
    const [crmRes, salesRes] = await Promise.allSettled([
      api.get('/analytics/crm', { params }),
      api.get('/analytics/sales-performance', { params }),
    ]);
    if (crmRes.status === 'fulfilled') setCrm(crmRes.value.data);
    else setError(crmRes.reason?.response?.data?.error || 'Failed to load dashboard');
    // Sales performance is secondary; the dashboard still renders without it
    setSales(salesRes.status === 'fulfilled' ? salesRes.value.data : null);
    setLoading(false);
  }, [globalParams, period]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Pending calls & today's tasks ──────────────────────
  const navigate    = useNavigate();
  const { openTab } = useTabs();
  const todayStr    = new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
  const [calls, setCalls]         = useState({ data: [], total: 0 });
  const [tasks, setTasks]         = useState({ data: [], total: 0 });
  const [workLoading, setWorkLoading] = useState(false);
  const [workError, setWorkError]     = useState('');

  const fetchWork = useCallback(async () => {
    setWorkLoading(true); setWorkError('');
    const [c, t] = await Promise.allSettled([
      // Open leads with a follow-up due today or earlier, plus leads nobody has contacted yet
      api.get('/leads', { params: { ...globalParams, view: 'pendingCalls', today: todayStr, limit: 8 } }),
      api.get('/tasks', { params: { branchId: globalParams.branchId, view: 'today', limit: 20 } }),
    ]);
    if (c.status === 'fulfilled') setCalls({ data: c.value.data.data, total: c.value.data.total });
    if (t.status === 'fulfilled') setTasks({ data: t.value.data.data, total: t.value.data.total });
    if (c.status === 'rejected' || t.status === 'rejected') setWorkError('Some items could not be loaded');
    setWorkLoading(false);
  }, [globalParams, todayStr]);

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

  const funnel   = crm?.funnel;
  const monthly  = crm ? crm.monthly.map((value, i) => ({ month: MONTHS[i], value })) : [];
  const stages   = crm?.distribution || [];
  const mood     = (crm?.behavioral || []).filter((b) => b.count > 0);
  const topReps  = (sales?.leaderboard || []).slice(0, 5);

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Welcome{user?.name ? `, ${user.name}` : ''}. Here is how your pipeline is doing.
          </p>
        </div>
        <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-xl p-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors ${
                period === p ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-100'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3">{error}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Total Pipeline" icon={IndianRupee} colorClass="bg-indigo-500" loading={loading && !crm}
          value={crm ? lakh(crm.totalPipeline) : null}
          subtitle={crm ? `${crm.activePipelineDeals} open deals` : ''}
        />
        <KpiCard
          title="Total Leads" icon={Users} colorClass="bg-blue-500" loading={loading && !crm}
          value={funnel?.totalLeads}
          subtitle={funnel ? `${funnel.qualifiedLeads} qualified` : ''}
        />
        <KpiCard
          title="Closed Won" icon={Briefcase} colorClass="bg-emerald-500" loading={loading && !crm}
          value={funnel?.closedWon}
          subtitle={funnel ? `of ${funnel.pipelineDeals} deals` : ''}
        />
        <KpiCard
          title="Conversion Rate" icon={Target} colorClass="bg-amber-500" loading={loading && !crm}
          value={funnel ? `${funnel.conversionRate.toFixed(1)}%` : null}
          subtitle="leads to closed won"
        />
      </div>

      {workError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 text-amber-700 text-sm px-4 py-2">{workError}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pending Calls */}
        <WorkPanel
          icon={PhoneCall} title="Pending Calls" count={calls.total}
          subtitle="Follow-ups due and leads not contacted yet"
          onViewAll={() => go('pending-calls', 'Pending Calls', '/pending-calls')}
          loading={workLoading} empty={calls.data.length === 0} emptyText="No pending calls"
        >
          {calls.data.map((l) => {
            const due     = l.followUpDate ? String(l.followUpDate).slice(0, 10) : '';
            const overdue = due && due < todayStr;
            return (
              <li key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                <button onClick={() => go(`lead-${l.id}`, `${l.firstName} ${l.lastName}`.trim(), `/leads/${l.id}`)}
                  className="min-w-0 text-left">
                  <p className="text-sm font-medium text-gray-800 truncate">{`${l.firstName} ${l.lastName}`.trim()}</p>
                  <p className="text-xs text-gray-400 truncate">
                    {[l.area, l.assignedTo?.name].filter(Boolean).join(' · ') || '—'}
                  </p>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                    !due ? 'bg-gray-100 text-gray-600' : overdue ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'
                  }`}>
                    {!due ? 'Not contacted' : overdue ? `Overdue · ${due}` : 'Today'}
                  </span>
                  {l.phone && (
                    <a href={`tel:${l.phone}`} title={`Call ${l.phone}`}
                      className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100">
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </WorkPanel>

        {/* Today's Tasks */}
        <WorkPanel
          icon={CheckSquare} title="Today's Tasks" count={tasks.total}
          subtitle="Tick a task to mark it done"
          onViewAll={() => go('tasks', 'Tasks', '/activity/tasks')}
          loading={workLoading} empty={tasks.data.length === 0} emptyText="No tasks due today"
        >
          {tasks.data.map((t) => {
            const who = t.lead ? `${t.lead.firstName} ${t.lead.lastName}`.trim()
                      : t.contact ? `${t.contact.firstName} ${t.contact.lastName}`.trim() : '';
            return (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <button onClick={() => completeTask(t)} title="Mark as done"
                  className="w-5 h-5 shrink-0 rounded-md border-2 border-gray-300 hover:border-emerald-500 hover:bg-emerald-50 flex items-center justify-center group">
                  <Check className="w-3 h-3 text-emerald-600 opacity-0 group-hover:opacity-100" />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-800 truncate">{t.title}</p>
                  <p className="text-xs text-gray-400 truncate">{[who, t.assignedTo?.name].filter(Boolean).join(' · ') || '—'}</p>
                </div>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                  t.priority === 'HIGH' ? 'bg-red-50 text-red-600' : t.priority === 'LOW' ? 'bg-gray-100 text-gray-500' : 'bg-blue-50 text-blue-600'
                }`}>
                  {t.priority}
                </span>
              </li>
            );
          })}
        </WorkPanel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <ChartCard
            title={`Won Revenue by Month (${crm?.year ?? ''})`} subtitle="Value of deals closed won"
            loading={loading && !crm} isEmpty={!monthly.some((m) => m.value > 0)}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 100000).toFixed(0)}L`} />
                <Tooltip formatter={(v) => inr(v)} />
                <Line type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        <ChartCard
          title="Lead Sentiment" subtitle="Leads in selected period"
          loading={loading && !crm} isEmpty={mood.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={mood} dataKey="count" nameKey="label" innerRadius={50} outerRadius={80} paddingAngle={2}>
                {mood.map((m) => <Cell key={m.label} fill={SENTIMENT_COLORS[m.label]} />)}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard
          title="Open Pipeline by Stage" subtitle="Deal value per stage"
          loading={loading && !crm} isEmpty={stages.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stages}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="stage" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 100000).toFixed(0)}L`} />
              <Tooltip formatter={(v) => inr(v)} />
              <Bar dataKey="value" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="text-sm font-semibold text-gray-800">Top Performers</h3>
          <p className="text-xs text-gray-500 mt-0.5 mb-4">Ranked by sales in selected period</p>
          {topReps.length === 0 ? (
            <p className="text-sm text-gray-400 py-10 text-center">
              {loading ? 'Loading…' : 'No sales data for this period'}
            </p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {topReps.map((r, i) => (
                <li key={r.id ?? r.name ?? i} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="text-gray-800">
                    <span className="text-gray-400 mr-2">{i + 1}.</span>{r.name}
                  </span>
                  <span className="font-semibold text-gray-900">{inr(r.sales)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// Card with a header (icon, title, count, "View all") and a list body
function WorkPanel({ icon: Icon, title, subtitle, count, onViewAll, loading, empty, emptyText, children }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gray-900 flex items-center justify-center">
            <Icon className="w-4 h-4 text-white" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-800">
              {title}
              <span className="ml-2 text-xs font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">{count}</span>
            </h3>
            <p className="text-xs text-gray-500">{subtitle}</p>
          </div>
        </div>
        <button onClick={onViewAll} className="text-xs font-semibold text-pink-600 hover:text-pink-700 shrink-0">View all</button>
      </div>
      {loading && empty ? (
        <p className="text-sm text-gray-400 py-8 text-center">Loading�</p>
      ) : empty ? (
        <p className="text-sm text-gray-400 py-8 text-center">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-gray-100 max-h-80 overflow-y-auto">{children}</ul>
      )}
    </div>
  );
}
