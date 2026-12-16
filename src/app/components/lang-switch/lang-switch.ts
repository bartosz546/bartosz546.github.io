import { Component, inject } from '@angular/core';
import { LANGS } from '../../i18n/i18n.types';
import { TranslationService } from '../../i18n/translation.service';

/** PL | EN segmented switch; re-renders the page in place (no reload, no route change). */
@Component({
  selector: 'app-lang-switch',
  templateUrl: './lang-switch.html',
  styleUrl: './lang-switch.scss',
  host: {
    role: 'group',
    '[attr.aria-label]': 'i18n.t().langSwitch.groupLabel',
  },
})
export class LangSwitch {
  protected readonly i18n = inject(TranslationService);
  protected readonly langs = LANGS;
}
