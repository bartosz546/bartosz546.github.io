import { Injectable, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { Translations } from './i18n.types';
import { TranslationService } from './translation.service';

/** Route titles are dictionary keys ('home', 'work'); the document title follows the language. */
@Injectable({ providedIn: 'root' })
export class LocalizedTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly i18n = inject(TranslationService);
  private readonly key = signal<string | null>(null);

  constructor() {
    super();
    // Re-applies the current route's title when the language changes.
    effect(() => {
      const key = this.key();
      if (key !== null) this.title.setTitle(this.resolve(key, this.i18n.t()));
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const key = this.buildTitle(snapshot);
    if (key === undefined) return;
    this.key.set(key);
    this.title.setTitle(this.resolve(key, this.i18n.t()));
  }

  private resolve(key: string, t: Translations): string {
    return t.titles[key as keyof Translations['titles']] ?? key;
  }
}
