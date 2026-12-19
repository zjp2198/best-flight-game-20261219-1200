// Emberwind Courier — flight model and mission rules.
// Pure logic, no DOM: the browser drives it with keys and mouse, and
// the autopilot simulation drives the very same step() in Node to
// prove every sortie can be flown and landed end to end.
//
// The trade at the heart of the game: throttle buys speed, climbing
// spends it. Below about 78 kt the wing stalls and the nose drops
// whether the pilot likes it or not. Fuel burns with throttle, the
// wind pushes sideways, gusts shove, and the strip forgives a gentle
// arrival but bounces a fast one back into the air.

import { RUNWAY, SORTIES, heightAt } from './world.js';

export const STALL_KT = 78;
export const RING_RADIUS = 62;      // metres; thread inside this
const KT = 0.514444;                // knots to metres per second

export function newFlight(sortieIndex) {
  const s = SORTIES[sortieIndex];
  return {
    sortie: sortieIndex,
    x: s.start.x, y: s.start.y, z: s.start.z,
    heading: s.start.heading,       // compass degrees
    speed: s.start.speed,           // knots
    vspeed: 0,                      // metres per second, + up
    bank: 0,                        // -1 left .. 1 right (smoothed)
    pitch: 0,                       // -1 dive .. 1 climb (smoothed)
    throttle: 0.62,                 // 0 .. 1
    fuel: s.fuel, hull: 100,
    ring: 0, ringPoints: [], score: 0,
    time: 0, state: 'flying',       // flying | landed | lost
    message: '', messageT: 0, warning: '',
    landing: null, bounceT: 0, gustPhase: sortieIndex * 2.7,
  };
}

function wrapDeg(d) {
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}
export { wrapDeg };

// Bearing from the aircraft to a point, compass degrees.
export function bearingTo(f, x, y) {
  return (Math.atan2(x - f.x, y - f.y) * 180) / Math.PI;
}

function say(f, text) { f.message = text; f.messageT = 3.2; }

// One physics step. input: {bank, pitch, throttleDelta, brake} each
// -1..1 (throttleDelta is a rate). Returns events for sound/HUD:
// 'ring', 'bounce', 'landed', 'lost', 'stall'.
export function step(f, input, dt) {
  const events = [];
  if (f.state !== 'flying') return events;
  const sortie = SORTIES[f.sortie];
  f.time += dt;
  if (f.messageT > 0) f.messageT -= dt;
  if (f.bounceT > 0) f.bounceT -= dt;

  // Controls ease toward the pilot's ask; the aeroplane has weight.
  const ease = Math.min(1, dt * 3.2);
  f.bank += (clamp(input.bank, -1, 1) - f.bank) * ease;
  f.pitch += (clamp(input.pitch, -1, 1) - f.pitch) * ease;
  f.throttle = clamp(f.throttle + (input.throttleDelta || 0) * dt * 0.55, 0, 1);
  if (f.fuel <= 0) { f.fuel = 0; f.throttle = 0; }

  const stalled = f.speed < STALL_KT;
  // Turning: bank rolls the lift vector; a stalled wing barely turns.
  const turnRate = f.bank * 26 * (stalled ? 0.35 : 1) * (110 / Math.max(70, f.speed));
  f.heading = (f.heading + turnRate * dt + 360) % 360;

  // Speed: engine thrust against drag, climbing spends speed, diving
  // buys it back. The brake (Shift) is a drag flap for short strips.
  const thrust = f.throttle * 15.5;
  const drag = 0.00042 * f.speed * f.speed + (input.brake ? 7.5 : 0);
  const gravityTax = f.pitch * 11;
  f.speed = clamp(f.speed + (thrust - drag - gravityTax) * dt, 42, 196);

  // Vertical speed follows pitch and spare speed; in a stall the nose
  // drops and the aircraft mushes down until speed returns.
  let targetVs = f.pitch * (6 + Math.max(0, f.speed - 85) * 0.14);
  if (stalled) targetVs = Math.min(targetVs, -6.5);
  if (f.throttle === 0 && f.fuel <= 0) targetVs = Math.min(targetVs, -2.2);
  f.vspeed += (targetVs - f.vspeed) * Math.min(1, dt * 1.9);
  f.z += f.vspeed * dt;
  if (f.z > 950) { f.z = 950; f.vspeed = Math.min(f.vspeed, 0); }

  // Ground track: airspeed along heading plus the wind's push, with
  // gusts breathing on top of the steady crosswind.
  const rad = (f.heading * Math.PI) / 180;
  const airMs = f.speed * KT;
  f.gustPhase += dt;
  const gust = sortie.gustKt * Math.sin(f.gustPhase * 0.9) *
               Math.sin(f.gustPhase * 0.37 + 1.3);
  const windKt = sortie.windKt + gust;
  const windRad = ((sortie.windFrom + 180) * Math.PI) / 180; // blows toward
  const windMs = windKt * KT;
  f.windKtNow = windKt;
  f.x += (Math.sin(rad) * airMs + Math.sin(windRad) * windMs) * dt;
  f.y += (Math.cos(rad) * airMs + Math.cos(windRad) * windMs) * dt;

  // Fuel burns with throttle; full power is thirsty, idle sips.
  if (f.fuel > 0) f.fuel = Math.max(0, f.fuel - dt * (0.06 + f.throttle * 0.30));

  f.warning = stalled ? 'STALL — nose down, build speed'
    : f.fuel <= 0 ? 'FUEL EMPTY — glide for the strip'
    : f.fuel < 14 ? 'LOW FUEL' : '';
  if (stalled && !f.wasStalled) events.push('stall');
  f.wasStalled = stalled;

  // Rings, in order. Centredness pays: dead centre is worth most.
  // The award waits for the closest approach, so threading the very
  // middle of the hoop scores more than clipping its rim.
  const rings = sortie.rings;
  if (f.ring < rings.length) {
    const r = rings[f.ring];
    const d = Math.hypot(f.x - r.x, f.y - r.y, (f.z - r.z) * 1.15);
    if (d < 120) f.ringBest = Math.min(f.ringBest ?? Infinity, d);
    const best = f.ringBest ?? Infinity;
    if (best < RING_RADIUS && (d > best + 20 || d < 15)) {
      const centred = 1 - best / RING_RADIUS;
      const pts = Math.round(120 + centred * 180);
      f.ringPoints.push(pts);
      f.score += pts;
      f.ring += 1;
      f.ringBest = undefined;
      events.push('ring');
      say(f, f.ring >= rings.length
        ? 'All rings threaded — bring her home to Lantern Field'
        : `Ring ${f.ring} of ${rings.length}  +${pts}`);
    } else if (best >= RING_RADIUS && d > 190) {
      f.ringBest = undefined; // missed it; come back around
    }
  }

  // Ground contact: the strip, or everywhere else.
  const ground = heightAt(f.x, f.y);
  const onStrip = Math.abs(f.x - RUNWAY.x) <= RUNWAY.width / 2 + 15 &&
    Math.abs(f.y - RUNWAY.y) <= RUNWAY.length / 2;
  const floor = onStrip ? RUNWAY.elev : ground;
  if (f.z <= floor + 1.2 && f.vspeed <= 0.5) {
    if (onStrip && f.ring >= rings.length) {
      touchDown(f, events);
    } else if (onStrip) {
      // Touch-and-go before the rings are done: bounce off, no credit.
      f.z = floor + 2; f.vspeed = 3.2; f.hull -= 4;
      say(f, 'Too soon — the rings come first');
      events.push('bounce');
    } else {
      // Hillside or sea: hard arrival. Hull pays, and if the hull
      // gives out the parcel (and the sortie) is lost.
      const impact = Math.abs(f.vspeed) + Math.max(0, f.speed - 105) * 0.12;
      f.hull -= Math.round(10 + impact * 4);
      f.z = floor + 2.5;
      f.vspeed = Math.max(2.5, -f.vspeed * 0.35);
      f.speed = Math.max(62, f.speed - 22);
      events.push('bounce');
      say(f, ground < 3 ? 'You skimmed the sea!' : 'You clipped the hillside!');
      if (f.hull <= 0) lose(f, events, 'The courier broke up on the hillside');
    }
  }
  if (f.hull <= 0 && f.state === 'flying') lose(f, events, 'Hull gone');
  return events;
}

