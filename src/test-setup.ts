// Global test environment polyfills for Vitest (jsdom does not implement these).

class IntersectionObserverStub implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = '';
  readonly thresholds: ReadonlyArray<number> = [];

  // Exposed so specs can manually simulate intersection events by invoking
  // the callback the component registered, e.g.:
  //   const observer = <captured via a spy on window.IntersectionObserver>;
  //   observer.callback([{ target: el, isIntersecting: true } as IntersectionObserverEntry], observer);
  constructor(public readonly callback: IntersectionObserverCallback = () => {}) {}

  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

if (typeof globalThis.IntersectionObserver === 'undefined') {
  globalThis.IntersectionObserver = IntersectionObserverStub as unknown as typeof IntersectionObserver;
}

class ResizeObserverStub implements ResizeObserver {
  constructor(public readonly callback: ResizeObserverCallback = () => {}) {}
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

// jsdom implements <dialog> without the modal API.
if (typeof HTMLDialogElement !== 'undefined') {
  const proto = HTMLDialogElement.prototype;
  if (typeof proto.showModal !== 'function') {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
  if (typeof proto.close !== 'function') {
    proto.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
}

// jsdom has no canvas backend; specs that need a context override this with vi.spyOn.
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];
}

// Every spec starts in the default language: no stored choice, no leftover <html lang>.
beforeEach(() => {
  try {
    globalThis.localStorage?.clear();
  } catch {
    // Storage unavailable.
  }
  document.documentElement.removeAttribute('lang');
});
