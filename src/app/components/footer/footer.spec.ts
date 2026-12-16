import { TestBed } from '@angular/core/testing';
import { Footer } from './footer';

describe('Footer', () => {
  it('renders copyright and the CC BY 4.0 credit', async () => {
    await TestBed.configureTestingModule({ imports: [Footer] }).compileComponents();
    const fixture = TestBed.createComponent(Footer);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain('© 2026 Bartosz Kurek');
    expect(text).toContain('Koncepcja robota NEXBOT ze społeczności Spline, użyta na licencji CC BY 4.0');
    const link = el.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://creativecommons.org/licenses/by/4.0/');
  });
});
