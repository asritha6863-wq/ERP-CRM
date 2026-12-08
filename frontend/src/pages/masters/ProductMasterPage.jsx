import { useParams, Navigate } from 'react-router-dom';
import { Package } from 'lucide-react';
import CRMMasterScreen from './CRMMasterScreen.jsx';
import { PRODUCT_MASTER_CONFIGS } from './configs.jsx';

// /masters/items/:kind → the matching Products & Items master screen
export default function ProductMasterPage() {
  const { kind } = useParams();
  const config = PRODUCT_MASTER_CONFIGS[kind];
  if (!config) return <Navigate to="/dashboard" replace />;
  // key={kind} gives each master a fresh screen (search box, page number) when switching between them
  return <CRMMasterScreen key={kind} config={{ ...config, icon: Package }} />;
}
