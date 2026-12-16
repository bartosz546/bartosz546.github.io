# Activity Log

## 2026-07-22 — Spec update
- Replaced prd.md placeholder content/task list with the real design-handoff spec (Bartosz Kurek portfolio) per user decision. Source: `design_handoff_portfolio_angular/README.md` + `reference-design.html`.
- Task I1 (migrate to latest stable Angular) — checked `package.json`: project already on `@angular/core ^21.2.0` (current latest). No migration needed; marking N/A.

## Task 1 — Shared data models & assets — COMPLETE
- Added `src/app/models/{experience-entry,stat,project}.{model,data}.ts`, `tech-stack.data.ts`, `index.ts` with verbatim content from prd.md (8 experience entries, 4 stats, 15 projects, 14 tech items).
- Copied 16 asset files into `src/assets/`; wired `src/assets` → `assets` output in `angular.json` build target.
- Reviewer: no findings. Tests/build: PASS.

## Task 3 — Layout shell & Nav component — COMPLETE
- Added standalone `Nav` component (`src/app/components/nav/`) — wordmark, anchor links, "Available now" badge with static glow dot; wired into `AppComponent`, removed default scaffold markup.
- Added `scroll-behavior: smooth` globally.
- Reviewer found non-trivial issue: `app.spec.ts` still asserted on removed scaffold `h1` text, breaking `ng test`. Re-spawned developer to fix — replaced with an assertion that `app-nav` renders. Re-tested: PASS.

## Task 4 — Hero component — COMPLETE
- Added standalone `Hero` component: parallax orbs, fadeInDown eyebrow, verbatim hero copy/CTAs, signal-driven 3D photo tilt + orb parallax on mousemove, `prefers-reduced-motion` guard.
- Reviewer found non-trivial gap: no unit test for tilt/parallax math (prd.md explicitly requires it). Re-spawned developer to add `hero.spec.ts` covering transform calculations and reduced-motion guard.
- Tests/build: PASS (6/6 tests).

## Task 5 — Tech stack marquee component — COMPLETE
- Added standalone `TechMarquee` component: duplicated 14-item stack list into a 28-item seamless CSS marquee loop, `prefers-reduced-motion` guard.
- Reviewer: only trivial style-consistency nits (no fix needed). Tests/build: PASS.

## Task 6 — Experience component — COMPLETE
- Added standalone `Experience` component: 8-entry timeline from `EXPERIENCE_ENTRIES`, IntersectionObserver one-shot scroll-reveal, scroll-driven progress fill via pure `computeProgress()` method.
- Reviewer found 2 issues: (1) critical — `ng test` failed with `IntersectionObserver is not defined` in jsdom; (2) non-trivial — no test coverage for `computeProgress`. Re-spawned developer: added `src/test-setup.ts` IntersectionObserver stub wired via angular.json test target, added `experience.spec.ts` covering progress-calc edge cases.
- Tests/build: PASS (11/11 tests).

## Task 7 — Stats component — COMPLETE
- Added standalone `Stats` component: 4-column hairline grid from `STATS` model, reusing Experience's IntersectionObserver reveal pattern, 4→2 col responsive collapse.
- Reviewer: no findings. Tests/build: PASS (12/12 tests).

## Task 8 — Projects component — COMPLETE
- Added standalone `Projects` component: 15-card responsive grid (3→2→1 col) from `PROJECTS` model, per-card signal-driven 3D tilt + hover lift/shadow, combined with scroll-reveal (translateY baked into the same transform signal per card).
- Reviewer found non-trivial issue: card-to-DOM reveal mapping was a fragile positional zip with no test coverage of the riskiest logic (`ngAfterViewInit`/IntersectionObserver mapping). Re-spawned developer: replaced with a `WeakMap<Element, ProjectCard>` + length-guard, added a test that spies on `IntersectionObserver` and verifies the correct card updates. Re-reviewed: approved.
- Tests/build: PASS (17/17 tests).

