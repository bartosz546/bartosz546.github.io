import type { PartyStatus } from '../party/party-mode.service';

export type Lang = 'pl' | 'en';

export const LANGS: readonly Lang[] = ['pl', 'en'];
export const DEFAULT_LANG: Lang = 'pl';
/** localStorage key holding the visitor's chosen language. */
export const LANG_STORAGE_KEY = 'bk.lang';

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

export interface Translations {
  titles: { home: string; work: string };
  langSwitch: { groupLabel: string; names: Record<Lang, string> };
  nav: { ariaLabel: string; home: string; about: string; work: string; sayHello: string };
  party: {
    label: string;
    description: string;
    tapToPlay: string;
    pausedPlay: string;
    cantPlay: string;
    /** Screen-reader announcements per status. */
    announcements: Record<PartyStatus, string>;
  };
  about: { eyebrow: string; heading: string; intro: string; facts: readonly { label: string; value: string }[] };
  contact: { heading: string; subline: string; socialLabel: string };
  /** Text before the CC BY 4.0 link. */
  footer: { credit: string };
  work: { eyebrow: string; heading: string; count: (n: number) => string };
  bubbleField: { region: string; allProjects: string };
  projectDetails: { close: string; previous: string; next: string; visit: string };
}
