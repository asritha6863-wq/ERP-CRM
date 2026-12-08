import { useParams, Navigate } from 'react-router-dom';
import { CircleDollarSign, Construction } from 'lucide-react';
import { financeTitle } from '../../components/layout/financeMenu.js';

// Placeholder for Finance screens that are not built yet
export default function FinancePlaceholderPage() {
  const { page } = useParams();
  const title = financeTitle(page);
  if (!title) return <Navigate to="/dashboard" replace />;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0"><CircleDollarSign className="w-5 h-5 text-white" /></div>
        <div>
          <div className="flex items-center gap-2">
            <h1>{title}</h1>
            <span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">Finance</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">Accounts and finance module</p>
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-soft py-16 flex flex-col items-center justify-center gap-3 text-center px-6">
        <Construction className="w-10 h-10 text-gray-300" />
        <p className="text-base font-semibold text-gray-800">{title} is coming soon</p>
        <p className="text-sm text-gray-500 max-w-md">This screen is part of the new Finance module and will be built next.</p>
      </div>
    </div>
  );
}
