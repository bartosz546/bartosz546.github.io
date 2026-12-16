import { ArmsPose } from './robot-arms';

/**
 * Sign applied to the mirrored instance arm's raise (arm.rotation.z). The `Hand Instance`
 * root has scale.x = -1, so the same local rotation already mirrors in world space:
 * 1 makes both arms raise symmetrically (verified in the browser).
 */
export const MIRROR: 1 | -1 = 1;
/** Sign of arm.rotation.z that lifts the arm outward/up (verified in the browser). */
export const RAISE_SIGN: 1 | -1 = 1;
/** Smaller changes are not written (rad). */
export const APPLY_EPS = 1e-3;
/** The scene's rest pose for both driven axes (rad): nothing in the scene animates them. */
export const KNOWN_BASE = { shoulderX: 0, armZ: 0 } as const;
/** A captured base further than this from KNOWN_BASE is a leftover offset, not the rest pose. */
export const BASE_TOLERANCE = 0.05;

/** The slice of a Spline runtime object proxy the rig touches. */
export interface SplineObjectLike {
  name: string;
  type?: string;
  parentUuid?: string | null;
  uuid: string;
  rotation: { x: number; y: number; z: number };
}

/** The slice of the Spline runtime Application (spline-viewer's private `_spline`). */
export interface SplineAppLike {
  getAllObjects(): SplineObjectLike[];
  setGlobalEvents?(on: boolean): void;
}

type ViewerLike = Element & { _spline?: unknown };

interface ArmJoints {
  shoulder: SplineObjectLike;
  arm: SplineObjectLike;
  baseShoulderX: number;
  baseArmZ: number;
  lastShoulderX: number;
  lastArmZ: number;
}

export interface RigOptions {
  /** Stop the scene's window-pointer cursor follow while the arms dance (default true). */
  disableCursorFollow?: boolean;
}

interface ArmBase {
  shoulderX: number;
  armZ: number;
}

/**
 * First-captured base pose per scene: a later attach (after a stop, or a rig that went dead
 * mid-dance) reuses it, so an offset still on the joints never becomes the new base.
 */
const BASES = new WeakMap<SplineAppLike, { left: ArmBase; right: ArmBase }>();

function sane(v: number, known: number): number {
  return Number.isFinite(v) && Math.abs(v - known) <= BASE_TOLERANCE ? v : known;
}

function captureBase(j: ArmJoints): ArmBase {
  return {
    shoulderX: sane(j.shoulder.rotation.x, KNOWN_BASE.shoulderX),
    armZ: sane(j.arm.rotation.z, KNOWN_BASE.armZ),
  };
}

function useBase(j: ArmJoints, b: ArmBase): void {
  j.baseShoulderX = b.shoulderX;
  j.baseArmZ = b.armZ;
  // Unknown current values: the first apply writes both axes.
  j.lastShoulderX = NaN;
  j.lastArmZ = NaN;
}

function asApp(v: unknown): SplineAppLike | null {
  return v && typeof (v as SplineAppLike).getAllObjects === 'function' ? (v as SplineAppLike) : null;
}

/** Finds one arm chain: root (by name + type) → `Hand LEFT` → `arm`, linked by parentUuid. */
function findArm(all: readonly SplineObjectLike[], rootName: string, rootType: string): ArmJoints | null {
  const root = all.find((o) => o.name === rootName && o.type === rootType);
  if (!root) return null;
  const shoulder = all.find((o) => o.name === 'Hand LEFT' && o.parentUuid === root.uuid);
  if (!shoulder) return null;
  const arm = all.find((o) => o.name === 'arm' && o.parentUuid === shoulder.uuid);
  if (!arm || !shoulder.rotation || !arm.rotation) return null;
  return { shoulder, arm, baseShoulderX: 0, baseArmZ: 0, lastShoulderX: NaN, lastArmZ: NaN };
}

/**
 * Adapter from an ArmsPose to the robot's two arm rigs inside the Spline scene. Joints are
 * found by name + parentUuid from the `Hand` component and the `Hand Instance` roots (the
 * instance's uuids change on every load). Only free axes are written: `Hand LEFT.rotation.x`
 * and `arm.rotation.z`; the scene's own looping animation keeps playing on top.
 */
export class RobotArmsRig {
  private restored = false;

  private constructor(
    private readonly viewer: ViewerLike,
    private readonly app: SplineAppLike,
    private readonly left: ArmJoints,
    private readonly right: ArmJoints,
    private readonly cursorFollowOff: boolean,
  ) {}

  /** A rig for the viewer's loaded scene, or null (no viewer, not loaded, unexpected scene). */
  static attach(viewer: Element | null, opts: RigOptions = {}): RobotArmsRig | null {
    if (!viewer) return null;
    try {
      const app = asApp((viewer as ViewerLike)._spline);
      if (!app) return null;
      const all = app.getAllObjects();
      if (!Array.isArray(all)) return null;
      const left = findArm(all, 'Hand', 'Component');
      const right = findArm(all, 'Hand Instance', 'Instance');
      if (!left || !right) return null;
      let bases = BASES.get(app);
      if (!bases) {
        bases = { left: captureBase(left), right: captureBase(right) };
        BASES.set(app, bases);
      }
      useBase(left, bases.left);
      useBase(right, bases.right);
      const off = opts.disableCursorFollow !== false && typeof app.setGlobalEvents === 'function';
      if (off) app.setGlobalEvents!(false);
      return new RobotArmsRig(viewer as ViewerLike, app, left, right, off);
    } catch {
      return null;
    }
  }

  /** False once restored, the viewer left the DOM, or the scene was reloaded. */
  get alive(): boolean {
    return !this.restored && this.viewer.isConnected && this.viewer._spline === this.app;
  }

  /** Writes base + offset to the four joint axes (only changes above APPLY_EPS). */
  apply(p: ArmsPose): void {
    if (!this.alive) return;
    try {
      this.write(this.left, p.left.shoulderX, RAISE_SIGN * p.left.armZ);
      this.write(this.right, p.right.shoulderX, MIRROR * RAISE_SIGN * p.right.armZ);
    } catch {
      // The scene is going away; the next attach starts over.
    }
  }

  /** Puts the base pose back and re-enables cursor follow. Idempotent. */
  restore(): void {
    if (this.restored) return;
    this.restored = true;
    try {
      // Each joint on its own: one disposed proxy must not leave the others raised.
      for (const j of [this.left, this.right]) {
        try {
          j.shoulder.rotation.x = j.baseShoulderX;
          j.lastShoulderX = j.baseShoulderX;
        } catch {
          // Joint already disposed.
        }
        try {
          j.arm.rotation.z = j.baseArmZ;
          j.lastArmZ = j.baseArmZ;
        } catch {
          // Joint already disposed.
        }
      }
    } finally {
      try {
        if (this.cursorFollowOff) this.app.setGlobalEvents?.(true);
      } catch {
        // Scene already disposed.
      }
    }
  }

  private write(j: ArmJoints, shoulderOffset: number, armOffset: number): void {
    const sx = j.baseShoulderX + (Number.isFinite(shoulderOffset) ? shoulderOffset : 0);
    const az = j.baseArmZ + (Number.isFinite(armOffset) ? armOffset : 0);
    if (!(Math.abs(sx - j.lastShoulderX) <= APPLY_EPS)) {
      j.shoulder.rotation.x = sx;
      j.lastShoulderX = sx;
    }
    if (!(Math.abs(az - j.lastArmZ) <= APPLY_EPS)) {
      j.arm.rotation.z = az;
      j.lastArmZ = az;
    }
  }
}