## Task 9 — Contact/Footer component — COMPLETE
- Added standalone `Contact` component: reveal-tracked heading + 3 CTA pills (email/LinkedIn/GitHub), always-visible footer row + colophon note. Last of the 7 content sections — full page now assembled (Nav, Hero, TechMarquee, Experience, Stats, Projects, Contact).
- Reviewer: no findings. Tests/build: PASS (18/18 tests).

## Task 10 — Global responsive & accessibility polish — COMPLETE
- Manually browser-tested the assembled page (all 7 sections render correctly, all 16 images return 200, content verbatim-matches prd.md) and found a real bug: nav overflowed horizontally at mobile widths (479px content in a 375px viewport), clipping the Contact link and "Available now" badge off-screen.
- Fixed: `nav.scss` gets a `max-width:575px` media query (reduced padding/gap/link size, hides the decorative badge); added global `:focus-visible` outline (previously no focus styling existed anywhere); computed WCAG contrast for `--color-text-muted` on `--color-bg` = 6.01:1 (passes AA, no token change needed).
- Reviewer independently re-verified selector correctness and the contrast math. Re-tested live in browser post-fix: nav scrollWidth now exactly 375px (no overflow). Tests/build: PASS (18/18).

## Task 11 — Performance pass — COMPLETE (final task)
- Adopted `NgOptimizedImage` for the hero portrait (`ngSrc` + `priority` + explicit dimensions) and all 15 project cards (`fill` mode in a positioned wrapper).
- Ran a real Lighthouse audit against a production build: Accessibility 100/100. Performance scored 66-71/100 under default simulated throttling but 100/100 with throttling disabled.
- Reviewer pushed back on accepting that gap at face value. Re-spawned developer to dig into diagnostics: LCP element is actually the hero bio text (not an image), Render Delay is 91% of LCP, real main-thread work is ~0.5s, zero render-blocking resources, font-display already correct. Root cause: Lighthouse's Lantern simulator amplifies CSR-bootstrap time under 4x CPU/slow-4G simulation — an inherent characteristic of this prd.md-specified static CSR architecture (no SSR in scope; would be an inappropriate scope change at the last task), not a fixable defect.
- Also cleaned up a stray `lighthouse-report.json` left in the repo root and added it to `.gitignore`.
- Reviewer re-reviewed and approved. Tests/build: PASS (18/18).

## ALL TASKS COMPLETE
All 11 tasks (1-11; infrastructure Task I1 was N/A — already on latest Angular) from prd.md are implemented, reviewed, tested, and logged. The Bartosz Kurek portfolio site (design-handoff spec) is fully built: Nav, Hero, TechMarquee, Experience, Stats, Projects, Contact — responsive, accessible (100/100 Lighthouse a11y), and performance-audited.

## Task 2 — Design tokens & global styles — COMPLETE
- Migrated project to SCSS (`styles.scss`, `app.scss`, new component default in angular.json schematics).
- Added `src/app/_tokens.scss` with 32 CSS custom properties (colors, fonts, type scale, spacing, radii) matching prd.md verbatim.
- Added global keyframes (`floatSlow`, `fadeInDown`, `marquee`) to `styles.scss`; added Google Fonts links to `index.html`.
- Reviewer: no findings. Tests/build: PASS.

## 2026-12-15 — Redesign: light Spline-hero layout — COMPLETE
- Implemented new design (`bartosz-kurek-site.zip` handoff): Hero with Spline 3D background (gradient fallback while `SPLINE_SCENE_URL` in `src/app/config/spline.config.ts` is a placeholder or reduced motion is on), nav inside hero, 3 project bubbles (Lost Relics, Q88, Provably Fair; links only when `Project.url` is set), new About (3 fact cards) and Footer (NEXBOT CC BY 4.0 credit), rewritten dark Contact panel (email, GitHub, LinkedIn; phone dropped). New tokens/fonts (Space Grotesk + Inter). Removed TechMarquee/Experience/Stats/Projects components.
- Reviewer: approved with 2 non-trivial findings (unpinned Spline script loaded even on fallback; brittle placeholder test) + nits. Re-spawned developer: script now injected by Hero only when scene shown, pinned to @splinetool/viewer 2.0.249; test fixed; thumbnails use `fill`; unused router-outlet removed.
- Tests/build: PASS (21/21). Browser check: no console errors, no overflow at 375px, bubbles stack on mobile.

