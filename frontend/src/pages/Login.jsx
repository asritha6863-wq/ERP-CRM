import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import NishkaLogo from '../components/NishkaLogo.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate  = useNavigate();

  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [showPwd,  setShowPwd]  = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      await login(email.trim(), password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed. Please check your credentials.');
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen flex" style={{ background: '#f9fafb' }}>

      {/* Left panel: branding */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-center p-16 bg-brand-600">
        <div className="max-w-md">
          {/* The logo image has a solid background, so it sits on a white tile */}
          <div className="inline-flex bg-white rounded-xl px-5 py-4 shadow-sm">
            <NishkaLogo size="lg" />
          </div>
          <h1 className="mt-10 text-3xl font-semibold text-white leading-tight">
            Jewellery CRM<br />Management Suite
          </h1>
          <p className="mt-3 text-base text-brand-100 leading-relaxed">
            Leads, customers, sales pipeline and business analytics in one place.
          </p>

          <div className="mt-10 grid grid-cols-3 gap-3">
            {[['Leads', 'Pipeline'], ['Customers', '360°'], ['Analytics', 'Live']].map(([a, b]) => (
              <div key={a} className="rounded-xl p-3 bg-white/10 border border-white/15">
                <p className="text-sm font-semibold text-white">{a}</p>
                <p className="text-xs mt-0.5 text-brand-100">{b}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel — form */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">

          {/* Mobile logo */}
          <div className="lg:hidden mb-8 flex justify-center">
            <NishkaLogo size="lg" />
          </div>

          <div className="bg-white rounded-xl shadow-card p-8 border border-gray-200">
            <div className="mb-7">
              <h2 className="text-2xl font-bold text-gray-900">Welcome back</h2>
              <p className="text-sm text-gray-400 mt-1">Sign in to your CRM account</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5 tracking-wide uppercase">Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="admin@jewellerycrm.com"
                  className="input"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5 tracking-wide uppercase">Password</label>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="input pr-11"
                  />
                  <button type="button" onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1">
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl text-sm font-bold text-white transition-all disabled:opacity-70"
                style={{ background: loading ? '#f9a8cd' : '#db2777' }}
              >
                {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Signing in…</> : 'Sign In'}
              </button>
            </form>

            <p className="text-center text-xs text-gray-400 mt-6">
              Nishka CRM · Momentous Jewellery Management
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
