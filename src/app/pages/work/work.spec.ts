import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { WorkPage } from './work';
import { PROJECTS, Project } from '../../models';
import { PARTY_AUDIO_FACTORY } from '../../party/party-audio';

const CUSTOM: Project[] = [
  { image: 'Q88.png', tag: 'A', name: 'Alpha', blurb: 'first' },
  { image: 'Q88.png', tag: 'B', name: 'Beta', blurb: 'second' },
];

async function render(projects?: Project[]) {
  const fixture = TestBed.createComponent(WorkPage);
  if (projects) fixture.componentRef.setInput('projects', projects);
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const sync = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { fixture, el, sync, items: () => Array.from(el.querySelectorAll<HTMLLIElement>('.grid > li')),
    cards: () => Array.from(el.querySelectorAll<HTMLButtonElement>('.grid > li h2 > button')) };
}

describe('WorkPage', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WorkPage],
      providers: [provideRouter([]), { provide: PARTY_AUDIO_FACTORY, useValue: vi.fn(() => null) }],
    }).compileComponents();
  });

  it('includes the site nav', async () => {
    const { el } = await render();
    expect(el.querySelector('app-nav header')).toBeTruthy();
  });

  it('renders a labelled section with the heading, eyebrow and count', async () => {
    const { el } = await render();
    const section = el.querySelector('section')!;
    expect(section.getAttribute('aria-labelledby')).toBe('work-heading');
    const h1 = el.querySelector('h1')!;
    expect(h1.id).toBe('work-heading');
    expect(h1.textContent?.trim()).toBe('All projects');
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(el.querySelector('.eyebrow')?.textContent?.trim()).toBe('Work');
    expect(el.querySelector('.count')?.textContent?.trim()).toBe(`${PROJECTS.length} projects`);
    expect(PROJECTS.length).toBe(15);
  });

  it('renders one card per project with tag, name (as a dialog button in an h2) and blurb', async () => {
    const { el, items } = await render();
    expect(el.querySelector('ul.grid')?.getAttribute('role')).toBe('list');
    const list = items();
    expect(list.length).toBe(15);
    list.forEach((li, i) => {
      const button = li.querySelector('h2 > button')!;
      expect(button.getAttribute('type')).toBe('button');
      expect(button.getAttribute('aria-haspopup')).toBe('dialog');
      expect(button.textContent?.trim()).toBe(PROJECTS[i].name);
      expect(li.querySelectorAll('button').length).toBe(1);
      expect(li.querySelector('.tag')?.textContent?.trim()).toBe(PROJECTS[i].tag);
      expect(li.querySelector('.blurb')?.textContent?.trim()).toBe(PROJECTS[i].blurb);
      expect(li.querySelector('img')?.getAttribute('src')).toContain(PROJECTS[i].image);
    });
  });

  it('renders the nav without wrapping it in a second header', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('header').length).toBe(1);
  });

  it('focuses the heading after render', async () => {
    const { el } = await render();
    expect(document.activeElement).toBe(el.querySelector('h1'));
  });

  it('opens the details dialog at the clicked project', async () => {
    const { el, sync, cards } = await render();
    cards()[4].click();
    await sync();
    const dialog = el.querySelector('dialog')!;
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2')?.textContent?.trim()).toBe(PROJECTS[4].name);
  });

  it('returns focus to the originating card when the dialog closes', async () => {
    const { el, sync, cards } = await render();
    cards()[2].click();
    await sync();
    const dialog = el.querySelector('dialog')!;
    dialog.close();
    await sync();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(cards()[2]);
  });

  it('prioritises the first three thumbnails (likely LCP) and lazy-loads the rest', async () => {
    const { items } = await render();
    const imgs = items().map((li) => li.querySelector('img')!);
    imgs.slice(0, 3).forEach((img) => expect(img.getAttribute('fetchpriority')).toBe('high'));
    imgs.slice(3).forEach((img) => {
      expect(img.getAttribute('fetchpriority')).not.toBe('high');
      expect(img.getAttribute('loading')).toBe('lazy');
    });
  });

  it('handles an empty project list', async () => {
    const { el, items } = await render([]);
    expect(items().length).toBe(0);
    expect(el.querySelector('.count')?.textContent?.trim()).toBe('0 projects');
  });

  it('accepts a custom project list', async () => {
    const { el, cards } = await render(CUSTOM);
    expect(cards().map((c) => c.textContent?.trim())).toEqual(['Alpha', 'Beta']);
    expect(el.querySelector('.count')?.textContent?.trim()).toBe('2 projects');
  });
});
