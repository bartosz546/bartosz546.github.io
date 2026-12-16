import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Title } from '@angular/platform-browser';
import { routes } from './app.routes';
import { HomePage } from './pages/home/home';
import { WorkPage } from './pages/work/work';
import { PARTY_AUDIO_FACTORY } from './party/party-audio';
import { provideI18n } from './i18n/provide-i18n';

describe('app routes', () => {
  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideI18n(), { provide: PARTY_AUDIO_FACTORY, useValue: vi.fn(() => null) }],
    });
  });

  it('renders the home page at / with the site title', async () => {
    const harness = await RouterTestingHarness.create('/');
    const el = harness.routeNativeElement as HTMLElement;
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(HomePage);
    expect(el.querySelector('app-hero')).toBeTruthy();
    expect(TestBed.inject(Title).getTitle()).toBe('Bartosz Kurek');
  });

  it('renders the work page at /work without the hero', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/work', WorkPage);
    expect(page).toBeInstanceOf(WorkPage);
    const el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('app-hero')).toBeNull();
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Wszystkie projekty');
    expect(TestBed.inject(Title).getTitle()).toBe('Projekty · Bartosz Kurek');
  });

  it('redirects unknown paths to the home page', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/does-not-exist');
    expect(TestBed.inject(Router).url).toBe('/');
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(HomePage);
  });

  it('tears down the home page when leaving for /work', async () => {
    const errors = vi.spyOn(console, 'error');
    const harness = await RouterTestingHarness.create('/');
    expect(harness.fixture.nativeElement.querySelector('app-hero')).toBeTruthy();
    await harness.navigateByUrl('/work', WorkPage);
    expect(harness.fixture.nativeElement.querySelector('app-hero')).toBeNull();
    expect(errors).not.toHaveBeenCalled();
  });
});
