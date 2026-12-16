import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Title } from '@angular/platform-browser';
import { routes } from '../app.routes';
import { WorkPage } from '../pages/work/work';
import { PARTY_AUDIO_FACTORY } from '../party/party-audio';
import { provideI18n } from './provide-i18n';
import { TranslationService } from './translation.service';

describe('LocalizedTitleStrategy', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideI18n(), { provide: PARTY_AUDIO_FACTORY, useValue: vi.fn(() => null) }],
    });
  });

  const title = () => TestBed.inject(Title).getTitle();

  it('titles the home page in Polish by default', async () => {
    await RouterTestingHarness.create('/');
    expect(title()).toBe('Bartosz Kurek');
  });

  it('titles /work in Polish', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/work', WorkPage);
    expect(title()).toBe('Projekty · Bartosz Kurek');
  });

  it('re-applies the title when the language changes, without navigating', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/work', WorkPage);
    TestBed.inject(TranslationService).setLang('en');
    TestBed.tick();
    expect(title()).toBe('Work · Bartosz Kurek');
    TestBed.inject(TranslationService).setLang('pl');
    TestBed.tick();
    expect(title()).toBe('Projekty · Bartosz Kurek');
  });
});
