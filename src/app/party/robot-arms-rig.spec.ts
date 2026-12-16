import { ArmsPose } from './robot-arms';
import { APPLY_EPS, BASE_TOLERANCE, KNOWN_BASE, MIRROR, RAISE_SIGN, RobotArmsRig, SplineObjectLike } from './robot-arms-rig';

interface FakeObj extends SplineObjectLike {
  writes: number;
}

/** A Spline-like object whose rotation counts writes. */
function obj(name: string, type: string, uuid: string, parentUuid: string | null, rot = { x: 0, y: 0, z: 0 }): FakeObj {
  const o = { name, type, uuid, parentUuid, writes: 0 } as FakeObj;
  const r = { ...rot };
  o.rotation = {
    get x() {
      return r.x;
    },
    set x(v: number) {
      r.x = v;
      o.writes++;
    },
    get y() {
      return r.y;
    },
    set y(v: number) {
      r.y = v;
      o.writes++;
    },
    get z() {
      return r.z;
    },
    set z(v: number) {
      r.z = v;
      o.writes++;
    },
  };
  return o;
}

/** The robot tree: two arm chains with identical names, distinct (random-ish) uuids. */
function scene(seed: string) {
  const bot = obj('Bot', 'Object', `${seed}-bot`, null);
  const top = obj('Top part', 'Object', `${seed}-top`, bot.uuid);
  const comp = obj('Hand', 'Component', `${seed}-c`, top.uuid);
  const inst = obj('Hand Instance', 'Instance', `${seed}-i`, top.uuid);
  const mesh = obj('Hand', 'Mesh', `${seed}-mesh`, `${seed}-forearm`);
  const lShoulder = obj('Hand LEFT', 'Object', `${seed}-ls`, comp.uuid, { x: 0.01, y: 0, z: 0.427 });
  const lArm = obj('arm', 'Object', `${seed}-la`, lShoulder.uuid, { x: -0.3, y: 0, z: 0.02 });
  const rShoulder = obj('Hand LEFT', 'Object', `${seed}-rs`, inst.uuid, { x: -0.01, y: 0, z: 0.427 });
  const rArm = obj('arm', 'Object', `${seed}-ra`, rShoulder.uuid, { x: -0.3, y: 0, z: -0.02 });
  const all = [bot, top, mesh, rArm, rShoulder, inst, lArm, lShoulder, comp];
  const app = { getAllObjects: vi.fn(() => all), setGlobalEvents: vi.fn() };
  const viewer = document.createElement('spline-viewer') as HTMLElement & { _spline?: unknown };
  viewer._spline = app;
  document.body.append(viewer);
  return { viewer, app, lShoulder, lArm, rShoulder, rArm, all };
}

const pose = (l: [number, number], r: [number, number]): ArmsPose => ({
  left: { shoulderX: l[0], armZ: l[1] },
  right: { shoulderX: r[0], armZ: r[1] },
});

