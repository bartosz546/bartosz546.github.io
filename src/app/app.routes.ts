import { Routes } from '@angular/router';
import { HomePage } from './pages/home/home';

export const SITE_TITLE = 'Bartosz Kurek';

/** Route titles are i18n keys (titles.home / titles.work), resolved by LocalizedTitleStrategy. */
export const routes: Routes = [
  { path: '', component: HomePage, title: 'home', pathMatch: 'full' },
  {
    path: 'work',
    loadComponent: () => import('./pages/work/work').then((m) => m.WorkPage),
    title: 'work',
  },
  { path: '**', redirectTo: '' },
];
