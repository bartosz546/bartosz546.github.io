import { TestBed } from '@angular/core/testing';
import { BubbleField } from './bubble-field';
import { POP_MS, REFORM_MS } from '../project-bubble/project-bubble';
import { DETAILS_CLOSE_MS } from '../project-details/project-details';
import { FEATURED_PROJECTS, PROJECTS } from '../../models';

function mockMatchMedia(reduce: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('reduced-motion') ? reduce : true,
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

async function render() {
  const fixture = TestBed.createComponent(BubbleField);
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const sync = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { fixture, el, sync };
}

describe('BubbleField', () => {
  let original: PropertyDescriptor | undefined;

  beforeEach(async () => {
    original = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    mockMatchMedia(false);
    await TestBed.configureTestingModule({ imports: [BubbleField] }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (original) Object.defineProperty(window, 'matchMedia', original);
    else delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it('is a labelled region with one bubble button per featured project', async () => {
    const { el } = await render();
    expect(el.getAttribute('role')).toBe('region');
    expect(el.getAttribute('aria-label')).toBe('Wybrane projekty');
    const buttons = el.querySelectorAll('app-project-bubble button.bubble');
    expect(buttons.length).toBe(8);
    expect(Array.from(buttons).map((b) => b.querySelector('.bubble-title')?.textContent?.trim())).toEqual(
      FEATURED_PROJECTS.map((p) => p.name),
    );
  });

  it('gives each slot a 0-3 stagger index --i for the Party Mode bounce', async () => {
    const { el } = await render();
    const slots = Array.from(el.querySelectorAll<HTMLElement>('app-project-bubble.slot'));
    expect(slots.length).toBe(8);
    expect(slots.map((s) => s.style.getPropertyValue('--i'))).toEqual(['0', '1', '2', '3', '0', '1', '2', '3']);
  });

  it('pops a clicked bubble, then opens the dialog at that project', async () => {
    vi.useFakeTimers();
    const { el, sync } = await render();
    const host = el.querySelectorAll('app-project-bubble')[1];
    (host.querySelector('.bubble') as HTMLButtonElement).click();
    await sync();
    expect(host.classList.contains('is-popping')).toBe(true);
    const dialog = el.querySelector('dialog')!;
    expect(dialog.open).toBe(false);
    vi.advanceTimersByTime(POP_MS);
    await sync();
    expect(dialog.open).toBe(true);
    const index = PROJECTS.findIndex((p) => p.name === FEATURED_PROJECTS[1].name);
    expect(dialog.querySelector('h2')?.textContent?.trim()).toBe(FEATURED_PROJECTS[1].name);
    expect(dialog.querySelector('.counter')?.textContent?.trim()).toBe(`${index + 1} / ${PROJECTS.length}`);
  });

  it('re-forms the popped bubble and focuses it when the dialog closes', async () => {
    vi.useFakeTimers();
    const { el, sync } = await render();
    const host = el.querySelectorAll('app-project-bubble')[0];
    const btn = host.querySelector('.bubble') as HTMLButtonElement;
    btn.click();
    await sync();
    vi.advanceTimersByTime(POP_MS);
    await sync();
    const dialog = el.querySelector('dialog')!;
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    vi.advanceTimersByTime(DETAILS_CLOSE_MS);
    await sync();
    expect(dialog.open).toBe(false);
    expect(host.classList.contains('is-reforming')).toBe(true);
    vi.advanceTimersByTime(REFORM_MS);
    await sync();
    expect(host.classList.contains('is-reforming')).toBe(false);
    expect(document.activeElement).toBe(btn);
  });

  it('"All projects" opens the dialog at the first project and returns focus to the pill', async () => {
    vi.useFakeTimers();
    const { el, sync } = await render();
    const pill = el.querySelector('.all-projects') as HTMLButtonElement;
    expect(pill.textContent?.replace(/\s+/g, ' ').trim()).toBe(`Wszystkie projekty (${PROJECTS.length})`);
    pill.click();
    await sync();
    const dialog = el.querySelector('dialog')!;
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('.counter')?.textContent?.trim()).toBe(`1 / ${PROJECTS.length}`);
    expect(dialog.querySelector('h2')?.textContent?.trim()).toBe(PROJECTS[0].name);
    (dialog.querySelector('.close') as HTMLButtonElement).click();
    vi.advanceTimersByTime(DETAILS_CLOSE_MS);
    await sync();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(pill);
  });

  it('under reduced motion: no drift, home slots, and no droplets', async () => {
    mockMatchMedia(true);
    vi.useFakeTimers();
    const { el, sync } = await render();
    expect(el.hasAttribute('data-drift')).toBe(false);
    const host = el.querySelector('app-project-bubble') as HTMLElement;
    expect(host.style.getPropertyValue('--hx')).toBe('12%');
    expect(host.style.getPropertyValue('--hy')).toBe('18%');
    expect(host.style.transform).toBe('');
    (host.querySelector('.bubble') as HTMLButtonElement).click();
    await sync();
    expect(host.classList.contains('is-popping')).toBe(true);
    expect(host.querySelector('app-bubble-pop')).toBeNull();
    vi.advanceTimersByTime(POP_MS);
    await sync();
    expect(el.querySelector('dialog')!.open).toBe(true);
  });
});
