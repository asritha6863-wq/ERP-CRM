import { useParams, Navigate } from 'react-router-dom';
import { Archive, Construction } from 'lucide-react';
import { inventoryItem, INVENTORY_GROUPS } from '../../components/layout/inventoryMenu.js';

// Placeholder for Inventory screens that are not built yet
export default function InventoryPlaceholderPage() {
  const { page } = useParams();
  const item = inventoryItem(page);
  if (!item) return <Navigate to="/dashboard" replace />;
  const group = INVENTORY_GROUPS.find((g) => g.id === item.group)?.label;
  const Icon = item.icon || Archive;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0"><Icon className="w-5 h-5 text-white" /></div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1>{item.label}</h1>
            <span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">Inventory · {group}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">Stock, hallmarking and repairs module</p>
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-soft py-16 flex flex-col items-center justify-center gap-3 text-center px-6">
        <Construction className="w-10 h-10 text-gray-300" />
        <p className="text-base font-semibold text-gray-800">{item.label} is coming soon</p>
        <p className="text-sm text-gray-500 max-w-md">This screen is part of the new Inventory module and will be built next.</p>
      </div>
    </div>
  );
}
