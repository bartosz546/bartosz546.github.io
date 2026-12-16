import { BeatInfo } from './beat-clock';
import {
  DanceEnv,
  DanceEvent,
  DanceInput,
  DanceListener,
  GRID_CELL_PX,
  LightState,
  Lights,
  Pose,
  createLightState,
  createLights,
  createPose,
  danceFrame,
  followEnv,
  restEnv,
  stepLights,
} from './choreography';
import { FlashGuard, follow } from './dance-envelope';
import { ArmsInput, ArmsState, armsAtRest, createArmsState, stepArms } from './robot-arms';
import { RobotArmsRig } from './robot-arms-rig';

export interface DanceEngineOptions {
  /** The hero section: receives data-dance; every animated element is looked up inside it. */
  stage: HTMLElement;
  win: Window;
  /** True on phone-sized viewports (pixel amplitudes × 0.6). Read when the cache rebuilds. */
  mobile?: () => boolean;
  /** Per-frame events, called from the rAF loop (outside Angular). The object is reused. */
  onEvent?: DanceListener;
  /** WCAG 2.3.1 guard shared with BeatDriver's bar-hue switch. */
  flashGuard?: FlashGuard;
  /** Called after the engine destroyed itself because the visitor turned on reduced motion. */
  onReducedMotion?: () => void;
  /** Connects the robot's arm rig inside the Spline scene (tests pass a fake). */
  attachArms?: (viewer: Element) => Pick<RobotArmsRig, 'apply' | 'restore' | 'alive'> | null;
}

type ArmsRig = Pick<RobotArmsRig, 'apply' | 'restore' | 'alive'>;

/** Pop/reform animations own the bubble: freeze its dance transform meanwhile. */
const FROZEN_CLASSES = ['is-popping', 'is-reforming'] as const;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
/** Presence fade in/out when the music starts/stops (s). */
const PRESENCE_ATTACK_S = 0.12;
const PRESENCE_RELEASE_S = 0.35;
/** Below this, an idle dance counts as settled and stops writing. */
const SETTLE_EPS = 0.002;
/** A kick/hat counts as new this frame only if it is this recent (seeks land mid-beat). */
const FRESH_ONSET_S = 0.1;
/** Retry interval for connecting the arm rig while the Spline scene loads. */
const ARMS_RETRY_MS = 1000;

interface BubbleSlot {
  host: HTMLElement;
  el: HTMLElement;
}

interface Cache {
  bar: number;
  mobile: boolean;
  bubbles: BubbleSlot[];
  robot: HTMLElement | null;
  camera: HTMLElement[];
  aurora: HTMLElement[];
  grid: HTMLElement | null;
  flare: HTMLElement | null;
  wash: HTMLElement | null;
  ring: HTMLElement | null;
  sun: HTMLElement | null;
  halo: HTMLElement | null;
}

const f2 = (v: number) => (Math.abs(v) < 0.005 ? '0' : v.toFixed(2));
const f3 = (v: number) => v.toFixed(3);

function isFrozen(host: HTMLElement): boolean {
  const cl = host.classList;
  return cl.contains(FROZEN_CLASSES[0]) || cl.contains(FROZEN_CLASSES[1]);
}

/**
 * Applies the choreography to the hero: inline transforms/opacity on the bubbles, the robot
 * viewer, the backdrop layers and the light layers, written only when a value changes, plus
 * the robot's arms inside the Spline scene. Plain class (no DI, no zone): PartyModeService
 * drives frame() from BeatDriver's rAF. The per-frame path reuses all of its objects.
 */
