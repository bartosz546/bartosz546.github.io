import { DICTIONARIES, EN, PL, Translations, plPlural } from './index';
import { PROJECTS } from '../models';
import { PROJECTS_PL } from '../models/project.data.pl';
import { PartyStatus } from '../party/party-mode.service';

const STATUSES: PartyStatus[] = ['idle', 'loading', 'playing', 'paused', 'blocked', 'error'];

/** Every string leaf of a dictionary, with its path. */
function strings(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
  }
  return [];
}

describe('plPlural', () => {
  const f = (n: number) => plPlural(n, 'projekt', 'projekty', 'projektów');

  it.each([
    [0, 'projektów'],
    [1, 'projekt'],
    [2, 'projekty'],
    [4, 'projekty'],
    [5, 'projektów'],
    [12, 'projektów'],
    [14, 'projektów'],
    [22, 'projekty'],
    [25, 'projektów'],
  ])('%i → %s', (n, form) => expect(f(n)).toBe(form));
});

describe('dictionaries', () => {
  it('maps each language to its dictionary', () => {
    expect(DICTIONARIES).toEqual({ pl: PL, en: EN });
  });

  it('builds the project count strings', () => {
    expect([0, 1, 2, 5, 10, 22].map(PL.work.count)).toEqual([
      '0 projektów',
      '1 projekt',
      '2 projekty',
      '5 projektów',
      '10 projektów',
      '22 projekty',
    ]);
    expect([0, 1, 2].map(EN.work.count)).toEqual(['0 projects', '1 project', '2 projects']);
  });

  it('has Polish copy for exactly the projects in PROJECTS', () => {
    expect(Object.keys(PROJECTS_PL).sort()).toEqual(PROJECTS.map((p) => p.name).sort());
    Object.values(PROJECTS_PL).forEach(({ tag, blurb }) => {
      expect(tag.trim()).not.toBe('');
      expect(blurb.trim()).not.toBe('');
    });
  });

  it.each([
    ['pl', PL],
    ['en', EN],
  ] as [string, Translations][])('has no empty %s strings (except the idle announcement)', (_, dict) => {
    strings(dict)
      .filter(([path]) => path !== 'party.announcements.idle')
      .forEach(([path, value]) => expect(value.trim(), path).not.toBe(''));
  });

  it('keeps both dictionaries structurally identical', () => {
    expect(strings(PL).map(([p]) => p)).toEqual(strings(EN).map(([p]) => p));
  });

  it('covers every party status with an announcement', () => {
    for (const dict of [PL, EN]) {
      expect(Object.keys(dict.party.announcements).sort()).toEqual([...STATUSES].sort());
      expect(dict.party.announcements.idle).toBe('');
    }
    expect(PL.party.announcements.playing).toContain('Shooting Stars');
  });
});
