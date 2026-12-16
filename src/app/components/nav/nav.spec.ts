import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Nav } from './nav';
import { PARTY_AUDIO_FACTORY } from '../../party/party-audio';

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
    const nav = actions!.querySelector('nav[aria-label="Main"]');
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

  it('keeps exactly three links in the nav and no buttons', () => {
    const el = render();
    const nav = el.querySelector('nav[aria-label="Main"]')!;
    const links = Array.from(nav.querySelectorAll('a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/#about', '/work', '/#contact']);
    expect(links[1].textContent?.trim()).toBe('Work');
    expect(links[2].textContent?.trim()).toBe('Say hello');
    expect(nav.querySelector('button')).toBeNull();
  });

  it('points the wordmark at the top of the home page', () => {
    const el = render();
    expect(el.querySelector('.wordmark')?.getAttribute('href')).toBe('/#top');
  });

  it('marks Work as the current page on /work only', async () => {
    const harness = await RouterTestingHarness.create('/work');
    const links = () => Array.from((harness.routeNativeElement as HTMLElement).querySelectorAll('nav a'));
    expect(links()[1].getAttribute('aria-current')).toBe('page');
    expect(links()[1].classList).toContain('is-active');
    expect(links().filter((a) => a.hasAttribute('aria-current')).length).toBe(1);

    await harness.navigateByUrl('/');
    harness.detectChanges();
    expect(links().some((a) => a.hasAttribute('aria-current'))).toBe(false);
    expect(links()[1].classList).not.toContain('is-active');
  });
});
