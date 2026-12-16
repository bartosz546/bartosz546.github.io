import { TestBed } from '@angular/core/testing';
import { LANG_STORAGE, TranslationService } from './translation.service';
import { LANG_STORAGE_KEY } from './i18n.types';
import { EN, PL } from './index';
import { PROJECTS } from '../models';
import { PROJECTS_PL } from '../models/project.data.pl';

describe('TranslationService', () => {
  const create = () => TestBed.inject(TranslationService);

  it('defaults to Polish and sets <html lang="pl">', () => {
    const i18n = create();
    expect(i18n.lang()).toBe('pl');
    expect(i18n.t()).toBe(PL);
    expect(document.documentElement.lang).toBe('pl');
  });

  it('reads a stored English choice', () => {
    localStorage.setItem(LANG_STORAGE_KEY, 'en');
    const i18n = create();
    expect(i18n.lang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('ignores an invalid stored value', () => {
    localStorage.setItem(LANG_STORAGE_KEY, 'de');
    expect(create().lang()).toBe('pl');
  });

  it('setLang switches the dictionary, persists it and updates <html lang>', () => {
    const i18n = create();
    i18n.setLang('en');
    expect(i18n.lang()).toBe('en');
    expect(i18n.t()).toBe(EN);
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    i18n.toggle();
    expect(i18n.lang()).toBe('pl');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('pl');
  });

  it('setLang to the current language is a no-op', () => {
    const i18n = create();
    i18n.setLang('pl');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBeNull();
  });

  it('project() merges the Polish tag/blurb, keeping name/image/url; English passes through', () => {
    const i18n = create();
    const twin = PROJECTS.find((p) => p.name === 'Twin Spin')!;
    const pl = i18n.project(twin);
    expect(pl.tag).toBe(PROJECTS_PL['Twin Spin'].tag);
    expect(pl.blurb).toBe(PROJECTS_PL['Twin Spin'].blurb);
    expect(pl.name).toBe(twin.name);
    expect(pl.image).toBe(twin.image);
    expect(pl.url).toBe(twin.url);
    const unknown = { image: 'x.png', tag: 'T', name: 'Unknown', blurb: 'b' };
    expect(i18n.project(unknown)).toEqual(unknown);
    i18n.setLang('en');
    expect(i18n.project(twin)).toBe(twin);
  });

  it('works in memory when storage throws', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    TestBed.configureTestingModule({ providers: [{ provide: LANG_STORAGE, useValue: throwing }] });
    const i18n = create();
    expect(i18n.lang()).toBe('pl');
    expect(() => i18n.setLang('en')).not.toThrow();
    expect(i18n.lang()).toBe('en');
  });

  it('works in memory with no storage at all', () => {
    TestBed.configureTestingModule({ providers: [{ provide: LANG_STORAGE, useValue: null }] });
    const i18n = create();
    i18n.setLang('en');
    expect(i18n.lang()).toBe('en');
  });
});
