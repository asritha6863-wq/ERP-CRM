import { useParams, Navigate } from 'react-router-dom';
import { ShoppingCart, Construction } from 'lucide-react';
import { salesItem, SALES_GROUPS } from '../../components/layout/salesMenu.js';

// Placeholder for Sales screens that are not built yet
export default function SalesPlaceholderPage() {
  const { page } = useParams();
  const item = salesItem(page);
  if (!item) return <Navigate to="/dashboard" replace />;
  const group = SALES_GROUPS.find((g) => g.id === item.group)?.label;
  const Icon = item.icon || ShoppingCart;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0"><Icon className="w-5 h-5 text-white" /></div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1>{item.label}</h1>
            <span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">Sales · {group}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">Billing, collections and customer module</p>
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-soft py-16 flex flex-col items-center justify-center gap-3 text-center px-6">
        <Construction className="w-10 h-10 text-gray-300" />
        <p className="text-base font-semibold text-gray-800">{item.label} is coming soon</p>
        <p className="text-sm text-gray-500 max-w-md">This screen is part of the new Sales module and will be built in a later batch.</p>
      </div>
    </div>
  );
}
