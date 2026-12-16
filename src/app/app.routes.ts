import { Routes } from '@angular/router';
import { HomePage } from './pages/home/home';

export const SITE_TITLE = 'Bartosz Kurek';

export const routes: Routes = [
  { path: '', component: HomePage, title: SITE_TITLE, pathMatch: 'full' },
  {
    path: 'work',
    loadComponent: () => import('./pages/work/work').then((m) => m.WorkPage),
    title: `Work · ${SITE_TITLE}`,
  },
  { path: '**', redirectTo: '' },
];
