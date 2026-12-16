import { TestBed } from '@angular/core/testing';
import { LangSwitch } from './lang-switch';
import { TranslationService } from '../../i18n/translation.service';
import { LANG_STORAGE_KEY } from '../../i18n/i18n.types';

/** Button text without the visually-hidden part. */
const visible = (b: HTMLElement) => (b.firstChild?.textContent ?? '').trim();
const name = (b: HTMLElement) => b.textContent?.replace(/\s+/g, ' ').trim();

describe('LangSwitch', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [LangSwitch] }).compileComponents();
  });

  async function render() {
    const fixture = TestBed.createComponent(LangSwitch);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const buttons = () => Array.from(el.querySelectorAll<HTMLButtonElement>('button'));
    const sync = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
    };
    return { el, buttons, sync };
  }

  it('is a labelled group of two PL / EN buttons', async () => {
    const { el, buttons } = await render();
    expect(el.getAttribute('role')).toBe('group');
    expect(el.getAttribute('aria-label')).toBe('Wybór języka');
    const [pl, en] = buttons();
    expect(buttons().length).toBe(2);
    expect(pl.type).toBe('button');
    expect(visible(pl)).toBe('PL');
    expect(visible(en)).toBe('EN');
    expect(pl.getAttribute('lang')).toBe('pl');
    expect(en.getAttribute('lang')).toBe('en');
    // Accessible name contains the visible code (WCAG 2.5.3 label in name).
    expect(pl.hasAttribute('aria-label')).toBe(false);
    expect(name(pl)).toBe('PL – Polski');
    expect(name(en)).toBe('EN – English');
    expect(pl.querySelector('.sr-only')).not.toBeNull();
  });

  it('marks Polish as pressed by default', async () => {
    const { buttons } = await render();
    expect(buttons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('switches to English on click, persisting the choice and updating html lang', async () => {
    const { el, buttons, sync } = await render();
    buttons()[1].click();
    await sync();
    expect(TestBed.inject(TranslationService).lang()).toBe('en');
    expect(buttons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    expect(el.getAttribute('aria-label')).toBe('Language');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');

    buttons()[0].click();
    await sync();
    expect(TestBed.inject(TranslationService).lang()).toBe('pl');
    expect(buttons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });
});