describe('RobotArmsRig', () => {
  afterEach(() => document.querySelectorAll('spline-viewer').forEach((v) => v.remove()));

  it('is null without a viewer, runtime or object list', () => {
    expect(RobotArmsRig.attach(null)).toBeNull();
    const v = document.createElement('spline-viewer');
    expect(RobotArmsRig.attach(v)).toBeNull();
    (v as unknown as { _spline: unknown })._spline = { getAllObjects: 'nope' };
    expect(RobotArmsRig.attach(v)).toBeNull();
    (v as unknown as { _spline: unknown })._spline = {
      getAllObjects: () => {
        throw new Error('not loaded');
      },
    };
    expect(RobotArmsRig.attach(v)).toBeNull();
  });

  it('is null when a rig is missing or incomplete', () => {
    const s = scene('a');
    s.all.splice(s.all.indexOf(s.rArm), 1);
    expect(RobotArmsRig.attach(s.viewer)).toBeNull();
    const t = scene('b');
    t.all.splice(t.all.findIndex((o) => o.type === 'Component'), 1);
    expect(RobotArmsRig.attach(t.viewer)).toBeNull();
    expect(t.app.setGlobalEvents).not.toHaveBeenCalled();
  });

  it('finds the joints by name and parent, whatever the uuids, and turns cursor follow off', () => {
    for (const seed of ['load-1', 'load-2']) {
      const s = scene(seed);
      const rig = RobotArmsRig.attach(s.viewer)!;
      expect(rig).not.toBeNull();
      expect(rig.alive).toBe(true);
      expect(s.app.setGlobalEvents).toHaveBeenCalledWith(false);
      rig.apply(pose([0.1, 0.2], [0, 0]));
      expect(s.lShoulder.rotation.x).toBeCloseTo(0.01 + 0.1, 10);
      expect(s.lArm.rotation.z).toBeCloseTo(0.02 + RAISE_SIGN * 0.2, 10);
      rig.restore();
    }
  });

  it('keeps cursor follow when asked to', () => {
    const s = scene('c');
    RobotArmsRig.attach(s.viewer, { disableCursorFollow: false })!.restore();
    expect(s.app.setGlobalEvents).not.toHaveBeenCalled();
  });

  it('writes base + offset, mirrors the instance raise, and skips sub-epsilon changes', () => {
    const s = scene('d');
    const rig = RobotArmsRig.attach(s.viewer)!;
    rig.apply(pose([0.1, 0.3], [-0.1, 0.3]));
    expect(s.rShoulder.rotation.x).toBeCloseTo(-0.01 - 0.1, 10);
    expect(s.rArm.rotation.z).toBeCloseTo(-0.02 + MIRROR * RAISE_SIGN * 0.3, 10);
    expect(s.lShoulder.rotation.y).toBe(0);
    expect(s.lShoulder.rotation.z).toBe(0.427);
    const writes = s.lArm.writes + s.rArm.writes + s.lShoulder.writes + s.rShoulder.writes;
    rig.apply(pose([0.1 + APPLY_EPS / 2, 0.3], [-0.1, 0.3 + APPLY_EPS / 2]));
    expect(s.lArm.writes + s.rArm.writes + s.lShoulder.writes + s.rShoulder.writes).toBe(writes);
    rig.apply(pose([0.2, 0.3], [-0.1, 0.3]));
    expect(s.lShoulder.writes).toBe(2);
    expect(s.lArm.writes).toBe(1);
  });

  it('restores the exact base pose and cursor follow, once', () => {
    const s = scene('e');
    const rig = RobotArmsRig.attach(s.viewer)!;
    rig.apply(pose([0.3, 0.6], [-0.3, 0.6]));
    rig.restore();
    rig.restore();
    expect(s.lShoulder.rotation.x).toBe(0.01);
    expect(s.lArm.rotation.z).toBe(0.02);
    expect(s.rShoulder.rotation.x).toBe(-0.01);
    expect(s.rArm.rotation.z).toBe(-0.02);
    expect(s.app.setGlobalEvents).toHaveBeenLastCalledWith(true);
    expect(s.app.setGlobalEvents).toHaveBeenCalledTimes(2);
    expect(rig.alive).toBe(false);
    rig.apply(pose([0.3, 0.6], [0.3, 0.6]));
    expect(s.lArm.rotation.z).toBe(0.02);
  });

  it('goes dead when the scene is replaced or the viewer leaves the DOM', () => {
    const s = scene('f');
    const rig = RobotArmsRig.attach(s.viewer)!;
    s.viewer._spline = { getAllObjects: () => [] };
    expect(rig.alive).toBe(false);
    rig.apply(pose([0.3, 0.6], [0.3, 0.6]));
    expect(s.lArm.rotation.z).toBe(0.02);
    const t = scene('g');
    const rig2 = RobotArmsRig.attach(t.viewer)!;
    t.viewer.remove();
    expect(rig2.alive).toBe(false);
  });

  it('keeps the first-captured base across re-attaches of the same scene', () => {
    const s = scene('h');
    const first = RobotArmsRig.attach(s.viewer)!;
    first.apply(pose([0.3, 0.6], [-0.3, 0.6]));
    // The rig dies mid-dance (no restore): the joints still hold the offset.
    s.lArm.rotation.z = 0.02 + 0.6;
    const second = RobotArmsRig.attach(s.viewer)!;
    second.apply(pose([0, 0], [0, 0]));
    expect(s.lArm.rotation.z).toBe(0.02);
    expect(s.lShoulder.rotation.x).toBe(0.01);
    second.apply(pose([0.3, 0.6], [-0.3, 0.6]));
    second.restore();
    first.restore();
    const third = RobotArmsRig.attach(s.viewer)!;
    third.apply(pose([0, 0.2], [0, 0]));
    expect(s.lArm.rotation.z).toBeCloseTo(0.02 + RAISE_SIGN * 0.2, 10);
    third.restore();
    expect(s.lArm.rotation.z).toBe(0.02);
    expect(s.rArm.rotation.z).toBe(-0.02);
  });

  it('falls back to the known base when the first capture is off by more than the tolerance', () => {
    const s = scene('k');
    s.lArm.rotation.z = KNOWN_BASE.armZ + BASE_TOLERANCE + 0.4;
    s.rShoulder.rotation.x = NaN;
    const rig = RobotArmsRig.attach(s.viewer)!;
    rig.restore();
    expect(s.lArm.rotation.z).toBe(KNOWN_BASE.armZ);
    expect(s.rShoulder.rotation.x).toBe(KNOWN_BASE.shoulderX);
    expect(s.lShoulder.rotation.x).toBe(0.01);
  });

  it('restores every joint it can and re-enables cursor follow even if a joint throws', () => {
    const s = scene('m');
    const rig = RobotArmsRig.attach(s.viewer)!;
    rig.apply(pose([0.3, 0.6], [-0.3, 0.6]));
    Object.defineProperty(s.lArm.rotation, 'z', {
      get: () => 0,
      set: () => {
        throw new Error('disposed');
      },
    });
    expect(() => rig.restore()).not.toThrow();
    expect(s.lShoulder.rotation.x).toBe(0.01);
    expect(s.rArm.rotation.z).toBe(-0.02);
    expect(s.rShoulder.rotation.x).toBe(-0.01);
    expect(s.app.setGlobalEvents).toHaveBeenLastCalledWith(true);
  });
});
