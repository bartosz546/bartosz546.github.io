import { DOCUMENT, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { Project } from '../models/project.model';
import { PROJECTS_PL } from '../models/project.data.pl';
import { DICTIONARIES } from './index';
import { DEFAULT_LANG, LANG_STORAGE_KEY, Lang, isLang } from './i18n.types';

/** Where the chosen language persists; null when storage is unavailable (in-memory only). */
export const LANG_STORAGE = new InjectionToken<Storage | null>('LANG_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  },
});

/** Active UI language (Polish by default) and its typed dictionary. */
@Injectable({ providedIn: 'root' })
export class TranslationService {
  private readonly storage = inject(LANG_STORAGE);
  private readonly doc = inject(DOCUMENT);
  private readonly current = signal<Lang>(this.readStored());

  readonly lang = this.current.asReadonly();
  readonly t = computed(() => DICTIONARIES[this.current()]);

  constructor() {
    this.applyHtmlLang(this.current());
  }

  setLang(lang: Lang): void {
    if (!isLang(lang) || lang === this.current()) return;
    this.current.set(lang);
    try {
      this.storage?.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Storage full or blocked: the choice lives for this page only.
    }
    this.applyHtmlLang(lang);
  }

  toggle(): void {
    this.setLang(this.current() === 'pl' ? 'en' : 'pl');
  }

  /** The project with its tag and blurb in the active language (names stay untranslated). */
  project(p: Project): Project {
    return this.current() === 'pl' ? { ...p, ...PROJECTS_PL[p.name] } : p;
  }

  private readStored(): Lang {
    try {
      const stored = this.storage?.getItem(LANG_STORAGE_KEY);
      return isLang(stored) ? stored : DEFAULT_LANG;
    } catch {
      return DEFAULT_LANG;
    }
  }

  private applyHtmlLang(lang: Lang): void {
    this.doc.documentElement?.setAttribute('lang', lang);
  }
}
