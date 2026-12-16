import { ComponentFixture, TestBed } from '@angular/core/testing';
import { About } from './about';
import { TranslationService } from '../../i18n/translation.service';

describe('About', () => {
  let el: HTMLElement;
  let fixture: ComponentFixture<About>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [About] }).compileComponents();
    fixture = TestBed.createComponent(About);
    fixture.detectChanges();
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  });

  it('renders the labelled section and intro', () => {
    const section = el.querySelector('section#about');
    expect(section?.getAttribute('aria-labelledby')).toBe('about-heading');
    expect(el.querySelector('#about-heading')?.textContent?.trim()).toBe('Kilka słów o mnie');
    expect(el.querySelector('.eyebrow')?.textContent?.trim()).toBe('O mnie');
    const intro = el.querySelector('.intro')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(intro).toBe(
      'Jestem Bartosz Kurek, inżynier oprogramowania, który łączy nowoczesne narzędzia AI z ponad 10-letnim doświadczeniem produkcyjnym — tworzę frameworki do ewaluacji agentów AI, korporacyjne platformy dla branży morskiej i systemy blockchain, które nie zawodzą.',
    );
  });

  it('switches to English in place', async () => {
    TestBed.inject(TranslationService).setLang('en');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('#about-heading')?.textContent?.trim()).toBe('A little about me');
    const intro = el.querySelector('.intro')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(intro).toBe(
      "I'm Bartosz Kurek, a software engineer who pairs modern AI tooling with 10+ years of production experience — shipping AI agent evaluation frameworks, enterprise maritime platforms, and blockchain systems that don't break.",
    );
  });

  it('renders two fact cards as dt/dd pairs', () => {
    const dts = Array.from(el.querySelectorAll('dl dt')).map((d) => d.textContent?.trim());
    const dds = Array.from(el.querySelectorAll('dl dd')).map((d) => d.textContent?.trim());
    expect(dts).toEqual(['Lokalizacja', 'Zainteresowania']);
    expect(dds).toEqual([
      'Kraków, Polska (zdalnie)',
      'Narzędzia AI, platformy morskie, blockchain, animacje 3D i sztuka',
    ]);
  });
});
