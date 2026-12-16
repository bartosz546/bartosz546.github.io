import { TestBed } from '@angular/core/testing';
import { Contact } from './contact';

describe('Contact', () => {
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Contact] }).compileComponents();
    const fixture = TestBed.createComponent(Contact);
    fixture.detectChanges();
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  });

  it('renders the heading and mailto link', () => {
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('Porozmawiajmy.');
    const email = el.querySelector('a.email') as HTMLAnchorElement;
    expect(email.getAttribute('href')).toBe('mailto:Bartosz546@gmail.com');
    expect(email.textContent?.trim()).toBe('Bartosz546@gmail.com');
  });

  it('renders GitHub and LinkedIn as safe external links', () => {
    const links = Array.from(
      el.querySelectorAll('nav[aria-label="Media społecznościowe"] a'),
    ) as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://github.com/bartosz546',
      'https://www.linkedin.com/in/bartosz546/',
    ]);
    links.forEach((a) => {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    });
  });

  it('does not render a phone number', () => {
    expect(el.textContent).not.toContain('+48');
  });
});
