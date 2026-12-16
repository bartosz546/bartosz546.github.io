import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Nav } from './nav';
import { PARTY_AUDIO_FACTORY } from '../../party/party-audio';
import { TranslationService } from '../../i18n/translation.service';

@Component({ selector: 'app-nav-host', imports: [Nav], template: '<app-nav />' })
class NavHost {}

describe('Nav', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Nav],
      providers: [
        provideRouter([
          { path: '', component: NavHost },
          { path: 'work', component: NavHost },
        ]),
        { provide: PARTY_AUDIO_FACTORY, useValue: vi.fn(() => null) },
      ],
    }).compileComponents();
  });

  function render() {
    const fixture = TestBed.createComponent(Nav);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('puts the party toggle before the main nav, inside the header actions', () => {
    const el = render();
    const actions = el.querySelector('.header-actions');
    expect(actions).not.toBeNull();
    const toggle = actions!.querySelector('app-party-toggle');
    const nav = actions!.querySelector('nav[aria-label="Menu główne"]');
    expect(toggle).not.toBeNull();
    expect(nav).not.toBeNull();
    expect(toggle!.compareDocumentPosition(nav!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The toggle stays outside the navigation landmark.
    expect(nav!.contains(toggle)).toBe(false);
  });

  it('hides the divider from assistive tech', () => {
    const el = render();
    expect(el.querySelector('.header-divider')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps exactly four links in the nav and no buttons', () => {
    const el = render();
    const nav = el.querySelector('nav[aria-label="Menu główne"]')!;
    const links = Array.from(nav.querySelectorAll('a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/#top', '/#about', '/work', '/#contact']);
    expect(links[0].textContent?.trim()).toBe('Start');
    expect(links[1].textContent?.trim()).toBe('O mnie');
    expect(links[2].textContent?.trim()).toBe('Projekty');
    expect(links[3].textContent?.trim()).toBe('Napisz');
    expect(nav.querySelector('button')).toBeNull();
  });

  it('places the language switch after the header actions, outside the nav', () => {
    const el = render();
    const sw = el.querySelector('app-lang-switch');
    expect(sw).not.toBeNull();
    expect(sw!.closest('nav')).toBeNull();
    const actions = el.querySelector('.header-actions')!;
    expect(actions.compareDocumentPosition(sw!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(actions.contains(sw)).toBe(false);
  });

  it('switches the links to English in place', async () => {
    const fixture = TestBed.createComponent(Nav);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('app-lang-switch button[lang="en"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(TestBed.inject(TranslationService).lang()).toBe('en');
    const nav = el.querySelector('nav[aria-label="Main"]')!;
    expect(Array.from(nav.querySelectorAll('a')).map((a) => a.textContent?.trim())).toEqual([
      'Home',
      'About',
      'Work',
      'Say hello',
    ]);
  });

  it('points the wordmark at the top of the home page', () => {
    const el = render();
    expect(el.querySelector('.wordmark')?.getAttribute('href')).toBe('/#top');
  });

  it('marks Work as the current page on /work only', async () => {
    const harness = await RouterTestingHarness.create('/work');
    const links = () => Array.from((harness.routeNativeElement as HTMLElement).querySelectorAll('nav a'));
    expect(links()[2].getAttribute('aria-current')).toBe('page');
    expect(links()[2].classList).toContain('is-active');
    expect(links().filter((a) => a.hasAttribute('aria-current')).length).toBe(1);

    await harness.navigateByUrl('/');
    harness.detectChanges();
    expect(links()[2].hasAttribute('aria-current')).toBe(false);
    expect(links()[2].classList).not.toContain('is-active');
  });

  it('marks Home as the current page on the home route only, whatever the fragment', async () => {
    const harness = await RouterTestingHarness.create('/');
    const links = () => Array.from((harness.routeNativeElement as HTMLElement).querySelectorAll('nav a'));
    const current = () => links().filter((a) => a.hasAttribute('aria-current'));
    expect(links()[0].getAttribute('aria-current')).toBe('page');
    expect(links()[0].classList).toContain('is-active');
    expect(current()).toEqual([links()[0]]);

    await harness.navigateByUrl('/#contact');
    harness.detectChanges();
    expect(current()).toEqual([links()[0]]);

    await harness.navigateByUrl('/work');
    harness.detectChanges();
    expect(links()[0].hasAttribute('aria-current')).toBe(false);
    expect(links()[0].classList).not.toContain('is-active');
  });
});
