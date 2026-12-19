// Emberwind Courier — input, screens and the frame loop.
// Keyboard and mouse both fly: arrows or A/D bank, up/down climb and
// dive, W/S work the throttle, Shift is the brake flap, P pauses,
// M mutes, R restarts. The mouse, when it moves, steers by offset
// from the middle of the window. ?shot=cover|title|dusk|landing
// freezes a named pose so screenshots are real renders of this code.

import { newFlight, step } from './engine.js';
import { RUNWAY } from './world.js';
import { drawDebrief, drawPause, drawScene, drawTitle } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const sound = new SoundBank();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

let screen = 'title';           // title | flying | paused | debrief
let selected = 0;
let flight = demoFlight(0);
let keys = new Set();
let mouse = null;               // {x, y} in canvas pixels, when steering
let lastTs = null;
let shotFrozen = false;

function demoFlight(sortie) {
  const f = newFlight(sortie);
  // A handsome pose for the title backdrop: banking over the islands
  // toward the first ring, instruments alive.
  f.x = -420; f.y = -2350; f.z = 372; f.heading = 24;
  f.speed = 126; f.bank = 0.55; f.pitch = 0.08; f.throttle = 0.68;
  f.score = 0; f.time = 0;
  return f;
}

function startSortie(i) {
  selected = i;
  flight = newFlight(i);
  flight.message = 'Thread the rings, then land at Lantern Field';
  flight.messageT = 4;
  screen = 'flying';
  sound.wake();
  sound.click();
}

function applyShot(name) {
  shotFrozen = true;
  if (name === 'title') {
    screen = 'title'; selected = 0; flight = demoFlight(0);
  } else if (name === 'dusk') {
    screen = 'flying'; flight = newFlight(2);
    flight.x = -180; flight.y = -1480; flight.z = 336;
    flight.heading = 308; flight.speed = 121; flight.bank = -0.42;
    flight.pitch = 0.05; flight.throttle = 0.66; flight.fuel = 54;
    flight.ring = 2; flight.ringPoints = [262, 238]; flight.score = 500;
    flight.time = 74; flight.message = 'Ring 2 of 9  +238'; flight.messageT = 3;
  } else if (name === 'landing') {
    screen = 'flying'; flight = newFlight(0);
    flight.x = 10; flight.y = RUNWAY.y - 740; flight.z = RUNWAY.elev + 92;
    flight.heading = 358; flight.speed = 104; flight.bank = -0.08;
    flight.pitch = -0.22; flight.vspeed = -3.4; flight.throttle = 0.34;
    flight.fuel = 57; flight.ring = 5;
    flight.ringPoints = [268, 241, 255, 229, 262];
    flight.score = 1255; flight.time = 168;
    flight.message = 'All rings threaded — bring her home to Lantern Field';
    flight.messageT = 3;
  } else { // cover: the first ring ahead over the islands
    screen = 'flying'; flight = newFlight(0);
    flight.x = -520; flight.y = -2420; flight.z = 386;
    flight.heading = 28; flight.speed = 128; flight.bank = 0.52;
    flight.pitch = 0.06; flight.throttle = 0.7; flight.fuel = 94;
    flight.time = 21;
    flight.message = 'Thread the rings, then land at Lantern Field';
    flight.messageT = 3;
  }
}
if (shot) applyShot(shot);

function readInput() {
  let bank = 0, pitch = 0, throttleDelta = 0;
  if (keys.has('arrowleft') || keys.has('a')) bank -= 1;
  if (keys.has('arrowright') || keys.has('d')) bank += 1;
  if (keys.has('arrowup')) pitch += 1;
  if (keys.has('arrowdown')) pitch -= 1;
  if (keys.has('w')) throttleDelta += 1;
  if (keys.has('s')) throttleDelta -= 1;
  if (mouse && bank === 0 && pitch === 0) {
    bank = Math.max(-1, Math.min(1, (mouse.x - W / 2) / (W * 0.32)));
    pitch = Math.max(-1, Math.min(1, (H * 0.46 - mouse.y) / (H * 0.34)));
    if (Math.abs(bank) < 0.07) bank = 0;
    if (Math.abs(pitch) < 0.07) pitch = 0;
  }
  return { bank, pitch, throttleDelta, brake: keys.has('shift') };
}

function frame(ts) {
  requestAnimationFrame(frame);
  if (lastTs === null) lastTs = ts;
  let dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  const now = shotFrozen ? 12.4 : ts / 1000;
  if (screen === 'flying' && !shotFrozen) {
    // Two substeps keep the stall and the strip honest at low fps.
    for (let i = 0; i < 2; i++) {
      const events = step(flight, readInput(), dt / 2);
      for (const e of events) {
        if (e === 'ring') sound.ring();
        else if (e === 'bounce') sound.bounce();
        else if (e === 'stall') sound.stall();
        else if (e === 'landed') sound.landed();
        else if (e === 'lost') sound.lost();
      }
    }
    if (flight.state !== 'flying') screen = 'debrief';
  }
  sound.fly(flight.throttle, flight.speed, screen === 'flying' && !shotFrozen);
  if (screen === 'title') drawTitle(ctx, W, H, flight, now, selected);
  else {
    drawScene(ctx, W, H, flight, now, sound.muted);
    if (screen === 'paused') drawPause(ctx, W, H);
    if (screen === 'debrief') drawDebrief(ctx, W, H, flight);
  }
}
requestAnimationFrame(frame);

window.addEventListener('keydown', (ev) => {
  const key = ev.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) ev.preventDefault();
  sound.wake();
  if (key === 'm') { sound.toggleMute(); return; }
  if (key === '1' || key === '2' || key === '3') { startSortie(Number(key) - 1); return; }
  if (key === 't') { screen = 'title'; flight = demoFlight(selected); return; }
  if (key === 'r' && screen !== 'title') { startSortie(selected); return; }
  if (key === 'p' || key === 'escape') {
    if (screen === 'flying') screen = 'paused';
    else if (screen === 'paused') screen = 'flying';
    return;
  }
  if (key === 'enter' && screen === 'title') { startSortie(selected); return; }
  keys.add(key);
});
window.addEventListener('keyup', (ev) => keys.delete(ev.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

function canvasPoint(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * W,
    y: ((ev.clientY - rect.top) / rect.height) * H,
  };
}
canvas.addEventListener('mousemove', (ev) => { mouse = canvasPoint(ev); });
canvas.addEventListener('mouseleave', () => { mouse = null; });
canvas.addEventListener('click', (ev) => {
  sound.wake();
  if (screen !== 'title') return;
  const p = canvasPoint(ev);
  const cardW = 348, gap = 26, y0 = 252;
  const x0 = W / 2 - (cardW * 3 + gap * 2) / 2;
  for (let i = 0; i < 3; i++) {
    const x = x0 + i * (cardW + gap);
    if (p.x >= x && p.x <= x + cardW && p.y >= y0 && p.y <= y0 + 196) {
      startSortie(i);
      return;
    }
  }
});
