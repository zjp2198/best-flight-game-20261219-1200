// Emberwind Courier — the archipelago itself.
// Ten named islands rise out of a calm sea; a lantern village and the
// lit strip at Lantern Field sit on the big northern island. Every
// height in the game comes from heightAt(), so the terrain the pilot
// sees is exactly the terrain the flight model collides with.
// Coordinates are metres: x east, y north, z up. Headings are compass
// degrees (0 = north, 90 = east).

export const RUNWAY = {
  x: 0,            // centreline x
  y: 2550,         // centre y
  length: 340,     // metres of lit strip
  width: 30,
  elev: 42,        // field elevation, metres above the sea
  heading: 0,      // land heading north
};

export const ISLANDS = [
  { name: 'Gullrest',    x: -1500, y: -2100, r: 620, h: 86 },
  { name: 'Tidebell',    x:  1250, y: -1750, r: 540, h: 108 },
  { name: 'Mothwing',    x:  -700, y:  -950, r: 700, h: 132 },
  { name: 'Cinder Cay',  x:   900, y:  -650, r: 480, h: 96 },
  { name: 'Lantern Isle',x:     0, y:  2550, r: 980, h: 118 },
  { name: 'Bramble',     x: -1650, y:   250, r: 760, h: 164 },
  { name: 'Saltspire',   x:  1550, y:   650, r: 560, h: 188 },
  { name: 'Hushwater',   x:  -450, y:   950, r: 640, h: 112 },
  { name: 'Emberfall',   x:   750, y:  1500, r: 700, h: 152 },
  { name: 'Far Lantern', x: -1900, y:  2100, r: 600, h: 126 },
];

// Deterministic little hash so clouds, trees and village lights sit in
// the same place on every load and every screenshot.
export function hash01(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Terrain height in metres; 0 is open sea. Islands are smooth gaussian
// hills with a flattened shelf around the runway so the strip, the
// village and the final approach sit on honest flat ground.
export function heightAt(x, y) {
  let h = 0;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dy = y - isl.y;
    const d2 = (dx * dx + dy * dy) / (isl.r * isl.r);
    if (d2 < 6) h += isl.h * Math.exp(-d2 * 1.55);
  }
  // Flatten toward field elevation near Lantern Field, with the
  // shelf stretched south so the final approach corridor is clear
  // of the island's shoulder all the way down the glidepath.
  const fx = (x - RUNWAY.x) / 620, fy = (y - RUNWAY.y) / 1500;
  const fd = fx * fx + fy * fy;
  if (fd < 1) {
    const t = fd * fd * (3 - 2 * fd); // smoothstep 0 at field, 1 away
    h = RUNWAY.elev * (1 - t) + h * t;
  }
  return h;
}

// The village: a scatter of lantern-lit houses west of the strip.
export const VILLAGE = [];
for (let i = 0; i < 46; i++) {
  const a = hash01(i * 3 + 1), b = hash01(i * 3 + 2), c = hash01(i * 3 + 3);
  const x = -430 + a * 300;
  const y = RUNWAY.y - 260 + b * 520;
  VILLAGE.push({ x, y, z: heightAt(x, y), warm: 0.6 + c * 0.4, size: 7 + c * 7 });
}

// Clouds drift slowly; their anchors are fixed so shots are stable.
export const CLOUDS = [];
for (let i = 0; i < 34; i++) {
  CLOUDS.push({
    x: -3200 + hash01(i * 7 + 1) * 6400,
    y: -3200 + hash01(i * 7 + 2) * 6800,
    z: 620 + hash01(i * 7 + 3) * 320,
    r: 180 + hash01(i * 7 + 4) * 320,
    puff: 0.5 + hash01(i * 7 + 5) * 0.5,
  });
}

// Far peaks on the horizon, pure backdrop silhouettes.
export const PEAKS = [];
for (let i = 0; i < 14; i++) {
  const ang = (i / 14) * Math.PI * 2 + hash01(i + 40) * 0.3;
  PEAKS.push({
    x: Math.sin(ang) * 9500, y: Math.cos(ang) * 9500,
    h: 700 + hash01(i + 80) * 900, w: 1600 + hash01(i + 120) * 1800,
  });
}

function ring(x, y, z) { return { x, y, z }; }

// Three sorties. Rings are threaded in order; every route ends with
// the same honest job: put the parcel down on the lit strip.
export const SORTIES = [
  {
    id: 'dawn', name: 'Dawn Post', tag: 'Five rings in calm first light',
    sky: 'dawn', fuel: 100, windFrom: 350, windKt: 3, gustKt: 0,
    start: { x: 0, y: -2750, z: 340, heading: 0, speed: 118 },
    rings: [
      ring(-260, -1950, 330), ring(320, -1150, 380),
      ring(-380, -350, 350), ring(300, 500, 400),
      ring(-120, 1300, 360),
    ],
  },
  {
    id: 'crosswind', name: 'Crosswind Cargo', tag: 'Seven rings, a west wind with teeth',
    sky: 'day', fuel: 92, windFrom: 270, windKt: 13, gustKt: 6,
    start: { x: -350, y: -2850, z: 360, heading: 8, speed: 122 },
    rings: [
      ring(420, -2100, 340), ring(-520, -1400, 420),
      ring(560, -700, 360), ring(-600, 0, 450),
      ring(520, 700, 380), ring(-420, 1350, 420),
      ring(180, 1850, 340),
    ],
  },
  {
    id: 'ember', name: 'Ember Run', tag: 'Nine low rings at dusk, thin fuel',
    sky: 'dusk', fuel: 68, windFrom: 300, windKt: 8, gustKt: 4,
    start: { x: 300, y: -2900, z: 300, heading: -6, speed: 124 },
    rings: [
      ring(-480, -2250, 280), ring(520, -1650, 320),
      ring(-620, -1050, 270), ring(640, -450, 330),
      ring(-560, 150, 290), ring(600, 750, 340),
      ring(-480, 1250, 300), ring(380, 1700, 320),
      ring(-80, 2050, 280),
    ],
  },
];

// Sky palettes: top, horizon, sun tint, sea, and how lit the lanterns are.
export const SKIES = {
  dawn: { top: '#2e4a7a', mid: '#7fa3c8', horizon: '#f6c98b', sun: '#ffd9a0',
          sea: '#2b5d7d', seaHi: '#7fb2c9', lantern: 0.85, fog: 'rgba(246,201,139,' },
  day:  { top: '#2f6fb4', mid: '#79b4dd', horizon: '#dceef5', sun: '#fff3d6',
          sea: '#256d8f', seaHi: '#8fc8dd', lantern: 0.25, fog: 'rgba(220,238,245,' },
  dusk: { top: '#2a2a55', mid: '#6d4a7a', horizon: '#f28c5a', sun: '#ffb37a',
          sea: '#33456e', seaHi: '#c97e63', lantern: 1.0, fog: 'rgba(242,140,90,' },
};

// Ground colour by height: sand, grass, forest, rock, summit snow-dust.
export function groundColour(h, sky) {
  if (h < 4) return sky.sea;
  if (h < 7.5) return '#d9c08a';
  if (h < 46) return '#7aa85c';
  if (h < 96) return '#4e7d46';
  if (h < 142) return '#5d6b57';
  return '#8d8fa3';
}