## 2026-12-15 — Hero: interactive robot layer + name watermark — COMPLETE
- Replaced the large hero heading with a giant low-contrast "Bartosz Kurek" watermark h1 behind the Spline scene; always-on gradient backdrop underneath; `<spline-viewer>` gets `events-target="global"` (follows cursor across the window), transparent background, `pointer-events:none` (no touch-scroll capture), no drag hint. Spline export steps documented in `spline.config.ts`.
- Reviewer requested changes (bubble 3 covered the watermark at 768–1440px; viewer could swallow touch scroll) + nits. Re-spawned developer; bubbles repositioned, fixes applied. Re-reviewed: approved.
- Tests/build: PASS (23/23). Browser at 375/768/1440: no console errors, no overflow, no bubble/watermark overlap.
- Open: robot not visible until a real `scene.splinecode` URL is set in `SPLINE_SCENE_URL` (user must remix/export NEXBOT in Spline).

## 2026-12-15 — Hero: real NEXBOT scene wired in — COMPLETE
- Remixed NEXBOT into the user's Spline account (background opacity 0, "NEXBOT" logo text hidden, renderer Both/Auto, mouse events Global) and exported as Spline Viewer; set `SPLINE_SCENE_URL` to the exported `scene.splinecode`. Custom Three.js robot idea dropped; footer CC BY 4.0 credit kept.
- Mobile `.hero-scene` resized so the robot fits between nav and stacked bubbles.
- Reviewer: approved (minor: ~32px canvas/bubble overlap at 375px, bubble draws over feet). Tests/build: PASS (23/23). Browser: robot renders with transparent bg over the watermark, head follows cursor; scene takes ~10-15s to appear.

## 2026-12-15 — Hero polish batch — COMPLETE
- Watermark font → Orbitron 700 uppercase (`--font-display`), resized to fit 375–1440 without bubble overlap.
- About "Based in" → Cracow, Poland (Remote).
- "Built with Spline" badge hidden via style injected into the viewer's shadow root (MutationObserver keeps it; cleaned up on destroy). Note: hiding the badge on Spline's free plan may conflict with Spline's terms — user informed.
- Project bubbles restyled as pure-CSS soap bubbles in a new `ProjectBubble` component (iridescent rim, highlights, float, hover scale, reduced-motion off); hero.scss back under the 4kB budget.
- Renamed "Lost Relics — Slot Game" → "Lost Relics".
- Reviewer: approved (nits only). Tests/build: PASS (28/28). Browser 375/1024/1440: no errors/overflow, badge hidden.

