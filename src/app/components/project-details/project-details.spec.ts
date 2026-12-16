import { TestBed } from '@angular/core/testing';
import { ProjectDetails } from './project-details';
import { PROJECTS, Project } from '../../models';
import { PROJECTS_PL } from '../../models/project.data.pl';
import { TranslationService } from '../../i18n/translation.service';

const WITH_URL: Project[] = [
  { image: 'Q88.png', tag: 'A', name: 'Linked', blurb: 'one', url: 'https://example.com' },
  { image: 'Q88.png', tag: 'B', name: 'Plain', blurb: 'two' },
];

async function render(projects?: Project[]) {
  const fixture = TestBed.createComponent(ProjectDetails);
  if (projects) fixture.componentRef.setInput('projects', projects);
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const cmp = fixture.componentInstance;
  const sync = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { fixture, el, cmp, sync, dialog: () => el.querySelector('dialog')! };
}

describe('ProjectDetails', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ProjectDetails] }).compileComponents();
  });

  it('opens at the given project with an "n / total" counter', async () => {
    const { el, cmp, sync, dialog } = await render();
    cmp.open(3);
    await sync();
    expect(dialog().open).toBe(true);
    expect(el.querySelector('h2')?.textContent?.trim()).toBe(PROJECTS[3].name);
    expect(el.querySelector('.counter')?.textContent?.trim()).toBe(`4 / ${PROJECTS.length}`);
  });

  it('wraps prev/next through all projects', async () => {
    const { el, cmp, sync } = await render();
    cmp.open(PROJECTS.length - 1);
    await sync();
    (el.querySelector('[aria-label="Następny projekt"]') as HTMLButtonElement).click();
    await sync();
    expect(el.querySelector('.counter')?.textContent?.trim()).toBe(`1 / ${PROJECTS.length}`);
    (el.querySelector('[aria-label="Poprzedni projekt"]') as HTMLButtonElement).click();
    await sync();
    expect(el.querySelector('.counter')?.textContent?.trim()).toBe(`${PROJECTS.length} / ${PROJECTS.length}`);
  });

  it('shows the Polish tag, blurb and controls by default', async () => {
    const { el, cmp, sync } = await render();
    cmp.open(0);
    await sync();
    const pl = PROJECTS_PL[PROJECTS[0].name];
    expect(el.querySelector('.tag')?.textContent?.trim()).toBe(pl.tag);
    expect(el.querySelector('.blurb')?.textContent?.trim()).toBe(pl.blurb);
    expect(el.querySelector('.close')?.getAttribute('aria-label')).toBe('Zamknij szczegóły projektu');
  });

  it('switches to English in place', async () => {
    const { el, cmp, sync } = await render(WITH_URL);
    cmp.open(0);
    await sync();
    expect(el.querySelector('a.visit')?.textContent).toContain('Zobacz projekt');
    TestBed.inject(TranslationService).setLang('en');
    await sync();
    expect(el.querySelector('a.visit')?.textContent).toContain('Visit project');
    expect(el.querySelector('.close')?.getAttribute('aria-label')).toBe('Close project details');
    expect(el.querySelector('[aria-label="Next project"]')).not.toBeNull();
    expect(el.querySelector('[aria-label="Previous project"]')).not.toBeNull();
  });

  it('steps with the arrow keys', async () => {
    const { el, cmp, sync, dialog } = await render();
    cmp.open(0);
    await sync();
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await sync();
    expect(el.querySelector('h2')?.textContent?.trim()).toBe(PROJECTS[1].name);
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await sync();
    expect(el.querySelector('h2')?.textContent?.trim()).toBe(PROJECTS[PROJECTS.length - 1].name);
  });

  it('renders the visit link only when the project has a url', async () => {
    const { el, cmp, sync } = await render(WITH_URL);
    cmp.open(0);
    await sync();
    const link = el.querySelector('a.visit') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://example.com');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    cmp.step(1);
    await sync();
    expect(el.querySelector('a.visit')).toBeNull();
  });

  it('is labelled by the project title', async () => {
    const { el, cmp, sync, dialog } = await render();
    cmp.open(1);
    await sync();
    const id = dialog().getAttribute('aria-labelledby')!;
    expect(el.querySelector(`#${id}`)?.textContent?.trim()).toBe(PROJECTS[1].name);
  });

  it('closes on cancel (Esc) after the close animation and emits closed', async () => {
    vi.useFakeTimers();
    try {
      const { cmp, sync, dialog } = await render();
      const closed = vi.fn();
      cmp.closed.subscribe(closed);
      cmp.open(0);
      await sync();
      const cancel = new Event('cancel', { cancelable: true });
      dialog().dispatchEvent(cancel);
      expect(cancel.defaultPrevented).toBe(true);
      vi.advanceTimersByTime(250);
      expect(dialog().open).toBe(false);
      expect(closed).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