export class DanceEngine {
  private readonly stage: HTMLElement;
  private readonly win: Window;
  private readonly env: DanceEnv = restEnv();
  private readonly pose: Pose = createPose();
  private readonly lightsOut: Lights = createLights();
  private readonly lights: LightState;
  private readonly arms: ArmsState = createArmsState();
  private readonly armsIn: ArmsInput = {
    dt: 0,
    playing: false,
    presence: 0,
    beatIndex: 0,
    beatInBar: 0,
    phase: 0,
    kick: false,
    kickStrength: 0,
    mid: 0,
    bass: 0,
    energy: 0,
    section: 'verse',
    progress: 0,
  };
  private readonly event: DanceEvent = {
    kick: false,
    hat: false,
    downbeat: false,
    section: 'verse',
    bass: 0,
    mid: 0,
    high: 0,
    energy: 0,
    burst: 0,
    t: 0,
    beatS: 0.48,
  };
  private presence = 0;
  private lastInput: DanceInput | null = null;
  private lastNow: number | null = null;
  private lastKick = -1;
  private lastHat = -1;
  private lastBeat = -1;
  private beatInBar = 0;
  private beatPhase = 0;
  private gridOffset = 0;
  private cache: Cache | null = null;
  private rig: ArmsRig | null = null;
  private rigViewer: HTMLElement | null = null;
  private lastRigTry = -Infinity;
  private settled = true;
  private started = false;
  private destroyed = false;
  /** Every inline property written, per element, with its last value. */
  private readonly written = new Map<HTMLElement, Map<string, string>>();
  private cleanups: (() => void)[] = [];

  constructor(private readonly opts: DanceEngineOptions) {
    this.stage = opts.stage;
    this.win = opts.win;
    this.lights = createLightState(opts.flashGuard);
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }

  init(): void {
    if (this.started || this.destroyed) return;
    this.started = true;
    this.stage.setAttribute('data-dance', '');
    const mq = typeof this.win.matchMedia === 'function' ? this.win.matchMedia(REDUCED_MOTION_QUERY) : null;
    if (mq && typeof mq.addEventListener === 'function') {
      const onChange = (e: MediaQueryListEvent) => {
        if (!e.matches) return;
        this.destroy();
        this.opts.onReducedMotion?.();
      };
      mq.addEventListener('change', onChange);
      this.cleanups.push(() => mq.removeEventListener('change', onChange));
    }
  }

