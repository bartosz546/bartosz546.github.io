import { TestBed } from '@angular/core/testing';
import { POP_MS, ProjectBubble } from './project-bubble';
import { Project } from '../../models';
import { PROJECTS_PL } from '../../models/project.data.pl';
import { TranslationService } from '../../i18n/translation.service';

const BASE: Project = { image: 'Q88.png', tag: 'Maritime SaaS', name: 'Q88', blurb: '', url: 'https://example.com' };

async function render(project: Project = BASE) {
  const fixture = TestBed.createComponent(ProjectBubble);
  fixture.componentRef.setInput('project', project);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('ProjectBubble', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ProjectBubble] }).compileComponents();
  });

  afterEach(() => vi.useRealTimers());

  it('renders a dialog-opening button without links or arrows', async () => {
    const { el } = await render();
    const btn = el.querySelector('.bubble') as HTMLButtonElement;
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.type).toBe('button');
    expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(el.querySelector('a')).toBeNull();
    expect(el.querySelector('svg')).toBeNull();
  });

  it('renders the title, tag and a decorative thumbnail', async () => {
    const { fixture, el } = await render();
    expect(el.querySelector('.bubble-title')?.textContent?.trim()).toBe('Q88');
    expect(el.querySelector('.bubble-sub')?.textContent?.trim()).toBe(PROJECTS_PL['Q88'].tag);
    TestBed.inject(TranslationService).setLang('en');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('.bubble-sub')?.textContent?.trim()).toBe('Maritime SaaS');
    const img = el.querySelector('.bubble-thumb img');
    expect(img?.getAttribute('src')).toBe('assets/Q88.png');
    expect(img?.getAttribute('alt')).toBe('');
  });

  it('pops on click and emits popped after POP_MS', async () => {
    vi.useFakeTimers();
    const { fixture, el } = await render();
    const popped = vi.fn();
    fixture.componentInstance.popped.subscribe(popped);
    (el.querySelector('.bubble') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.classList.contains('is-popping')).toBe(true);
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.hasAttribute('inert')).toBe(true);
    expect(el.querySelectorAll('app-bubble-pop .pop-drop').length).toBe(12);
    vi.advanceTimersByTime(POP_MS - 1);
    expect(popped).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(popped).toHaveBeenCalledTimes(1);
    fixture.detectChanges();
    expect(el.classList.contains('is-hidden')).toBe(true);
    expect(el.querySelector('app-bubble-pop')).toBeNull();
  });
});
