import { Component, inject } from '@angular/core';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';
import { PartyToggle } from '../party-toggle/party-toggle';
import { LangSwitch } from '../lang-switch/lang-switch';
import { TranslationService } from '../../i18n/translation.service';

@Component({
  selector: 'app-nav',
  imports: [PartyToggle, LangSwitch, RouterLink, RouterLinkActive],
  templateUrl: './nav.html',
  styleUrl: './nav.scss',
})
export class Nav {
  protected readonly i18n = inject(TranslationService);

  /** Home is active on "/" only (not "/work"), whatever the fragment. */
  protected readonly homeActiveOptions: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };
}