  /**
   * One animation frame. t is the song time (null while the music is not advancing: the
   * dance eases back to rest, then stops writing), nowMs the wall clock.
   */
  frame(t: number | null, nowMs: number, info: BeatInfo | null, input: DanceInput | null): void {
    if (this.destroyed || !this.started) return;
    const dt = this.lastNow === null ? 1 / 60 : Math.min(0.05, Math.max(0, (nowMs - this.lastNow) / 1000));
    this.lastNow = nowMs;
    const playing = t !== null && input !== null;
    if (playing) {
      this.lastInput = input;
      this.settled = false;
    } else if (this.settled) {
      return;
    }
    const current = this.lastInput;
    if (!current) return;
    const env = followEnv(this.env, playing ? input : null, dt, this.env);
    this.presence = follow(this.presence, playing ? 1 : 0, dt, PRESENCE_ATTACK_S, PRESENCE_RELEASE_S);
    const p = this.presence;

    const cache = this.refreshCache(info);
    let kick = false;
    let hat = false;
    let downbeat = false;
    if (playing) {
      kick = input.kickIndex >= 0 && input.kickIndex !== this.lastKick && input.kickS !== null && input.t - input.kickS < FRESH_ONSET_S;
      hat = input.hatIndex >= 0 && input.hatIndex !== this.lastHat && input.hatS !== null && input.t - input.hatS < FRESH_ONSET_S;
      this.lastKick = input.kickIndex;
      this.lastHat = input.hatIndex;
      if (info && info.index >= 0) {
        if (info.index !== this.lastBeat) {
          downbeat = info.beatInBar === 0;
          this.lastBeat = info.index;
        }
        this.beatInBar = info.beatInBar;
        this.beatPhase = info.phase;
      }
    }

    const arms = this.stepArms(dt, playing, kick, current, env, nowMs, cache.robot);
    const pose = danceFrame(env, current, current.move, cache.bubbles.length, cache.mobile, this.pose);
    const lights = stepLights(this.lights, env, current, kick, nowMs, this.lightsOut);

    if (!playing && p < SETTLE_EPS && this.envAtRest() && arms) {
      this.settle(cache);
      return;
    }

    this.applyBubbles(cache.bubbles, pose, p);
    if (cache.robot) {
      // Robot hook: a subtle kick bob only (never the camera punch, never a filter).
      const r = pose.robot;
      this.set(cache.robot, 'transform', `translate3d(${f2(r.x * p)}px, ${f2(r.y * p)}px, 0) rotate(${f2(r.rot * p)}deg)`);
    }
    const camera = f3(1 + (pose.camera - 1) * p);
    for (let i = 0; i < cache.camera.length; i++) this.set(cache.camera[i], 'scale', camera);
    const aurora = f3(1 + (pose.aurora - 1) * p);
    for (let i = 0; i < cache.aurora.length; i++) this.set(cache.aurora[i], 'scale', aurora);
    if (cache.grid) {
      this.gridOffset = (this.gridOffset + pose.gridSpeed * dt * p) % GRID_CELL_PX;
      this.set(cache.grid, 'transform', `rotateX(70deg) translate3d(0, ${f2(this.gridOffset)}px, 0)`);
    }
    if (cache.flare) this.set(cache.flare, 'opacity', f3(lights.flare * p));
    if (cache.wash) this.set(cache.wash, 'opacity', f3(lights.wash * p));
    if (cache.ring) {
      this.set(cache.ring, 'opacity', f3(lights.ring * p));
      this.set(cache.ring, 'scale', f3(lights.ringScale));
    }
    if (cache.sun) this.set(cache.sun, 'scale', f3(1 + (pose.sun - 1) * p));
    if (cache.halo) this.set(cache.halo, 'opacity', f3(0.35 + (pose.halo - 0.35) * p));

    if (playing && this.opts.onEvent) {
      const e = this.event;
      e.kick = kick;
      e.hat = hat;
      e.downbeat = downbeat;
      e.section = input.section;
      e.bass = env.bass;
      e.mid = env.mid;
      e.high = env.high;
      e.energy = env.energy;
      e.burst = Math.round(input.move.burstOnDownbeat);
      e.t = input.t;
      e.beatS = input.beatS;
      this.opts.onEvent(e);
    }
  }

  /** Removes every inline property written, data-dance and listeners; restores the arms. Idempotent. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.releaseRig();
    this.restore();
    this.stage.removeAttribute('data-dance');
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    this.cache = null;
  }

  /** Steps the arm choreography and applies it; true once the arms are at rest. */
  private stepArms(
    dt: number,
    playing: boolean,
    kick: boolean,
    input: DanceInput,
    env: DanceEnv,
    nowMs: number,
    viewer: HTMLElement | null,
  ): boolean {
    if (this.rig && (!this.rig.alive || this.rigViewer !== viewer)) this.releaseRig();
    if (!this.rig && playing && viewer && nowMs - this.lastRigTry >= ARMS_RETRY_MS) {
      this.lastRigTry = nowMs;
      const attach = this.opts.attachArms ?? ((v: Element) => RobotArmsRig.attach(v));
      this.rig = attach(viewer);
      this.rigViewer = this.rig ? viewer : null;
    }
    const a = this.armsIn;
    a.dt = dt;
    a.playing = playing;
    a.presence = this.presence;
    a.beatIndex = this.lastBeat < 0 ? 0 : this.lastBeat;
    a.beatInBar = this.beatInBar;
    a.phase = this.beatPhase;
    a.kick = kick;
    a.kickStrength = input.kickStrength;
    a.mid = env.mid;
    a.bass = env.bass;
    a.energy = env.energy;
    a.section = input.section;
    a.progress = input.progress;
    stepArms(this.arms, a);
    this.rig?.apply(this.arms.pose);
    return armsAtRest(this.arms);
  }

  private releaseRig(): void {
    this.rig?.restore();
    this.rig = null;
    this.rigViewer = null;
  }

