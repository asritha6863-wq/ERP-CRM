import { useParams, Navigate } from 'react-router-dom';
import CatalogMasterScreen from './CatalogMasterScreen.jsx';
import { CATALOG_MASTER_SCREENS } from './configs.jsx';

// /masters/items/:kind → the matching Products & Items master screen
export default function ProductMasterPage() {
  const { kind } = useParams();
  const config = CATALOG_MASTER_SCREENS[kind];
  if (!config) return <Navigate to="/dashboard" replace />;
  // key={kind} gives each master a fresh screen (search box, page number) when switching between them
  return <CatalogMasterScreen key={kind} config={config} />;
}
