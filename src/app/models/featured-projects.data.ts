import { Project } from './project.model';
import { PROJECTS } from './project.data';

export const FEATURED_PROJECT_NAMES = [
  'Lost Relics',
  'Q88',
  'Provably Fair Certification Standard',
  'Visit Pieniny',
  'Dapp Connect',
  'Provably Fair Lottery',
  'STEEM Secure Login',
  'European Roulette',
] as const;

export function selectFeaturedProjects(source: readonly Project[], names: readonly string[]): Project[] {
  return names.map((name) => {
    const project = source.find((p) => p.name === name);
    if (!project) {
      throw new Error(`Featured project not found: "${name}"`);
    }
    return project;
  });
}

export const FEATURED_PROJECTS: Project[] = selectFeaturedProjects(PROJECTS, FEATURED_PROJECT_NAMES);
