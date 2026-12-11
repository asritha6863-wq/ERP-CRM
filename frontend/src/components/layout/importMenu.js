import { LayoutGrid, Box } from 'lucide-react';

// EXCEL IMPORT section of the sidebar: two plain rows
export const IMPORT_ITEMS = [
  { id: 'imp-import-hub', label: 'Import Hub', icon: LayoutGrid, group: 'hub', path: '/imports/hub', roles: ['ADMIN'] },
  { id: 'imp-bulk-stock', label: 'Bulk Stock Import', icon: Box, group: 'bulk', path: '/imports/bulk-stock', roles: ['ADMIN'] },
];
export const IMPORT_GROUPS = [
  { id: 'hub', label: 'Import Hub', icon: LayoutGrid, flat: true, match: (id) => id === 'imp-import-hub' },
  { id: 'bulk', label: 'Bulk Stock Import', icon: Box, flat: true, match: (id) => id === 'imp-bulk-stock' },
];
