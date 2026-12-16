import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { PARTY_AUDIO_FACTORY } from './party/party-audio';
import { provideI18n } from './i18n/provide-i18n';

describe('App', () => {
  const factory = vi.fn(() => null);

  beforeEach(async () => {
    factory.mockClear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), provideI18n(), { provide: PARTY_AUDIO_FACTORY, useValue: factory }],
    }).compileComponents();
  });

  async function renderAt(url: string) {
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders the routed page inside main and the footer outside it', async () => {
    const el = await renderAt('/');
    const main = el.querySelector('main');
    expect(main?.querySelector('router-outlet')).toBeTruthy();
    expect(main?.querySelector('app-home-page app-hero')).toBeTruthy();
    expect(main?.querySelector('app-about')).toBeTruthy();
    expect(main?.querySelector('app-contact')).toBeTruthy();
    expect(main?.querySelector('app-footer')).toBeNull();
    expect(el.querySelector('app-footer')).toBeTruthy();
  });

  it('renders the work page inside main on /work, keeping the footer', async () => {
    const el = await renderAt('/work');
    const main = el.querySelector('main');
    expect(main?.querySelector('app-work-page')).toBeTruthy();
    expect(main?.querySelector('app-hero')).toBeNull();
    expect(el.querySelector('app-footer')).toBeTruthy();
  });

  it('renders no media player, iframe or audio element', async () => {
    const el = await renderAt('/');
    expect(el.querySelector('app-party-player')).toBeNull();
    expect(el.querySelector('aside')).toBeNull();
    expect(el.querySelector('iframe')).toBeNull();
    expect(el.querySelector('audio')).toBeNull();
    expect(document.querySelector('audio')).toBeNull();
  });
});
