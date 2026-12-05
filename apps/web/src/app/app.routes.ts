import type { Routes } from '@angular/router';
import { authGuard, guestGuard, mfaGuard } from './core/guards';
import { NAV_ITEMS } from './core/nav';
import { Shell } from './layout/shell';

const built = new Set(['dashboard', 'inventory', 'batches', 'removal-review', 'activity', 'settings', 'recommendations', 'batches/import']);

export const routes: Routes = [
  { path: 'login', title: 'Sign in', canActivate: [guestGuard], loadComponent: () => import('./pages/login').then((m) => m.LoginPage) },
  { path: 'two-step', title: 'Two-step verification', canActivate: [mfaGuard], loadComponent: () => import('./pages/two-step').then((m) => m.TwoStepPage) },
  { path: 'accessibility', title: 'Accessibility', loadComponent: () => import('./pages/accessibility').then((m) => m.AccessibilityPage) },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard', loadComponent: () => import('./pages/dashboard').then((m) => m.DashboardPage) },
      { path: 'inventory', title: 'Inventory', loadComponent: () => import('./pages/inventory').then((m) => m.InventoryPage) },
      { path: 'batches/import', title: 'Import costs', loadComponent: () => import('./pages/cost-import').then((m) => m.CostImportPage) },
      { path: 'batches', title: 'Inventory Batches', loadComponent: () => import('./pages/batches').then((m) => m.BatchesPage) },
      { path: 'removal-review', title: 'Removal Review', loadComponent: () => import('./pages/removal-review').then((m) => m.RemovalReviewPage) },
      { path: 'recommendations', title: 'Repricing Recommendations', loadComponent: () => import('./pages/recommendations').then((m) => m.RecommendationsPage) },
      { path: 'activity', title: 'Activity Log', loadComponent: () => import('./pages/activity').then((m) => m.ActivityPage) },
      { path: 'settings', title: 'Settings', loadComponent: () => import('./pages/settings').then((m) => m.SettingsPage) },
      ...NAV_ITEMS.filter((n) => !built.has(n.path)).map((n) => ({
        path: n.path,
        title: n.label,
        data: { item: n },
        loadComponent: () => import('./pages/placeholder').then((m) => m.PlaceholderPage),
      })),
    ],
  },
  { path: '**', redirectTo: '' },
];
