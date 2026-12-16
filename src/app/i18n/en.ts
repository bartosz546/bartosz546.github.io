import { PARTY_TRACK_TITLE } from '../config/party.config';
import { Translations } from './i18n.types';

const CANT_PLAY = "Music can't play here, animations continue";

export const EN: Translations = {
  titles: { home: 'Bartosz Kurek', work: 'Work · Bartosz Kurek' },
  langSwitch: { groupLabel: 'Language', names: { pl: 'Polski', en: 'English' } },
  nav: { ariaLabel: 'Main', home: 'Home', about: 'About', work: 'Work', sayHello: 'Say hello' },
  party: {
    label: 'Party mode',
    description: 'Plays music with flashing animations',
    tapToPlay: 'Tap to play',
    pausedPlay: 'Music paused · Play',
    cantPlay: CANT_PLAY,
    announcements: {
      idle: '',
      loading: 'Loading…',
      playing: `Now playing: ${PARTY_TRACK_TITLE}`,
      blocked: 'Tap to play',
      paused: 'Music paused',
      error: CANT_PLAY,
    },
  },
  about: {
    eyebrow: 'About',
    heading: 'A little about me',
    intro:
      "I'm Bartosz Kurek, a software engineer who pairs modern AI tooling with 10+ years of production experience — shipping AI agent evaluation frameworks, enterprise maritime platforms, and blockchain systems that don't break.",
    facts: [
      { label: 'Based in', value: 'Cracow, Poland (Remote)' },
      { label: 'Into', value: 'AI tooling, maritime platforms, blockchain, 3D animations & art' },
    ],
  },
  contact: {
    heading: "Let's talk.",
    subline: 'Have a project, a question or just want to say hi? My inbox is open.',
    socialLabel: 'Social links',
  },
  footer: { credit: 'NEXBOT robot concept from the Spline Community, used under' },
  work: {
    eyebrow: 'Work',
    heading: 'All projects',
    count: (n) => `${n} ${n === 1 ? 'project' : 'projects'}`,
  },
  bubbleField: { region: 'Selected work', allProjects: 'All projects' },
  projectDetails: {
    close: 'Close project details',
    previous: 'Previous project',
    next: 'Next project',
    visit: 'Visit project',
  },
};
