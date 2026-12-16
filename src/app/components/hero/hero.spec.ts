import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Hero, SPLINE_LOGO_STYLE_ATTR, prefersReducedMotion } from './hero';
import {
  SPLINE_SCENE_PLACEHOLDER,
  SPLINE_VIEWER_SCRIPT_ID,
  SPLINE_VIEWER_SRC,
  SPLINE_VIEWER_VERSION,
  isSplineSceneConfigured,
} from '../../config/spline.config';
import { PartyModeService } from '../../party/party-mode.service';
import { PARTY_AUDIO_FACTORY, PartyAudio } from '../../party/party-audio';

const REAL_URL = 'https://prod.spline.design/abc123/scene.splinecode';

function mockMatchMedia(matches: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

/** Media stand-in: Hero must never start playback by itself. */
const fakeAudio = Object.assign(new EventTarget(), {
  src: '',
  preload: '',
  currentTime: 0,
  paused: true,
  ended: false,
  playbackRate: 1,
  play: vi.fn(() => new Promise<void>(() => {})),
  pause: vi.fn(),
  load: vi.fn(),
  removeAttribute: vi.fn(),
});
const fakeFactory = vi.fn(() => fakeAudio as unknown as PartyAudio);

async function render(inputs: { sceneUrl?: string; party?: boolean } = {}) {
  if (inputs.party !== undefined) TestBed.inject(PartyModeService).active.set(inputs.party);
  const fixture = TestBed.createComponent(Hero);
  if (inputs.sceneUrl !== undefined) fixture.componentRef.setInput('sceneUrl', inputs.sceneUrl);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('isSplineSceneConfigured', () => {
  it('is false for the placeholder, empty and YOUR-SCENE-ID URLs', () => {
    expect(isSplineSceneConfigured(SPLINE_SCENE_PLACEHOLDER)).toBe(false);
    expect(isSplineSceneConfigured('')).toBe(false);
    expect(isSplineSceneConfigured('https://x.test/YOUR-SCENE-ID/a')).toBe(false);
  });

  it('is true for a real scene URL', () => {
    expect(isSplineSceneConfigured(REAL_URL)).toBe(true);
  });
});

function viewerScripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>('script#' + SPLINE_VIEWER_SCRIPT_ID));
}

