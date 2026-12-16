import { PARTY_TRACK_TITLE } from '../config/party.config';
import { Translations } from './i18n.types';
import { plPlural } from './plural';

const CANT_PLAY = 'Nie można tu odtworzyć muzyki, animacje działają dalej';

export const PL: Translations = {
  titles: { home: 'Bartosz Kurek', work: 'Projekty · Bartosz Kurek' },
  langSwitch: { groupLabel: 'Wybór języka', names: { pl: 'Polski', en: 'English' } },
  nav: { ariaLabel: 'Menu główne', home: 'Start', about: 'O mnie', work: 'Projekty', sayHello: 'Napisz' },
  party: {
    label: 'Tryb imprezy',
    description: 'Odtwarza muzykę z migającymi animacjami',
    tapToPlay: 'Dotknij, aby odtworzyć',
    pausedPlay: 'Muzyka wstrzymana · Odtwórz',
    cantPlay: CANT_PLAY,
    announcements: {
      idle: '',
      loading: 'Ładowanie…',
      playing: `Teraz gra: ${PARTY_TRACK_TITLE}`,
      blocked: 'Dotknij, aby odtworzyć',
      paused: 'Muzyka wstrzymana',
      error: CANT_PLAY,
    },
  },
  about: {
    eyebrow: 'O mnie',
    heading: 'Kilka słów o mnie',
    intro:
      'Jestem Bartosz Kurek, inżynier oprogramowania, który łączy nowoczesne narzędzia AI z ponad 10-letnim doświadczeniem produkcyjnym — tworzę frameworki do ewaluacji agentów AI, korporacyjne platformy dla branży morskiej i systemy blockchain, które nie zawodzą.',
    facts: [
      { label: 'Lokalizacja', value: 'Kraków, Polska (zdalnie)' },
      { label: 'Zainteresowania', value: 'Narzędzia AI, platformy morskie, blockchain, animacje 3D i sztuka' },
    ],
  },
  contact: {
    heading: 'Porozmawiajmy.',
    subline: 'Masz projekt, pytanie albo po prostu chcesz się przywitać? Moja skrzynka jest otwarta.',
    socialLabel: 'Media społecznościowe',
  },
  footer: { credit: 'Koncepcja robota NEXBOT ze społeczności Spline, użyta na licencji' },
  work: {
    eyebrow: 'Projekty',
    heading: 'Wszystkie projekty',
    count: (n) => `${n} ${plPlural(n, 'projekt', 'projekty', 'projektów')}`,
  },
  bubbleField: { region: 'Wybrane projekty', allProjects: 'Wszystkie projekty' },
  projectDetails: {
    close: 'Zamknij szczegóły projektu',
    previous: 'Poprzedni projekt',
    next: 'Następny projekt',
    visit: 'Zobacz projekt',
  },
};
