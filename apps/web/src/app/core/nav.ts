export interface NavItem {
  path: string;
  label: string;
  icon: string;
  /** Phase in which the screen becomes functional (see docs/DEVELOPMENT_PLAN.md). */
  phase: number;
  summary: string;
}

/** The 13 sections from the spec plus Removal Review (owner requirement, 2026-12-04). */
export const NAV_ITEMS: readonly NavItem[] = [
  { path: 'dashboard', label: 'Dashboard', icon: 'space_dashboard', phase: 1, summary: 'Inventory value, aging and actions at a glance.' },
  { path: 'inventory', label: 'Inventory', icon: 'inventory_2', phase: 1, summary: 'Every listing with price, cost, profit and sales velocity.' },
  { path: 'batches', label: 'Inventory Batches', icon: 'layers', phase: 1, summary: 'Purchase lots with landed cost and protection dates.' },
  { path: 'recommendations', label: 'Repricing Recommendations', icon: 'sell', phase: 3, summary: 'Suggested price changes with the reason for each.' },
  { path: 'strategies', label: 'Repricing Strategies', icon: 'tune', phase: 3, summary: 'Lifecycle rules, floors and overrides.' },
  { path: 'aging', label: 'Aging Inventory', icon: 'hourglass_bottom', phase: 5, summary: 'Stock by age band and the capital tied up in it.' },
  { path: 'clearance', label: 'Clearance Center', icon: 'trending_down', phase: 5, summary: 'Controlled price reductions for stock past protection.' },
  { path: 'removal-review', label: 'Removal Review', icon: 'delete_sweep', phase: 1, summary: 'Approve or deny removal of items that stopped selling.' },
  { path: 'approvals', label: 'Approval Center', icon: 'task_alt', phase: 4, summary: 'Price changes waiting for your decision.' },
  { path: 'purchasing', label: 'Purchase Analysis', icon: 'insights', phase: 6, summary: 'What to buy again, and what to stop buying.' },
  { path: 'reports', label: 'Reports', icon: 'summarize', phase: 6, summary: 'Daily email reports and exports.' },
  { path: 'activity', label: 'Activity Log', icon: 'history', phase: 1, summary: 'Every change, who made it and when.' },
  { path: 'amazon', label: 'Amazon Integration', icon: 'link', phase: 2, summary: 'Connection status, sync jobs and API health.' },
  { path: 'settings', label: 'Settings', icon: 'settings', phase: 1, summary: 'Protection period, loss limits and removal rules.' },
];
