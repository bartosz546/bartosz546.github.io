import { FEATURED_PROJECTS, selectFeaturedProjects } from './featured-projects.data';
import { PROJECTS } from './project.data';

describe('FEATURED_PROJECTS', () => {
  it('resolves all eight featured projects in order', () => {
    expect(FEATURED_PROJECTS.map((p) => p.name)).toEqual([
      'Lost Relics',
      'Q88',
      'Provably Fair Certification Standard',
      'Visit Pieniny',
      'Dapp Connect',
      'Provably Fair Lottery',
      'STEEM Secure Login',
      'European Roulette',
    ]);
    FEATURED_PROJECTS.forEach((p) => expect(PROJECTS).toContain(p));
  });

  it('throws when a featured name is missing', () => {
    expect(() => selectFeaturedProjects(PROJECTS, ['Does Not Exist'])).toThrow(/Does Not Exist/);
  });
});
