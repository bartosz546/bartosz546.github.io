import { EN } from './en';
import { Lang, Translations } from './i18n.types';
import { PL } from './pl';

export const DICTIONARIES: Record<Lang, Translations> = { pl: PL, en: EN };

export * from './i18n.types';
export * from './plural';
export { EN } from './en';
export { PL } from './pl';