## 2026-12-15 — Hero: neon futuristic backdrop — COMPLETE
- Hero is now a dark "neon night stage": new `NeonBackdrop` component (`src/app/components/neon-backdrop/`) with drifting cyan/violet/magenta aurora blobs, scrolling perspective synthwave grid + glowing horizon, canvas particles with glow sprites and occasional light streaks (`neon-particles.ts`: DPR cap, pauses when hidden/offscreen/reduced-motion, full cleanup), scanlines, sheen sweep, vignette. "Bartosz Kurek" watermark gets a shimmering neon gradient fill + glow. New `--neon-*` tokens; nav tokens scoped to dark; neon line at hero's bottom edge. Rest of the site stays light.
- Reviewer requested changes (bubble sub-labels/count fell below 4.5:1 on the dark stage; dialog inherited dark color-scheme; per-frame allocation; 0×0 resize collapse; fragile rAF test) + nits. Re-spawned developer: labels → ink-soft and frostier bubble/pill glass, `.work` color-scheme light, `NEON_WINDOW` token for tests, live reduced-motion listener. Re-review: approved; 2 minor follow-ups (dialog counter contrast, redraw on resize while paused) also fixed.
- Tests/build: PASS (77/77, no budget warnings). Browser desktop/375px/dialog: no errors, no overflow, readable. Reduced motion verified by unit tests only (pane can't emulate it).

## 2026-12-16 — Party Mode (light default restored + neon/music toggle) — COMPLETE
- Original light hero restored as default (exact pre-neon values; NeonBackdrop/canvas only created in party mode). New "Party mode" toggle in the header (aria-pressed; icon-only 44px on mobile).
- Party on: neon stage + `PartyFx` (beat flares, downbeat wash/shockwave, synthwave sun, robot halo, per-bar hue shift on auroras), particle pulses/shooting-star bursts, bubble bounce ripple, robot head-bang — all scoped to `.hero.party`. Music: Bag Raiders "Shooting Stars" (YouTube feA64wXhbjo) in a visible ≥200×200 youtube-nocookie mini-player, starts and loops at 0:22 (chorus). Beat sync: 125 BPM phase-locked to `getCurrentTime()` (`src/app/party/`), hard 3 Hz flip cap (WCAG 2.3.1); error fallback = free-running clock + "Open on YouTube". Mobile: minimise pauses + collapses player. Reduced motion: music + palette, no beat effects. Config in `src/app/config/party.config.ts` (`FIRST_BEAT_OFFSET_S` still 0 — tune by ear).
- Reviewer: 3 rounds (mobile player overlap, 3 Hz guard incl. seeks, focus handling, live region, idle-pause vs pop animations, mod() fallback, hue/red, filter cost) → APPROVED. User added 0:22 start mid-task.
- Tests/build: PASS (147/147, no budget warnings). Browser desktop + 375px: embed plays from 0:22, beat alternates ~480ms, toggle off restores light hero, minimise/expand/close + focus OK, no console errors (only known third-party warnings).

## 2026-12-16 — Party Mode v2: local MP3, audio-reactive dance, robot arms, neon button — COMPLETE
- YouTube removed (youtube-api, party-player, `_player.scss` deleted). Music = local `public/audio/shooting-stars.mp3` (user-supplied), preloaded at app start (`preload='auto'`, `metadata` under Save-Data), cue/loop point `PARTY_START_S = 23.5`; play() inside the click; blocked/paused/error hints + live region live in the toggle.
- Audio-reactive dance adapted from HyperFrames "audio-reactive" skill (read, not installed): `npm run features` (ffmpeg + `scripts/extract-audio-features.mjs`) pre-extracts bass/mid/high/energy, kicks/hats, beat offset (0.33 s) and sections into `public/audio/shooting-stars.features.json` (~69 kB, committed). `dance-engine.ts` + `choreography.ts` + `dance-envelope.ts`: attack/release envelopes, per-section moves (intro/verse/build/chorus), bubbles hop/squash/wave, robot element nearly still (≤4px bob on kicks), camera punch, grid speed by energy. Stiff per-beat CSS keyframes removed. Fallback: section map + 125 BPM grid.
- Robot arms dance inside the Spline scene via `spline-viewer._spline` runtime (`robot-arms.ts`, `robot-arms-rig.ts`): free axes `Hand LEFT.rotation.x` + `arm.rotation.z` on both rigs (found by name/parent, not uuid), alternate L/R on kicks, both up on chorus downbeats; cursor-follow off during party; base pose cached per scene and restored on stop.
- Party Mode button: neon pill before the nav links (`[PARTY MODE] | About · Work · Say hello`), conic gradient ring + glow attention motion for ~5 s after load (WCAG 2.2.2), pressed = gradient fill + stop icon + EQ bars, 48px icon on mobile.
- WCAG 2.3.1: one shared FlashGuard for hue switches + flare/wash/ring (≤3 rises/s, verified against the real features file).
- Reviewer: 2 rounds → APPROVED (combined flash guard, hot-path allocations, retry after media error, pop snap, grid jump, rig base capture/restore hardening). Tests/build: PASS (289/289 incl. other work; party scope 214/214). Browser: preload 206, start 23.5 s, loop OK, dance + arms move, stop restores everything, no console errors.
- Note: unrelated `/work` page work by another session was landing concurrently (pages/work, app.routes, app.config.ts, hero.ts).

## 2026-12-16 — Work page (`/work`, all projects) — COMPLETE
- Nav "Work" now routes to a separate lazy `/work` page (`src/app/pages/work/`) listing all 15 projects as cards; each card opens the existing ProjectDetails dialog, focus returns to the card on close, h1 focused on arrival. Home content moved to `pages/home/`; `app.html` = `<main><router-outlet/></main>` + footer.
- Path routing (not hash, so `/#about` fragments keep working); GitHub Pages deep links rely on `ng deploy`'s 404.html copy. Anchor scrolling + `onSameUrlNavigation: 'reload'`. Nav uses routerLink/fragment, `aria-current="page"` on Work. Titles: "Bartosz Kurek" / "Work · Bartosz Kurek".
- Party mode keeps playing across pages (root service). Fix: hero now unloads the Spline viewer on destroy (was spamming WebGPU errors after navigating away).
- Reviewer: CHANGES REQUESTED (h2 inside button, nested header, focus style, spy timing) → fixed → APPROVED. Tester: LCP `priority` warning on mobile → fixed (`[priority]="i < 3"`).
- Tests/build: PASS (297/297, no budget warnings). Browser desktop + 375px: grid, dialog, focus return, /work → /#about scroll OK.

## 2026-12-16 — Projects cleanup, Twin Spin, Home nav link — COMPLETE
- Removed gambling projects (user-confirmed): Crypto Miner, European Roulette, Video Poker, Blackjack, Hive Stone, To The Mars + their thumbnails. Kept Lost Relics (user override) and both Provably Fair projects.
- Added NetEnt "Twin Spin" (Game Dev · NetEnt, link to netent.com); thumbnail `twin-spin-thumbnail.webp` from NetEnt's game-page splash art (user approved download). 10 projects; featured 8 (Twin Spin replaces European Roulette).
- Nav: "Home" link first (/#top, re-scrolls when already on home, aria-current only on '/'); mobile link padding reduced so 4 links fit at 375px.
- Reviewer: APPROVED (minors: tight mobile spacing, stale nav.scss comment). Tests/build: PASS (298/298). Browser desktop + 375px: OK, no console errors.

## 2026-12-16 — Polish translation (default) + PL/EN switcher — COMPLETE
- Runtime i18n, no new deps: signal-based `TranslationService` (`src/app/i18n/`) with typed pl/en dictionaries, default `pl`, choice persisted in `localStorage['bk.lang']` (in-memory fallback), `<html lang>` follows; `index.html` now `lang="pl"`.
- All user-facing copy translated (nav, party toggle, about, contact, footer, /work incl. Polish plural count, bubble field, project details); project tags/blurbs in `models/project.data.pl.ts` (names stay English as identity keys). `LocalizedTitleStrategy` translates route titles and re-applies on language change.
- New `LangSwitch` (PL | EN segmented control) in header; accessible names "PL – Polski"/"EN – English" (label-in-name). Header layout adjusted for 768–959px and 360/375px. `tsconfig.app.json` excludes `test-setup.ts` (global beforeEach clears storage/lang).
- Reviewer: APPROVED with findings (WCAG 2.5.3 label-in-name, tablet wrap, Polish wording) → all fixed.
- Tests/build: PASS (335/335, 35 files, no budget warnings).