describe('Hero', () => {
  let originalMatchMedia: PropertyDescriptor | undefined;

  beforeEach(async () => {
    originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    mockMatchMedia(false);
    viewerScripts().forEach((s) => s.remove());
    fakeFactory.mockClear();
    fakeAudio.play.mockClear();
    await TestBed.configureTestingModule({
      imports: [Hero],
      providers: [provideRouter([]), { provide: PARTY_AUDIO_FACTORY, useValue: fakeFactory }],
    }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    viewerScripts().forEach((s) => s.remove());
    if (originalMatchMedia) {
      Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    } else {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });

  it('renders the watermark h1 and main nav', async () => {
    const el = await render();
    const h1 = el.querySelector('h1');
    expect(h1?.textContent?.trim()).toBe('Bartosz Kurek');
    expect(h1?.classList.contains('hero-watermark')).toBe(true);
    expect(h1?.hasAttribute('aria-hidden')).toBe(false);
    expect(el.querySelector('nav[aria-label="Menu główne"]')).toBeTruthy();
    expect(el.querySelector('section#top')).toBeTruthy();
  });

  it('unloads the Spline viewer when the hero is destroyed (e.g. routing away)', async () => {
    const fixture = TestBed.createComponent(Hero);
    fixture.componentRef.setInput('sceneUrl', REAL_URL);
    fixture.detectChanges();
    await fixture.whenStable();
    const viewer = fixture.nativeElement.querySelector('spline-viewer') as HTMLElement & { unload?: () => void };
    expect(viewer).toBeTruthy();
    viewer.unload = vi.fn();
    fixture.destroy();
    expect(viewer.unload).toHaveBeenCalledTimes(1);
  });

  it('destroys cleanly when the Spline viewer has no unload() (not yet upgraded)', async () => {
    const fixture = TestBed.createComponent(Hero);
    fixture.componentRef.setInput('sceneUrl', REAL_URL);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(() => fixture.destroy()).not.toThrow();
  });

  it('always renders the backdrop', async () => {
    const withoutScene = await render({ sceneUrl: SPLINE_SCENE_PLACEHOLDER });
    expect(withoutScene.querySelector('.hero-backdrop')?.getAttribute('aria-hidden')).toBe('true');
    const withScene = await render({ sceneUrl: REAL_URL });
    expect(withScene.querySelector('.hero-backdrop')).toBeTruthy();
  });

  it('defaults to the light backdrop: no neon stage, canvas or party effects', async () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    for (const sceneUrl of [SPLINE_SCENE_PLACEHOLDER, REAL_URL]) {
      const el = await render({ sceneUrl });
      expect(el.querySelector('div.hero-backdrop')?.getAttribute('aria-hidden')).toBe('true');
      expect(el.querySelector('app-neon-backdrop')).toBeNull();
      expect(el.querySelector('canvas')).toBeNull();
      expect(el.querySelector('app-party-fx')).toBeNull();
      expect(el.querySelector('section.hero')?.classList.contains('party')).toBe(false);
    }
    expect(getContext).not.toHaveBeenCalled();
    expect(fakeAudio.play).not.toHaveBeenCalled();
  });

  it('toggles the party class and effects with Party Mode, keeping the watermark text', async () => {
    const party = TestBed.inject(PartyModeService);
    const fixture = TestBed.createComponent(Hero);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const section = el.querySelector('section.hero')!;
    party.active.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(section.classList.contains('party')).toBe(true);
    expect(el.querySelector('app-party-fx')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('div.hero-backdrop')).toBeNull();
    expect(el.querySelector('h1.hero-watermark')?.textContent?.trim()).toBe('Bartosz Kurek');
    party.active.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(section.classList.contains('party')).toBe(false);
    expect(el.querySelector('app-party-fx')).toBeNull();
    expect(el.querySelector('app-neon-backdrop')).toBeNull();
    expect(el.querySelector('div.hero-backdrop')).toBeTruthy();
    expect(el.querySelector('h1.hero-watermark')?.textContent?.trim()).toBe('Bartosz Kurek');
  });

  it('renders the neon backdrop with its particle canvas in Party Mode, with and without the scene', async () => {
    for (const sceneUrl of [SPLINE_SCENE_PLACEHOLDER, REAL_URL]) {
      const el = await render({ sceneUrl, party: true });
      const backdrop = el.querySelector('app-neon-backdrop.hero-backdrop');
      expect(backdrop?.getAttribute('aria-hidden')).toBe('true');
      expect(backdrop?.querySelector('canvas.particles')).toBeTruthy();
    }
  });

  it('renders the neon backdrop layers in Party Mode', async () => {
    const backdrop = (await render({ party: true })).querySelector('.hero-backdrop')!;
    expect(backdrop.querySelectorAll('.aurora').length).toBe(3);
    for (const sel of ['.grid-plane', '.horizon', '.scanlines', '.vignette']) {
      expect(backdrop.querySelector(sel)).toBeTruthy();
    }
  });

  it('renders a static neon backdrop in Party Mode under reduced motion and keeps the name intact', async () => {
    mockMatchMedia(true);
    const el = await render({ party: true });
    expect(el.querySelector('.hero-backdrop')?.hasAttribute('data-static')).toBe(true);
    expect(el.querySelector('h1.hero-watermark')?.textContent?.trim()).toBe('Bartosz Kurek');
  });

  it('renders the watermark h1 with and without the scene', async () => {
    const withoutScene = await render({ sceneUrl: SPLINE_SCENE_PLACEHOLDER });
    expect(withoutScene.querySelector('h1.hero-watermark')?.textContent?.trim()).toBe('Bartosz Kurek');
    const withScene = await render({ sceneUrl: REAL_URL });
    expect(withScene.querySelector('spline-viewer')).toBeTruthy();
    expect(withScene.querySelector('h1.hero-watermark')?.textContent?.trim()).toBe('Bartosz Kurek');
  });

  it('renders the bubble field as #work with one bubble host per featured project', async () => {
    const el = await render();
    const field = el.querySelector('app-bubble-field#work');
    expect(field).toBeTruthy();
    expect(field?.getAttribute('role')).toBe('region');
    expect(field?.querySelectorAll('app-project-bubble').length).toBe(8);
  });

  it('renders no spline-viewer with the placeholder URL', async () => {
    const el = await render({ sceneUrl: SPLINE_SCENE_PLACEHOLDER });
    expect(el.querySelector('.hero-backdrop')).toBeTruthy();
    expect(el.querySelector('spline-viewer')).toBeNull();
  });

  it('does not inject the Spline viewer script with the placeholder URL', async () => {
    await render({ sceneUrl: SPLINE_SCENE_PLACEHOLDER });
    expect(viewerScripts().length).toBe(0);
  });

  it('injects the pinned Spline viewer script once for a real URL without reduced motion', async () => {
    await render({ sceneUrl: REAL_URL });
    await render({ sceneUrl: REAL_URL });
    const scripts = viewerScripts();
    expect(scripts.length).toBe(1);
    expect(scripts[0].type).toBe('module');
    expect(scripts[0].getAttribute('src')).toBe(SPLINE_VIEWER_SRC);
    expect(SPLINE_VIEWER_SRC).toContain('@splinetool/viewer@' + SPLINE_VIEWER_VERSION + '/');
  });

  it('renders spline-viewer when a real URL is configured', async () => {
    const el = await render({ sceneUrl: REAL_URL });
    const viewer = el.querySelector('spline-viewer');
    expect(viewer?.getAttribute('url')).toBe(REAL_URL);
    expect(viewer?.classList.contains('hero-scene')).toBe(true);
    expect(viewer?.getAttribute('aria-hidden')).toBe('true');
    expect(viewer?.getAttribute('events-target')).toBe('global');
    expect(viewer?.getAttribute('background')).toBe('rgba(0,0,0,0)');
    expect(viewer?.getAttribute('loading-anim-type')).toBe('spinner-small-dark');
    expect(viewer?.hasAttribute('hint')).toBe(false);
  });

  it('hides the Spline logo inside the viewer shadow root', async () => {
    if (!customElements.get('spline-viewer')) {
      customElements.define(
        'spline-viewer',
        class extends HTMLElement {
          constructor() {
            super();
            this.attachShadow({ mode: 'open' }).innerHTML = '<a id="logo" style="display:flex">x</a>';
          }
        },
      );
    }
    const el = await render({ sceneUrl: REAL_URL });
    const root = el.querySelector('spline-viewer')!.shadowRoot!;
    const style = root.querySelector(`style[${SPLINE_LOGO_STYLE_ATTR}]`);
    expect(root.querySelector('#logo')).toBeTruthy();
    expect(style?.textContent).toContain('#logo{display:none!important}');

    // Re-inserted if the viewer re-renders its shadow DOM.
    style!.remove();
    await new Promise((r) => setTimeout(r));
    expect(root.querySelector(`style[${SPLINE_LOGO_STYLE_ATTR}]`)).toBeTruthy();
  });

  it('renders no spline-viewer under reduced motion even with a real URL', async () => {
    mockMatchMedia(true);
    expect(prefersReducedMotion()).toBe(true);
    const el = await render({ sceneUrl: REAL_URL });
    expect(el.querySelector('spline-viewer')).toBeNull();
    expect(el.querySelector('.hero-backdrop')).toBeTruthy();
    expect(el.querySelector('h1.hero-watermark')).toBeTruthy();
    expect(viewerScripts().length).toBe(0);
  });
});
