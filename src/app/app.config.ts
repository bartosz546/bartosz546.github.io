import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withInMemoryScrolling, withRouterConfig } from '@angular/router';

import { routes } from './app.routes';
import { provideI18n } from './i18n/provide-i18n';
import { PARTY_AUDIO_FACTORY, createBrowserAudio } from './party/party-audio';
import { PARTY_FEATURES_LOADER, fetchPartyFeatures } from './party/party-features';
import { PartyModeService } from './party/party-mode.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      // Fragment links (/#about, /#contact) scroll to their section, also when coming from /work.
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
      // By default the router ignores a navigation to the current URL, so clicking e.g.
      // "About" twice (after scrolling away) would do nothing; 'reload' re-runs it and re-scrolls.
      withRouterConfig({ onSameUrlNavigation: 'reload' }),
    ),
    // Polish by default with a PL | EN switch; route titles follow the language.
    ...provideI18n(),
    { provide: PARTY_AUDIO_FACTORY, useValue: createBrowserAudio },
    // Audio features for the Party Mode dance, fetched once the page is idle.
    { provide: PARTY_FEATURES_LOADER, useValue: () => fetchPartyFeatures() },
    // Start buffering the Party Mode track on page load, so the toggle plays at once.
    provideAppInitializer(() => inject(PartyModeService).preload()),
  ],
};
