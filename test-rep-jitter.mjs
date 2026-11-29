// test-rep-jitter.mjs — synthetic regression test for the 2026-11-27
// rep-segmentation hardening. Builds bench-like elbow-angle series with
// known rep counts, injects the jitter seen on real video (single-frame
// spikes across thresholds, lockout shake), and checks segmentReps
// still counts the true number of reps. Run: node test-rep-jitter.mjs
import { segmentReps, EXERCISES } from './analysis.mjs';

const cfg = EXERCISES.bench; // topThr 150, botThr 118, minRepSec 0.8
const FPS = 8;

// One clean bench rep: 0.6s at lockout (~170), 1.2s lowering to ~30,
// 1.2s pressing back to ~170. Returns angle samples.
function cleanRep() {
  const out = [];
  const push = (v, n) => { for (let i = 0; i < n; i++) out.push(v); };
  push(170, 5);
  for (let i = 0; i < 10; i++) out.push(170 - (140 * (i + 1)) / 10); // down to 30
  for (let i = 0; i < 10; i++) out.push(30 + (140 * (i + 1)) / 10); // up to 170
  return out;
}

function seriesFrom(angles) {
  return angles.map((v, i) => ({ t: i / FPS, v }));
}

function countReps(angles) {
  return segmentReps(seriesFrom(angles), cfg).length;
}

let failures = 0;
function check(name, angles, expected) {
  const got = countReps(angles);
  const ok = got === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: expected ${expected} reps, got ${got}`);
}

// 1. Clean set of 5 reps.
check('clean 5 reps', [...cleanRep(), ...cleanRep(), ...cleanRep(), ...cleanRep(), ...cleanRep()], 5);

// 2. Single-frame spikes: during lockout, one frame dips to 90 (below
// botThr); at the bottom of a rep (index 14 of each cleanRep, angle
// ~30), one frame spikes to 175 (above topThr) — the far-arm-occlusion
// jump seen on real video. Old logic finished the rep at the spike,
// re-entered "down" on the next frame, and counted the same real rep
// twice. Sustained crossing must keep it at one.
{
  const a = [...cleanRep(), ...cleanRep(), ...cleanRep()];
  a[2] = 90;          // spike down during first lockout
  a[14] = 175;        // spike up exactly at first rep's bottom
  a[25 + 14] = 175;   // same at second rep's bottom
  check('single-frame spikes, 3 reps', a, 3);
}

// 3. Lockout shake: at the top the angle oscillates 145<->165 for a
// few frames between reps (crossing topThr repeatedly, never near
// botThr). Must not create or destroy reps.
{
  const shake = [170, 145, 165, 148, 162, 170, 170];
  const a = [...cleanRep(), ...shake, ...cleanRep(), ...shake, ...cleanRep()];
  check('lockout shake, 3 reps', a, 3);
}

// 4. Noisy set: add +-6 deg noise to every sample of 4 clean reps.
{
  let seed = 42;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const a = [...cleanRep(), ...cleanRep(), ...cleanRep(), ...cleanRep()]
    .map((v) => v + (rnd() - 0.5) * 12);
  check('+-6deg noise, 4 reps', a, 4);
}

// 5. A too-fast false rep: dip below botThr and back above topThr
// within 0.4 s (3 frames at 8 fps, sustained crossing satisfied but
// shorter than minRepSec 0.8) must not count.
{
  const fast = [170, 170, 170, 100, 60, 170, 170, 170];
  const a = [...cleanRep(), ...fast, ...cleanRep()];
  check('fast false rep rejected, 2 reps', a, 2);
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL PASS');
process.exit(failures ? 1 : 0);