function touchDown(f, events) {
  const aligned = Math.abs(wrapDeg(f.heading - RUNWAY.heading));
  const centreOff = Math.abs(f.x - RUNWAY.x);
  const sink = Math.abs(f.vspeed);
  // Too fast, too crooked or too hard: the strip throws you back up.
  if ((f.speed > 138 || aligned > 32 || sink > 7.5) && f.bounceT <= 0) {
    f.z = RUNWAY.elev + 3;
    f.vspeed = 4.2;
    f.hull -= 7;
    f.bounceT = 1.6;
    events.push('bounce');
    say(f, f.speed > 138 ? 'Too fast — she bounced off the strip!'
      : aligned > 32 ? 'Crooked arrival — go around and line up'
      : 'Hard arrival — she bounced!');
    if (f.hull <= 0) lose(f, events, 'The undercarriage folded on the strip');
    return;
  }
  f.state = 'landed';
  f.z = RUNWAY.elev;
  const centrePts = Math.round(Math.max(0, 220 - centreOff * 9));
  const gentlePts = Math.round(Math.max(0, 220 - sink * 34));
  const speedPts = Math.round(Math.max(0, 180 - Math.max(0, f.speed - 88) * 3.2));
  const fuelPts = Math.round(f.fuel * 4);
  const timePts = Math.max(0, Math.round(420 - f.time * 1.6));
  const hullPts = Math.round(Math.max(0, f.hull) * 2);
  f.landing = { centreOff, sink, speed: f.speed, centrePts, gentlePts,
                speedPts, fuelPts, timePts, hullPts,
                grade: gradeWord(centrePts + gentlePts + speedPts) };
  f.score += centrePts + gentlePts + speedPts + fuelPts + timePts + hullPts;
  events.push('landed');
}

function gradeWord(pts) {
  if (pts >= 520) return 'Feather';
  if (pts >= 430) return 'Silk';
  if (pts >= 330) return 'Steady';
  if (pts >= 220) return 'Bumpy';
  return 'Thump';
}

function lose(f, events, why) {
  f.state = 'lost';
  f.landing = { why };
  events.push('lost');
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export { clamp };

// Where the pilot should be looking: next ring, else the threshold.
export function targetOf(f) {
  const rings = SORTIES[f.sortie].rings;
  if (f.ring < rings.length) return { ...rings[f.ring], kind: 'ring' };
  return { x: RUNWAY.x, y: RUNWAY.y - RUNWAY.length / 2 + 60,
           z: RUNWAY.elev, kind: 'runway' };
}
