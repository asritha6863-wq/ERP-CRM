import { useState, useEffect, useCallback } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  LineChart, Line, PieChart, Pie, Cell,
} from 'recharts';
import { IndianRupee, Briefcase, Target, Users } from 'lucide-react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useGlobalFilter } from '../context/GlobalFilterContext.jsx';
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
