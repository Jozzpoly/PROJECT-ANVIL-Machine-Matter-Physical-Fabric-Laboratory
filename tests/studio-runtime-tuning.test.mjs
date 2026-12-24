import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FREEDOM_RUNTIME_TUNING, FreedomRuntimeSession } from "../.test-build/src/studio-recovery/runtime.js";
import { FreedomWorkspace, createFreedomStarterSource } from "../.test-build/src/studio-recovery/source.js";
import { runtimeTuning, tuning, tuningPanel } from "../.test-build/src/studio-r2/tuning.js";

const DEFAULTS = { ...tuning };

function hinge(effortNm) {
  const workspace = new FreedomWorkspace(createFreedomStarterSource());
  const bearing = workspace.addBearing({ cellId: "starter:b", face: "x+" }, { cellId: "starter:c", face: "x-" }, "z");
  if (effortNm !== undefined) workspace.addTorquePatch({ cellId: "starter:b", face: "x+" }, effortNm);
  return { bearing, ...workspace.snapshot() };
}

async function withRuntime(source, tune, run) {
  const runtime = await FreedomRuntimeSession.create(source, 0, tune);
  try {
    return await run(runtime);
  } finally {
    runtime.dispose();
  }
}

const change = (values) => ({ ...DEFAULT_FREEDOM_RUNTIME_TUNING, ...values });
const lowestCentre = (runtime) => Math.min(...runtime.snapshots().map((body) => body.position.y));
const finite = (runtime) => runtime.snapshots().every((body) => [body.position, body.rotation, body.linearVelocity, body.angularVelocity]
  .every((value) => Object.values(value).every(Number.isFinite)));

test("TUNING untouched numbers are exactly the qualified runtime", async () => {
  assert.deepEqual(runtimeTuning(), DEFAULT_FREEDOM_RUNTIME_TUNING);
  const { source } = hinge(60);
  const run = (runtime) => {
    runtime.setForcesEnabled(true);
    for (let step = 0; step < 180; step += 1) {
      if (step % 7 === 0) runtime.setTuning(runtimeTuning());
      runtime.step(1);
    }
    return runtime.snapshots();
  };
  const qualified = await withRuntime(source, undefined, (runtime) => { runtime.setForcesEnabled(true); runtime.step(180); return runtime.snapshots(); });
  assert.deepEqual(await withRuntime(source, runtimeTuning(), run), qualified);
});

test("TUNING gravity and the floor come and go under a running mechanism", async () => {
  const { source } = hinge();
  await withRuntime(source, undefined, (runtime) => {
    const bodies = runtime.receipt.bodyCount;
    runtime.step(60);
    assert.ok(Math.abs(lowestCentre(runtime) - 0.25) < 1e-9, "weightless Matter moved");
    runtime.setTuning(change({ gravityMps2: 10, floor: true }));
    runtime.step(120);
    assert.ok(Math.abs(lowestCentre(runtime) + 0.01) < 0.02, `Matter did not settle on the drawn ground: ${lowestCentre(runtime)}`);
    runtime.setTuning(change({ gravityMps2: 10 }));
    runtime.step(60);
    assert.ok(lowestCentre(runtime) < -2, "Matter stayed up without a floor");
    assert.equal(runtime.receipt.bodyCount, bodies, "the floor was counted as part of the mechanism");
  });
});

test("TUNING drive power acts on the live Torque and never reaches authored source", async () => {
  const { bearing, source } = hinge(40);
  const authored = JSON.stringify(source);
  // Only the first moments compare: once the parts have turned, the same torque meets a different inertia.
  const speedAfter = (torqueScale) => withRuntime(source, change({ torqueScale }), (runtime) => {
    runtime.setForcesEnabled(true);
    runtime.step(5);
    return runtime.relativeAngularSpeedRadps(bearing);
  });
  const once = await speedAfter(1);
  assert.ok(Math.abs(once) > 0.05);
  assert.ok(Math.abs((await speedAfter(5)) / once - 5) < 0.1);
  assert.ok(Math.abs((await speedAfter(-1)) / once + 1) < 0.01);
  assert.equal(await speedAfter(0), 0);
  assert.equal(JSON.stringify(source), authored);
});

test("TUNING weight, drag and the Hand change in place, and weight comes back exactly", async () => {
  const { source } = hinge(200);
  await withRuntime(source, undefined, (runtime) => {
    const before = runtime.snapshots();
    runtime.setTuning(change({ densityScale: 8 }));
    assert.deepEqual(runtime.snapshots().map((body) => Math.round(body.massKg * 100)), before.map((body) => Math.round(body.massKg * 800)));
    runtime.setTuning(change({}));
    assert.deepEqual(runtime.snapshots(), before);
  });
  const spinAfter = (values) => withRuntime(source, undefined, (runtime) => {
    runtime.setForcesEnabled(true);
    runtime.step(60);
    runtime.setForcesEnabled(false);
    runtime.setTuning(change(values));
    runtime.step(120);
    return Math.max(...runtime.snapshots().map((body) => Math.abs(body.angularVelocity.z)));
  });
  assert.ok((await spinAfter({ angularDampingPerS: 5, linearDampingPerS: 5 })) < 0.05 * (await spinAfter({})));
  const reached = (maxAccelerationMps2) => withRuntime(source, change({ hand: { ...DEFAULT_FREEDOM_RUNTIME_TUNING.hand, maxAccelerationMps2 } }), (runtime) => {
    const body = runtime.snapshots()[0];
    runtime.beginHandGrab(body.planBodyId, body.position);
    runtime.updateHandTarget({ ...body.position, y: body.position.y + 1 });
    runtime.step(15);
    return runtime.handAnchorWorld().y - body.position.y;
  });
  assert.ok((await reached(80)) > 5 * (await reached(4)), "a stronger Hand did not pull harder");
});

test("TUNING both ends of every slider keep a finite world, and only breaking values are stopped", async () => {
  const { panel, opis } = tuningPanel();
  const { source } = hinge(900);
  for (const [path, dial] of Object.entries(opis)) {
    const [group, key] = path.split(".");
    assert.ok(dial.nazwa.length > 0, path);
    if (key === undefined) continue;
    assert.equal(panel[group][key], DEFAULTS[key], path);
    assert.equal(dial.domyslna, DEFAULTS[key], path);
    if (typeof dial.domyslna !== "number") continue;
    assert.ok(dial.od <= dial.domyslna && dial.domyslna <= dial.do && dial.od < dial.do, `${path} does not start on its slider`);
    for (const end of [dial.od, dial.do]) {
      panel[group][key] = end;
      assert.equal(tuning[key], end, `${path} refuses its own slider end ${end}`);
      if (group === "view") continue;
      if (key !== "gravity") panel.world.gravity = 10;
      await withRuntime(source, runtimeTuning(), (runtime) => {
        runtime.setForcesEnabled(true);
        runtime.step(180);
        assert.ok(finite(runtime), `${path} = ${end} broke the world`);
      });
      Object.assign(tuning, DEFAULTS);
    }
    Object.assign(tuning, DEFAULTS);
  }
  panel.matter.blockKg = 0;
  panel.hand.handStrength = -5;
  panel.view.fieldOfView = 400;
  panel.world.time = Number.NaN;
  panel.view.background = "red";
  assert.deepEqual([tuning.blockKg, tuning.handStrength, tuning.fieldOfView, tuning.time, tuning.background], [0.1, 0.1, 170, 1, DEFAULTS.background]);
  Object.assign(tuning, DEFAULTS);
});
