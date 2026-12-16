import { TestBed } from '@angular/core/testing';
import { ATTRACT_MS, PartyToggle } from './party-toggle';
import { PartyModeService } from '../../party/party-mode.service';
import { PARTY_AUDIO_FACTORY, PartyAudio } from '../../party/party-audio';
import { TranslationService } from '../../i18n/translation.service';

/** Minimal <audio> stand-in; play() returns a promise the spec can reject. */
function fakeAudio() {
  let reject: (e: unknown) => void = () => {};
  const audio = Object.assign(new EventTarget(), {
    src: '',
    preload: '',
    currentTime: 0,
    paused: true,
    ended: false,
    playbackRate: 1,
    play: vi.fn(
      () =>
        new Promise<void>((_, rej) => {
          reject = rej;
        }),
    ),
    pause: vi.fn(),
    load: vi.fn(),
    removeAttribute: vi.fn(),
  });
  return { audio, refuse: (name: string) => reject(new DOMException('refused', name)) };
}

describe('PartyToggle', () => {
  let fake: ReturnType<typeof fakeAudio>;

  beforeEach(async () => {
    fake = fakeAudio();
    await TestBed.configureTestingModule({
      imports: [PartyToggle],
      providers: [{ provide: PARTY_AUDIO_FACTORY, useValue: vi.fn(() => fake.audio as unknown as PartyAudio) }],
    }).compileComponents();
    // Copy assertions below are in English; one case checks the Polish default.
    TestBed.inject(TranslationService).setLang('en');
  });

  async function render() {
    const fixture = TestBed.createComponent(PartyToggle);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector('button.party-toggle') as HTMLButtonElement;
    const sync = async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const live = () => el.querySelector('[aria-live="polite"]');
    const hint = () => el.querySelector<HTMLElement>('.party-hint');
    return { fixture, el, button, sync, live, hint };
  }

  /** Text of an element without its aria-hidden descendants. */
  function accessibleText(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (node instanceof Element && node.getAttribute('aria-hidden') === 'true') return '';
    return Array.from(node.childNodes).map(accessibleText).join('');
  }

  it('is labelled in Polish by default', async () => {
    TestBed.inject(TranslationService).setLang('pl');
    const { el, button, fixture } = await render();
    expect(accessibleText(button).trim()).toBe('Tryb imprezy');
    const desc = el.querySelector('#' + button.getAttribute('aria-describedby'))?.textContent ?? '';
    expect(desc).toBe('Odtwarza muzykę z migającymi animacjami');
    fixture.nativeElement.remove();
  });

  it('is a native button named "Party mode" with a description', async () => {
    const { el, button, fixture } = await render();
    expect(button.type).toBe('button');
    expect(button.querySelector('.label')?.textContent?.trim()).toBe('Party mode');
    expect(accessibleText(button).trim()).toBe('Party mode');
    const decorations = button.querySelectorAll('svg, .bar');
    expect(decorations.length).toBeGreaterThan(0);
    decorations.forEach((d) => {
      // Bars sit inside an aria-hidden svg; check the closest hidden ancestor.
      expect(d.closest('[aria-hidden="true"]')).not.toBeNull();
    });
    button.querySelectorAll('svg').forEach((svg) => expect(svg.getAttribute('aria-hidden')).toBe('true'));
    const descId = button.getAttribute('aria-describedby')!;
    const desc = el.querySelector('#' + descId)?.textContent ?? '';
    expect(desc).toContain('flashing animations');
    expect(desc).not.toContain('YouTube');
    fixture.nativeElement.remove();
  });

  it('keeps the label after a click and swaps the note for a stop icon', async () => {
    const { button, sync, fixture } = await render();
    expect(button.querySelector('[data-icon="note"]')).not.toBeNull();
    button.click();
    await sync();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.querySelector('.label')?.textContent?.trim()).toBe('Party mode');
    expect(accessibleText(button).trim()).toBe('Party mode');
    const stop = button.querySelector('[data-icon="stop"]');
    expect(stop).not.toBeNull();
    expect(stop?.getAttribute('aria-hidden')).toBe('true');
    expect(button.querySelector('[data-icon="note"]')).toBeNull();
    fixture.nativeElement.remove();
  });

  it('runs the attention animation on render and drops it on the first click', async () => {
    const { button, sync, fixture } = await render();
    expect(button.classList.contains('attract')).toBe(true);
    button.click();
    await sync();
    expect(button.classList.contains('attract')).toBe(false);
    button.click();
    await sync();
    expect(button.classList.contains('attract')).toBe(false);
    fixture.nativeElement.remove();
  });

  describe('attention timer', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('stops the attention animation after ATTRACT_MS', () => {
      const fixture = TestBed.createComponent(PartyToggle);
      fixture.detectChanges();
      const button = (fixture.nativeElement as HTMLElement).querySelector('button.party-toggle')!;
      expect(button.classList.contains('attract')).toBe(true);
      vi.advanceTimersByTime(ATTRACT_MS - 1);
      fixture.detectChanges();
      expect(button.classList.contains('attract')).toBe(true);
      vi.advanceTimersByTime(1);
      fixture.detectChanges();
      expect(button.classList.contains('attract')).toBe(false);
      fixture.destroy();
    });

    it('clears its timer when destroyed early', () => {
      const fixture = TestBed.createComponent(PartyToggle);
      fixture.detectChanges();
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      vi.advanceTimersByTime(ATTRACT_MS / 2);
      fixture.destroy();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('plays in the click, flips aria-pressed and keeps focus on each click', async () => {
    const { button, sync, fixture, hint } = await render();
    const party = TestBed.inject(PartyModeService);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    button.focus();
    button.click();
    // play() runs synchronously inside the click handler.
    expect(fake.audio.play).toHaveBeenCalledTimes(1);
    await sync();
    expect(party.active()).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(button);
    expect(hint()).toBeNull();
    button.click();
    await sync();
    expect(party.active()).toBe(false);
    expect(fake.audio.pause).toHaveBeenCalled();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(button);
    fixture.nativeElement.remove();
  });

  it('shows "Tap to play" when autoplay is refused; clicking it plays again', async () => {
    const { button, sync, fixture, hint } = await render();
    button.click();
    fake.refuse('NotAllowedError');
    await sync();
    const tap = hint();
    expect(tap?.tagName).toBe('BUTTON');
    expect(tap?.textContent?.trim()).toBe('Tap to play');
    tap!.click();
    expect(fake.audio.play).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(button);
    fixture.nativeElement.remove();
  });

  it('offers to resume when the music is paused', async () => {
    const { button, sync, fixture, hint } = await render();
    button.click();
    fake.audio.dispatchEvent(new Event('playing'));
    fake.audio.dispatchEvent(new Event('pause'));
    await sync();
    expect(hint()?.textContent?.trim()).toBe('Music paused · Play');
    hint()!.click();
    expect(fake.audio.play).toHaveBeenCalledTimes(2);
    fixture.nativeElement.remove();
  });

  it('shows a message when the music cannot play', async () => {
    const { button, sync, fixture, hint } = await render();
    button.click();
    fake.refuse('NotSupportedError');
    await sync();
    expect(hint()?.tagName).toBe('P');
    expect(hint()?.textContent?.trim()).toBe("Music can't play here, animations continue");
    fixture.nativeElement.remove();
  });

  it('has a live region before activation that announces the track once playing', async () => {
    const { button, sync, fixture, live } = await render();
    expect(live()).toBeTruthy();
    expect(live()?.textContent?.trim()).toBe('');
    button.click();
    await sync();
    expect(live()?.textContent?.trim()).toBe('Loading…');
    fake.audio.dispatchEvent(new Event('playing'));
    await sync();
    expect(live()?.textContent?.trim()).toBe('Now playing: Shooting Stars — Bag Raiders');
    // Buffering after playback started is not re-announced.
    fake.audio.dispatchEvent(new Event('waiting'));
    await sync();
    expect(live()?.textContent?.trim()).toBe('Now playing: Shooting Stars — Bag Raiders');
    button.click();
    await sync();
    expect(live()?.textContent?.trim()).toBe('');
    fixture.nativeElement.remove();
  });
});
