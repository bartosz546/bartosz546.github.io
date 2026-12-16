import { EnvironmentProviders, Provider, inject, provideAppInitializer } from '@angular/core';
import { TitleStrategy } from '@angular/router';
import { LocalizedTitleStrategy } from './localized-title.strategy';
import { TranslationService } from './translation.service';

/** Localised route titles, plus the language (and <html lang>) applied at startup. */
export function provideI18n(): (Provider | EnvironmentProviders)[] {
  return [
    { provide: TitleStrategy, useClass: LocalizedTitleStrategy },
    provideAppInitializer(() => {
      inject(TranslationService);
    }),
  ];
}
