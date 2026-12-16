import { Project } from './project.model';

/** Polish tag and blurb per project, keyed by the (untranslated) project name. */
export const PROJECTS_PL: Record<string, Pick<Project, 'tag' | 'blurb'>> = {
  'Visit Pieniny': {
    tag: 'Prototyp · CSS',
    blurb: 'Strona promująca region Pienin z zabawnymi, nowoczesnymi animacjami CSS i interaktywną, skalowalną mapą.',
  },
  'Provably Fair Certification Standard': {
    tag: 'Architektura · Zaufanie',
    blurb:
      'Framework certyfikacji provably fair, który weryfikuje logikę uczciwości i zapewnia przejrzystą i możliwą do audytu weryfikację gier.',
  },
  'Position List — Q88 (Android)': {
    tag: 'Mobile · Android',
    blurb: 'Aplikacja na Androida, która pomaga brokerom żeglugowym i armatorom znajdować najlepsze okazje rynkowe.',
  },
  'Position List — Q88 (iOS)': {
    tag: 'Mobile · iOS',
    blurb: 'Wersja na iOS morskiej platformy z okazjami rynkowymi, dostarczona w zaledwie 3 miesiące.',
  },
  'Dapp Connect': {
    tag: 'Założyciel · Blockchain',
    blurb:
      'System autoryzacji dla dAppów na Cardano, Solanie i Ethereum, zbudowany w oparciu o nowoczesne web komponenty Angulara i Node.js.',
  },
  Q88: {
    tag: 'Platforma · Branża morska',
    blurb: 'Platforma danych morskich, która centralizuje dokumentację statków, kwestionariusze i dane operacyjne.',
  },
  'Lost Relics': {
    tag: 'Gamedev · NetEnt',
    blurb:
      'Główna logika gry i wydajne animacje po stronie klienta dla jednego z najlepiej sprzedających się slotów, który przyniósł ponad 20 mln USD przychodu.',
  },
  'Twin Spin': {
    tag: 'Gamedev · NetEnt',
    blurb:
      'Główna logika gry i animacje po stronie klienta dla klasycznego video slotu z 243 sposobami wygranej i rozszerzającymi się, połączonymi bębnami Twin Reels.',
  },
  'STEEM Secure Login': {
    tag: 'Założyciel · Web3',
    blurb: 'Jeden z pierwszych portfeli Web 3.0 w formie rozszerzenia przeglądarki, stworzony dla blockchaina STEEM.',
  },
  'Provably Fair Lottery': {
    tag: 'Blockchain · HIVE',
    blurb:
      'Prototyp loterii na blockchainie HIVE z protokołem Provably Fair, zapewniający weryfikowalne losowania odporne na manipulacje.',
  },
};
