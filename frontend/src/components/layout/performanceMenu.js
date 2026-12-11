import { Target, TrendingUp, Award, CreditCard, Percent, Activity } from 'lucide-react';

// PERFORMANCE section of the sidebar. [group, id, label, icon]; order is the order shown in the menu.
const ITEMS = [
  ['goals',      'staff-targets',    'Staff Targets',            Target],
  ['goals',      'branch-targets',   'Branch Targets',           TrendingUp],
  ['incentives', 'incentive-setup',  'Incentive Setup',          Award],
  ['reports',    'staff-incentives', 'Staff Incentives Report',  CreditCard],
];
export const PERFORMANCE_GROUPS = [
  { id: 'goals',      label: 'Goals & Targets', icon: Target,   match: (id) => id.startsWith('prf-goals-') },
  { id: 'incentives', label: 'Incentive Setup', icon: Percent,  match: (id) => id.startsWith('prf-incentives-') },
  { id: 'reports',    label: 'Reports',         icon: Activity, match: (id) => id.startsWith('prf-reports-') },
];
export const PERFORMANCE_ITEMS = ITEMS.map(([group, id, label, icon]) => ({ id: `prf-${group}-${id}`, label, icon, group, path: `/performance/${id}`, roles: ['ADMIN'] }));