  private applyBubbles(slots: readonly BubbleSlot[], pose: Pose, p: number): void {
    for (let i = 0; i < slots.length; i++) {
      const { host, el } = slots[i];
      if (host.classList.contains('is-hidden')) {
        this.clear(el, 'transform');
        continue;
      }
      // Popping/reforming: keep the last dance transform (no jump), write nothing.
      if (isFrozen(host)) continue;
      const b = pose.bubbles[i];
      this.set(
        el,
        'transform',
        `translate3d(${f2(b.x * p)}px, ${f2(b.y * p)}px, 0) scale(${f3(1 + (b.sx - 1) * p)}, ${f3(1 + (b.sy - 1) * p)})`,
      );
    }
  }

  /** Back at rest: clear what was written, but keep the grid where it stopped (no jump). */
  private settle(cache: Cache): void {
    this.releaseRig();
    this.restore(cache.grid);
    this.settled = true;
  }

  private envAtRest(): boolean {
    const e = this.env;
    return e.bass < SETTLE_EPS && e.mid < SETTLE_EPS && e.high < SETTLE_EPS && e.energy < SETTLE_EPS;
  }

  /** Re-queries on every new bar or when an element left the DOM (the viewer loads late). */
  private refreshCache(info: BeatInfo | null): Cache {
    const bar = info?.bar ?? this.cache?.bar ?? -1;
    const c = this.cache;
    if (c && c.bar === bar && this.connected(c)) return c;
    const q = (sel: string) => this.stage.querySelector<HTMLElement>(sel);
    const qa = (sel: string) => Array.from(this.stage.querySelectorAll<HTMLElement>(sel));
    const bubbles: BubbleSlot[] = [];
    for (const host of qa('app-project-bubble')) {
      const el = host.querySelector<HTMLElement>('.bubble');
      if (el) bubbles.push({ host, el });
    }
    const next: Cache = {
      bar,
      mobile: this.opts.mobile?.() ?? false,
      bubbles,
      robot: q('spline-viewer.hero-scene'),
      camera: qa('.neon-backdrop, .party-fx'),
      aurora: qa('.aurora'),
      grid: q('.grid-plane'),
      flare: q('.pfx-flare'),
      wash: q('.pfx-wash'),
      ring: q('.pfx-ring'),
      sun: q('.pfx-sun'),
      halo: q('.robot-halo'),
    };
    // Elements that dropped out of the hero keep no stale inline styles.
    for (const el of [...this.written.keys()]) if (!el.isConnected) this.written.delete(el);
    this.cache = next;
    return next;
  }

  private connected(c: Cache): boolean {
    if (c.robot && !c.robot.isConnected) return false;
    if (c.grid && !c.grid.isConnected) return false;
    if (c.flare && !c.flare.isConnected) return false;
    if (c.wash && !c.wash.isConnected) return false;
    if (c.ring && !c.ring.isConnected) return false;
    if (c.sun && !c.sun.isConnected) return false;
    if (c.halo && !c.halo.isConnected) return false;
    for (let i = 0; i < c.camera.length; i++) if (!c.camera[i].isConnected) return false;
    for (let i = 0; i < c.aurora.length; i++) if (!c.aurora[i].isConnected) return false;
    for (let i = 0; i < c.bubbles.length; i++) if (!c.bubbles[i].el.isConnected) return false;
    return true;
  }

  private set(el: HTMLElement, prop: string, value: string): void {
    let props = this.written.get(el);
    if (!props) {
      props = new Map();
      this.written.set(el, props);
    }
    if (props.get(prop) === value) return;
    props.set(prop, value);
    el.style.setProperty(prop, value);
  }

  private clear(el: HTMLElement, prop: string): void {
    const props = this.written.get(el);
    if (!props?.has(prop)) return;
    props.delete(prop);
    el.style.removeProperty(prop);
  }

  /** Removes the inline properties written (all of them, except on keep). */
  private restore(keep: HTMLElement | null = null): void {
    for (const [el, props] of this.written) {
      if (el === keep) continue;
      for (const prop of props.keys()) el.style.removeProperty(prop);
      this.written.delete(el);
    }
  }
}
