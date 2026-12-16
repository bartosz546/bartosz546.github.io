import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { appConfig } from './app.config';
import { PARTY_AUDIO_FACTORY, PartyAudio } from './party/party-audio';
import { PartyModeService } from './party/party-mode.service';
import { PARTY_FEATURES_LOADER } from './party/party-features';

describe('appConfig', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('preloads the Party Mode track once on startup without playing it', async () => {
    const fake = Object.assign(new EventTarget(), {
      src: '',
      preload: '',
      currentTime: 0,
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
    });
    const factory = vi.fn(() => fake as unknown as PartyAudio);
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, { provide: PARTY_AUDIO_FACTORY, useValue: factory }],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    expect(factory).toHaveBeenCalledTimes(1);
    expect(fake.preload).toBe('auto');
    expect(fake.src.endsWith('audio/shooting-stars.mp3')).toBe(true);
    expect(fake.play).not.toHaveBeenCalled();
    TestBed.inject(PartyModeService).preload();
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('provides a features loader that fetches the dance features JSON', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve({ ok: false } as Response));
    vi.stubGlobal('fetch', fetchSpy);
    // No real <audio>: the media factory is stubbed out.
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, { provide: PARTY_AUDIO_FACTORY, useValue: () => null }],
    });
    await expect(TestBed.inject(PARTY_FEATURES_LOADER)()).resolves.toBeNull();
    expect(fetchSpy).toHaveBeenCalledWith('audio/shooting-stars.features.json');
  });
});
