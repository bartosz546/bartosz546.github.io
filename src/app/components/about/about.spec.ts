import { TestBed } from '@angular/core/testing';
import { About } from './about';

describe('About', () => {
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [About] }).compileComponents();
    const fixture = TestBed.createComponent(About);
    fixture.detectChanges();
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  });

  it('renders the labelled section and intro', () => {
    const section = el.querySelector('section#about');
    expect(section?.getAttribute('aria-labelledby')).toBe('about-heading');
    expect(el.querySelector('#about-heading')?.textContent?.trim()).toBe('A little about me');
    const intro = el.querySelector('.intro')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(intro).toBe(
      "I'm Bartosz Kurek, a software engineer who pairs modern AI tooling with 10+ years of production experience — shipping AI agent evaluation frameworks, enterprise maritime platforms, and blockchain systems that don't break.",
    );
  });

  it('renders two fact cards as dt/dd pairs', () => {
    const dts = Array.from(el.querySelectorAll('dl dt')).map((d) => d.textContent?.trim());
    const dds = Array.from(el.querySelectorAll('dl dd')).map((d) => d.textContent?.trim());
    expect(dts).toEqual(['Based in', 'Into']);
    expect(dds).toEqual([
      'Cracow, Poland (Remote)',
      'AI tooling, maritime platforms, blockchain, 3D animations & art',
    ]);
  });
});
