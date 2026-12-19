// Emberwind Courier — chase-view rendering on a plain 2D canvas.
// The camera rides just behind and above the courier; terrain is a
// heightfield grid sampled from the same heightAt() the flight model
// collides with, projected point by point and painted far to near.
// No images, no library: islands, sea, village lanterns, the lit
// strip, rings, clouds and the aircraft are all drawn here.

import { CLOUDS, PEAKS, RUNWAY, SKIES, SORTIES, VILLAGE, groundColour, hash01, heightAt } from './world.js';
import { bearingTo, targetOf, wrapDeg } from './engine.js';

const FOCAL = 640;

// Trees pre-scattered over the islands, kept only where they can grow.
const TREES = [];
for (let i = 0; i < 900 && TREES.length < 340; i++) {
  const x = -2800 + hash01(i * 11 + 1) * 5600;
  const y = -3200 + hash01(i * 11 + 2) * 6600;
  const h = heightAt(x, y);
  if (h > 16 && h < 175 && Math.abs(x - RUNWAY.x) > 90) {
    TREES.push({ x, y, z: h, s: 0.7 + hash01(i * 11 + 3) * 0.8 });
  }
}

function hexRgb(colour) {
  if (colour.startsWith('rgb')) return colour.match(/\d+/g).map(Number);
  return [parseInt(colour.slice(1, 3), 16), parseInt(colour.slice(3, 5), 16),
          parseInt(colour.slice(5, 7), 16)];
}
function mix(a, b, t) {
  const A = hexRgb(a), B = hexRgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}

// A projector bound to one frame: camera behind the aircraft, looking
// along its heading, rolled a little with its bank.
function makeCamera(f, W, H) {
  const rad = (f.heading * Math.PI) / 180;
  const sin = Math.sin(rad), cos = Math.cos(rad);
  const cam = { x: f.x - sin * 30, y: f.y - cos * 30, z: f.z + 10 };
  const horizonY = H * 0.42 + f.pitch * 46;
  const roll = -f.bank * 0.42;
  const cr = Math.cos(roll), sr = Math.sin(roll);
  return {
    cam, sin, cos, horizonY,
    project(x, y, z) {
      const dx = x - cam.x, dy = y - cam.y;
      const fwd = dx * sin + dy * cos;
      if (fwd < 6) return null;
      const right = dx * cos - dy * sin;
      let sx = W / 2 + (right / fwd) * FOCAL;
      let sy = horizonY - ((z - cam.z) / fwd) * FOCAL;
      const ox = sx - W / 2, oy = sy - horizonY;
      sx = W / 2 + ox * cr - oy * sr;
      sy = horizonY + ox * sr + oy * cr;
      return { x: sx, y: sy, fwd, scale: FOCAL / fwd };
    },
  };
}

function drawSky(ctx, W, H, f, sky, cam) {
  const g = ctx.createLinearGradient(0, 0, 0, cam.horizonY + 130);
  g.addColorStop(0, sky.top);
  g.addColorStop(0.62, sky.mid);
  g.addColorStop(1, sky.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Sun: east at dawn, high south at midday, west at dusk.
  const sunAz = f.sortie === 0 ? 78 : f.sortie === 1 ? 178 : 282;
  const sunEl = f.sortie === 1 ? 0.62 : 0.13;
  const rel = wrapDeg(sunAz - f.heading) * Math.PI / 180;
  if (Math.abs(rel) < 1.5) {
    const sx = W / 2 + Math.tan(rel) * FOCAL;
    const sy = cam.horizonY - Math.tan(sunEl) * FOCAL;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 240);
    glow.addColorStop(0, sky.sun);
    glow.addColorStop(0.18, sky.sun + 'cc');
    glow.addColorStop(1, sky.sun + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 240, sy - 240, 480, 480);
    ctx.fillStyle = '#fff8e6';
    ctx.beginPath(); ctx.arc(sx, sy, f.sortie === 1 ? 26 : 34, 0, 7); ctx.fill();
  }
  // Sea below the horizon, catching the sky's light.
  const sea = ctx.createLinearGradient(0, cam.horizonY, 0, H);
  sea.addColorStop(0, sky.seaHi);
  sea.addColorStop(0.25, sky.sea);
  sea.addColorStop(1, mix(sky.sea, '#10222e', 0.45));
  ctx.fillStyle = sea;
  ctx.fillRect(0, cam.horizonY, W, H - cam.horizonY);
}

function drawPeaks(ctx, f, sky, cam) {
  ctx.fillStyle = mix(sky.mid, sky.top, 0.35);
  for (const p of PEAKS) {
    const base = cam.project(p.x + f.x * 0.12, p.y + f.y * 0.12, 0);
    if (!base || base.fwd > 14000) continue;
    const w = p.w * base.scale, h = p.h * base.scale;
    ctx.globalAlpha = 0.38;
    ctx.beginPath();
    ctx.moveTo(base.x - w / 2, cam.horizonY + 6);
    ctx.lineTo(base.x, cam.horizonY + 6 - h);
    ctx.lineTo(base.x + w / 2, cam.horizonY + 6);
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

const ROWS = [30, 52, 82, 122, 175, 245, 335, 450, 595, 775, 1000, 1280, 1630, 2060, 2590, 3240, 4050];
const COLS = 34;

function drawTerrain(ctx, W, f, sky, cam) {
  // Grid in camera space, heights sampled in world space.
  const pts = ROWS.map((fwd) => {
    const row = [];
    for (let c = 0; c <= COLS; c++) {
      const t = (c / COLS) * 2 - 1;
      const lat = t * (fwd * 1.25 + 130);
      const wx = cam.cam.x + cam.sin * fwd + cam.cos * lat;
      const wy = cam.cam.y + cam.cos * fwd - cam.sin * lat;
      const h = heightAt(wx, wy);
      row.push({ p: cam.project(wx, wy, Math.max(h, 0)), h, wx, wy });
    }
    return row;
  });
  for (let r = ROWS.length - 2; r >= 0; r--) {
    for (let c = 0; c < COLS; c++) {
      const a = pts[r][c], b = pts[r][c + 1], d = pts[r + 1][c + 1], e = pts[r + 1][c];
      if (!a.p || !b.p || !d.p || !e.p) continue;
      const hAvg = (a.h + b.h + d.h + e.h) / 4;
      let colour = groundColour(hAvg, sky);
      if (hAvg < 4) {
        // Open water: a whisper of checker so speed reads over the sea.
        const cell = Math.floor(a.wx / 150) + Math.floor(a.wy / 150);
        colour = cell % 2 === 0 ? sky.sea : mix(sky.sea, sky.seaHi, 0.09);
      } else if (hAvg >= 14) {
        // Slope shading: faces toward the light sit brighter.
        const shade = Math.max(-0.22, Math.min(0.22, (e.h - a.h) / 260));
        colour = mix(colour, shade > 0 ? '#ffffff' : '#0c1a10', Math.abs(shade));
        const vary = hash01(Math.floor(a.wx / 170) * 31 + Math.floor(a.wy / 170) * 17);
        colour = mix(colour,
                     vary > 0.5 ? '#ffffff' : '#10240f', Math.abs(vary - 0.5) * 0.13);
      }
      const fog = Math.min(0.78, ROWS[r] / 5200);
      ctx.fillStyle = mix(colour, sky.horizon, fog);
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
      ctx.lineTo(d.p.x, d.p.y); ctx.lineTo(e.p.x, e.p.y);
      ctx.closePath(); ctx.fill();
    }
  }
}

function poly(ctx, points, fill) {
  if (points.some((p) => !p)) return false;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath(); ctx.fill();
  return true;
}

function drawRunway(ctx, f, sky, cam) {
  const hw = RUNWAY.width / 2, hl = RUNWAY.length / 2;
  const corner = (dx, dy) => cam.project(RUNWAY.x + dx, RUNWAY.y + dy, RUNWAY.elev + 0.4);
  const near = corner(0, -hl);
  if (!near || near.fwd > 6500) return;
  // Apron of pale gravel, then the dark strip itself.
  poly(ctx, [corner(-hw - 16, -hl - 26), corner(hw + 16, -hl - 26),
             corner(hw + 16, hl + 26), corner(-hw - 16, hl + 26)], '#9a8f74');
  poly(ctx, [corner(-hw, -hl), corner(hw, -hl), corner(hw, hl), corner(-hw, hl)], '#33373d');
  // Threshold bars at the near end.
  for (let i = -2; i <= 2; i++) {
    poly(ctx, [corner(i * 5.4 - 1.6, -hl + 6), corner(i * 5.4 + 1.6, -hl + 6),
               corner(i * 5.4 + 1.6, -hl + 30), corner(i * 5.4 - 1.6, -hl + 30)], '#f2ead2');
  }
  // Centreline dashes.
  for (let y = -hl + 48; y < hl - 20; y += 42) {
    poly(ctx, [corner(-1.1, y), corner(1.1, y), corner(1.1, y + 22), corner(-1.1, y + 22)], '#f2ead2');
  }
  // Edge lights, lit lanterns guiding the last stretch home.
  for (let y = -hl; y <= hl; y += 34) {
    for (const dx of [-hw - 3, hw + 3]) {
      const p = corner(dx, y);
      if (!p) continue;
      const r = Math.max(1.1, Math.min(4.5, 2.4 * p.scale));
      ctx.fillStyle = `rgba(255,196,96,${0.35 + sky.lantern * 0.6})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.1, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
    }
  }
  // Approach lights reaching out over the water toward the pilot.
  for (let i = 1; i <= 5; i++) {
    const p = cam.project(RUNWAY.x, RUNWAY.y - hl - i * 55, RUNWAY.elev + 2);
    if (!p) continue;
    ctx.fillStyle = `rgba(255,220,150,${0.3 + sky.lantern * 0.65})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, Math.min(5, 3.2 * p.scale)), 0, 7); ctx.fill();
  }
}

function drawVillageAndTrees(ctx, sky, cam) {
  const items = [];
  for (const t of TREES) {
    const p = cam.project(t.x, t.y, t.z);
    if (p && p.fwd < 3600) items.push({ p, kind: 'tree', s: t.s });
  }
  for (const v of VILLAGE) {
    const p = cam.project(v.x, v.y, v.z);
    if (p && p.fwd < 5200) items.push({ p, kind: 'house', v });
  }
  items.sort((a, b) => b.p.fwd - a.p.fwd);
  for (const it of items) {
    const { p } = it;
    if (it.kind === 'tree') {
      const h = 26 * it.s * p.scale, w = 11 * it.s * p.scale;
      if (h < 2) continue;
      ctx.fillStyle = mix('#2e5d33', sky.horizon, Math.min(0.7, p.fwd / 4200));
      ctx.beginPath();
      ctx.moveTo(p.x - w / 2, p.y); ctx.lineTo(p.x, p.y - h); ctx.lineTo(p.x + w / 2, p.y);
      ctx.closePath(); ctx.fill();
    } else {
      const w = it.v.size * p.scale, h = w * 0.72;
      if (w < 1.5) continue;
      ctx.fillStyle = '#5a4632';
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.fillStyle = '#7a3b2e';
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - h); ctx.lineTo(p.x, p.y - h * 1.55);
      ctx.lineTo(p.x + w * 0.62, p.y - h); ctx.closePath(); ctx.fill();
      // The lantern in every window.
      ctx.fillStyle = `rgba(255,190,90,${0.25 + sky.lantern * 0.75})`;
      ctx.beginPath(); ctx.arc(p.x, p.y - h * 0.45, Math.max(1, w * 0.16), 0, 7); ctx.fill();
    }
  }
}

function drawClouds(ctx, f, sky, cam, now) {
  for (const c of CLOUDS) {
    const drift = (now * 4) % 6800;
    const p = cam.project(c.x + drift * 0.14, c.y, c.z);
    if (!p || p.fwd > 7000 || p.fwd < 650) continue;
    const r = Math.min(150, c.r * p.scale * 0.55);
    if (r < 6) continue;
    ctx.fillStyle = f.sortie === 2 ? 'rgba(255,190,160,0.42)' : 'rgba(255,255,255,0.58)';
    for (const [ox, oy, s] of [[-0.55, 0.08, 0.62], [0, -0.12, 1], [0.55, 0.06, 0.7], [0.2, 0.16, 0.8]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * r, p.y + oy * r * 0.4, r * s, r * s * 0.34 * c.puff + 3, 0, 0, 7);
      ctx.fill();
    }
  }
}

function drawRings(ctx, f, cam, now) {
  const rings = SORTIES[f.sortie].rings;
  for (let i = rings.length - 1; i >= f.ring; i--) {
    const r = rings[i];
    const p = cam.project(r.x, r.y, r.z);
    if (!p || p.fwd > 7000) continue;
    const radius = Math.max(4, 46 * p.scale);
    const isNext = i === f.ring;
    const pulse = isNext ? 1 + Math.sin(now * 4) * 0.045 : 1;
    ctx.save();
    if (isNext) { ctx.shadowColor = '#ffbe55'; ctx.shadowBlur = 26; }
    ctx.strokeStyle = isNext ? '#ffc95e' : 'rgba(255,214,140,0.45)';
    ctx.lineWidth = Math.max(2, Math.min(9, 5.2 * p.scale));
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius * pulse, radius * 0.94 * pulse, 0, 0, 7);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isNext ? 'rgba(255,244,210,0.9)' : 'rgba(255,244,210,0.3)';
    ctx.lineWidth = Math.max(1, Math.min(3, 1.7 * p.scale));
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius * 0.86 * pulse, radius * 0.8 * pulse, 0, 0, 7);
    ctx.stroke();
    // Lantern beads around the hoop.
    ctx.fillStyle = isNext ? '#ffe9b0' : 'rgba(255,233,176,0.5)';
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + now * (isNext ? 0.5 : 0);
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * radius * pulse, p.y + Math.sin(a) * radius * 0.94 * pulse,
              Math.max(1.2, Math.min(4.6, 2.5 * p.scale)), 0, 7);
      ctx.fill();
    }
    ctx.restore();
    if (isNext) {
      ctx.fillStyle = 'rgba(20,26,38,0.55)';
      const label = `RING ${i + 1}`;
      ctx.font = '700 13px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 16;
      roundRect(ctx, p.x - w / 2, p.y - radius - 30, w, 20, 6); ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.textAlign = 'center';
      ctx.fillText(label, p.x, p.y - radius - 16);
    }
  }
}

// The courier herself, seen from behind-above: red wing, cream body,
// glass canopy with the pilot inside, tonight's parcel strapped aft.
function drawAircraft(ctx, W, H, f, now) {
  const cx = W / 2, cy = H * 0.685;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.bank * 0.5);
  const bob = Math.sin(now * 2.1) * 2.2;
  ctx.translate(0, bob);
  // Propeller blur ahead of the nose.
  ctx.fillStyle = 'rgba(230,238,245,0.20)';
  ctx.beginPath(); ctx.ellipse(0, -58, 62, 13, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(240,246,250,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, -58, 62, 13, 0, 0, 7); ctx.stroke();
  // Main wing, ember red with cream tips.
  const wing = ctx.createLinearGradient(-190, 0, 190, 0);
  wing.addColorStop(0, '#a52f24'); wing.addColorStop(0.5, '#d64533'); wing.addColorStop(1, '#a52f24');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-196, 12); ctx.lineTo(-58, -14); ctx.lineTo(58, -14); ctx.lineTo(196, 12);
  ctx.lineTo(188, 38); ctx.lineTo(52, 20); ctx.lineTo(-52, 20); ctx.lineTo(-188, 38);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2e3c2';
  ctx.fillRect(-196, 11, 26, 25); ctx.fillRect(170, 11, 26, 25);
  // Fuselage.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, '#c9b18a');
  body.addColorStop(0.5, '#f4e8cd'); body.addColorStop(1, '#c9b18a');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 6, 33, 74, 0, 0, 7); ctx.fill();
  // Engine cowling and spinner.
  ctx.fillStyle = '#8c2f24';
  ctx.beginPath(); ctx.ellipse(0, -56, 24, 20, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#e8d9b8';
  ctx.beginPath(); ctx.ellipse(0, -66, 7, 10, 0, 0, 7); ctx.fill();
  // Canopy glass, pilot's head and scarf.
  const glass = ctx.createLinearGradient(0, -46, 0, 4);
  glass.addColorStop(0, '#bfe0ee'); glass.addColorStop(1, '#4d7d99');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -20, 19, 30, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.arc(0, -24, 9, 0, 7); ctx.fill();
  ctx.fillStyle = '#5a3a26';
  ctx.beginPath(); ctx.arc(0, -28, 9.5, Math.PI, 7); ctx.fill();
  ctx.strokeStyle = '#d64533'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(6, -16);
  ctx.quadraticCurveTo(26 + Math.sin(now * 7) * 5, -6, 34, 8); ctx.stroke();
  // The parcel, strapped behind the canopy with twine and a label.
  ctx.fillStyle = '#b07f4a';
  roundRect(ctx, -17, 16, 34, 30, 4); ctx.fill();
  ctx.strokeStyle = '#7a5527'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 16); ctx.lineTo(0, 46); ctx.moveTo(-17, 31); ctx.lineTo(17, 31);
  ctx.stroke();
  ctx.fillStyle = '#f7efdb'; ctx.fillRect(-9, 22, 18, 11);
  ctx.fillStyle = '#8c2f24'; ctx.font = '700 7px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('POST', 0, 30);
  // Tail: fin and stabiliser.
  ctx.fillStyle = '#d64533';
  ctx.beginPath();
  ctx.moveTo(-5, 52); ctx.lineTo(0, 22); ctx.lineTo(7, 52); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-64, 66); ctx.lineTo(64, 66); ctx.lineTo(56, 80); ctx.lineTo(-56, 80);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2e3c2';
  ctx.fillRect(-64, 66, 14, 13); ctx.fillRect(50, 66, 14, 13);
  // Navigation lights: red port, green starboard, white tail.
  const blink = (now % 1.2) < 0.12;
  light(ctx, -192, 24, '#ff4a3d', blink ? 9 : 5);
  light(ctx, 192, 24, '#3ddc74', blink ? 9 : 5);
  light(ctx, 0, 78, '#ffffff', 4);
  ctx.restore();
}

function light(ctx, x, y, colour, r) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
  g.addColorStop(0, colour); g.addColorStop(1, colour + '00');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(x, y, Math.max(1.6, r * 0.32), 0, 7); ctx.fill();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(13,20,32,${alpha})`;
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.35)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 10); ctx.stroke();
}

function dial(ctx, cx, cy, r, frac, label, value, dangerFrom = null) {
  ctx.fillStyle = '#101826';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const danger = dangerFrom !== null && i / 10 >= dangerFrom;
    ctx.strokeStyle = danger ? '#ff6a55' : '#cfe0ee';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
    ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffc95e'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * 7, cy - Math.sin(a) * 7);
  ctx.lineTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10));
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#9fb6c9';
  ctx.font = '700 9px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + r - 13);
  ctx.fillStyle = '#f4e8cd';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(value, cx, cy + r + 15);
}

function bar(ctx, x, y, w, frac, label, colour) {
  ctx.fillStyle = '#9fb6c9';
  ctx.font = '700 10px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x, y, w, 9, 4); ctx.fill();
  ctx.fillStyle = colour;
  if (frac > 0.01) { roundRect(ctx, x, y, w * Math.max(0.02, Math.min(1, frac)), 9, 4); ctx.fill(); }
}

function compassTape(ctx, W, f) {
  const w = 380, x = W / 2 - w / 2, y = 14;
  panel(ctx, x, y, w, 40, 0.78);
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const heading = ((Math.round(f.heading / 5) * 5 + d) % 360 + 360) % 360;
    const px = W / 2 + d * 3.1 - (f.heading % 5) * 3.1;
    if (px < x + 8 || px > x + w - 8) continue;
    const major = heading % 45 === 0;
    ctx.strokeStyle = major ? '#ffd98a' : 'rgba(207,224,238,0.55)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(px, y + 24); ctx.lineTo(px, y + (major ? 32 : 29)); ctx.stroke();
    if (major) {
      ctx.fillStyle = '#f4e8cd';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText(names[heading], px, y + 18);
    } else if (heading % 15 === 0) {
      ctx.fillStyle = '#9fb6c9';
      ctx.font = '600 9px system-ui, sans-serif';
      ctx.fillText(String(Math.round(heading / 10)).padStart(2, '0'), px, y + 16);
    }
  }
  ctx.fillStyle = '#ffc95e';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, y + 40); ctx.lineTo(W / 2 + 7, y + 40); ctx.lineTo(W / 2, y + 31);
  ctx.closePath(); ctx.fill();
}

function drawHud(ctx, W, H, f, now, muted) {
  const sortie = SORTIES[f.sortie];
  compassTape(ctx, W, f);
  // Mission card, top left, with ring pips.
  panel(ctx, 16, 14, 252, 86);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 17px Georgia, serif';
  ctx.fillText(sortie.name, 30, 40);
  ctx.fillStyle = '#cfe0ee';
  ctx.font = '600 11.5px system-ui, sans-serif';
  ctx.fillText(f.ring < sortie.rings.length
    ? `Thread ring ${f.ring + 1} of ${sortie.rings.length}`
    : 'All rings done — land at Lantern Field', 30, 59);
  for (let i = 0; i < sortie.rings.length; i++) {
    const px = 38 + i * 24, py = 80;
    ctx.strokeStyle = i < f.ring ? '#3ddc74' : i === f.ring ? '#ffc95e' : 'rgba(207,224,238,0.4)';
    ctx.lineWidth = i === f.ring ? 3 : 2;
    ctx.beginPath(); ctx.arc(px, py, 7.5, 0, 7); ctx.stroke();
    if (i < f.ring) {
      ctx.strokeStyle = '#3ddc74'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(px - 3.6, py); ctx.lineTo(px - 1, py + 3); ctx.lineTo(px + 4, py - 3.4);
      ctx.stroke();
    }
  }
  // Score and clock, top right.
  panel(ctx, W - 216, 14, 200, 86);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9fb6c9'; ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('SCORE', W - 32, 36);
  ctx.fillStyle = '#f4e8cd'; ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(String(f.score), W - 32, 66);
  const mm = Math.floor(f.time / 60), ss = Math.floor(f.time % 60);
  ctx.fillStyle = '#cfe0ee'; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(`${mm}:${String(ss).padStart(2, '0')}${muted ? '   ·  MUTED' : ''}`, W - 32, 88);
  // Big altitude / speed / heading down the left, as briefed.
  const rows = [
    ['ALTITUDE', `${Math.round(f.z)} m`],
    ['AIRSPEED', `${Math.round(f.speed)} kt`],
    ['HEADING', `${String(Math.round(f.heading) % 360).padStart(3, '0')}°`],
  ];
  panel(ctx, 16, 116, 196, 148, 0.5);
  rows.forEach(([label, value], i) => {
    const y = 116 + 18 + i * 48;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9fb6c9'; ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillText(label, 30, y);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 29px system-ui, sans-serif';
    ctx.fillText(value, 30, y + 30);
  });
  // Bearing arrow to the next ring or the strip.
  const target = targetOf(f);
  const dist = Math.hypot(target.x - f.x, target.y - f.y);
  const rel = wrapDeg(bearingTo(f, target.x, target.y) - f.heading);
  const ax = W / 2, ay = 92;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate((rel * Math.PI) / 180);
  ctx.fillStyle = '#ffc95e';
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.lineTo(9, 9); ctx.lineTo(0, 3); ctx.lineTo(-9, 9);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(13,20,32,0.55)';
  const distText = `${target.kind === 'ring' ? 'RING ' + (f.ring + 1) : 'LANTERN FIELD'} · ${(dist / 1000).toFixed(1)} km`;
  ctx.font = '700 12px system-ui, sans-serif';
  const tw = ctx.measureText(distText).width + 20;
  roundRect(ctx, ax - tw / 2, ay + 16, tw, 21, 7); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.fillText(distText, ax, ay + 31);
  // Message and warning banners.
  if (f.messageT > 0 && f.message) {
    ctx.font = '700 19px Georgia, serif';
    const w = ctx.measureText(f.message).width + 44;
    panel(ctx, W / 2 - w / 2, 150, w, 40, 0.66);
    ctx.fillStyle = '#f7efdb'; ctx.textAlign = 'center';
    ctx.fillText(f.message, W / 2, 176);
  }
  if (f.warning && Math.floor(now * 2.4) % 2 === 0) {
    ctx.font = '800 18px system-ui, sans-serif';
    const w = ctx.measureText(f.warning).width + 44;
    ctx.fillStyle = 'rgba(140,32,22,0.82)';
    roundRect(ctx, W / 2 - w / 2, 198, w, 38, 9); ctx.fill();
    ctx.fillStyle = '#ffe9e2'; ctx.textAlign = 'center';
    ctx.fillText(f.warning, W / 2, 223);
  }
  // Instrument panel along the bottom: dials lit, bars, wind.
  panel(ctx, 16, H - 132, W - 32, 116, 0.72);
  dial(ctx, 104, H - 82, 40, f.speed / 200, 'KNOTS', String(Math.round(f.speed)), null);
  dial(ctx, 228, H - 82, 40, (f.z % 1000) / 1000, 'ALT · M', String(Math.round(f.z)), null);
  // Vertical-speed needle as a slim gauge.
  ctx.fillStyle = '#9fb6c9'; ctx.font = '700 10px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('CLIMB', 322, H - 118);
  ctx.strokeStyle = 'rgba(207,224,238,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(322, H - 108); ctx.lineTo(322, H - 44); ctx.stroke();
  const vsY = H - 76 - Math.max(-30, Math.min(30, f.vspeed * 4));
  ctx.fillStyle = f.vspeed < -4 ? '#ff8a70' : '#3ddc74';
  ctx.beginPath();
  ctx.moveTo(310, vsY); ctx.lineTo(334, vsY); ctx.lineTo(322, vsY - 7);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4e8cd'; ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(`${f.vspeed >= 0 ? '+' : ''}${f.vspeed.toFixed(1)}`, 322, H - 26);
  bar(ctx, 392, H - 104, 250, f.throttle, 'THROTTLE  W / S', '#ffc95e');
  bar(ctx, 392, H - 74, 250, f.fuel / 100, `FUEL  ${Math.round(f.fuel)}`,
      f.fuel < 14 ? '#ff6a55' : '#7fd08a');
  bar(ctx, 392, H - 44, 250, f.hull / 100, `HULL  ${Math.max(0, Math.round(f.hull))}`,
      f.hull < 35 ? '#ff6a55' : '#8fc8dd');
  // Wind readout and the controls crib.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fb6c9'; ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('WIND', 692, H - 108);
  ctx.fillStyle = '#f4e8cd'; ctx.font = '800 20px system-ui, sans-serif';
  const windNow = Math.round(Math.abs(f.windKtNow ?? sortie.windKt));
  ctx.fillText(`${String(sortie.windFrom).padStart(3, '0')}° / ${windNow} kt`, 692, H - 84);
  ctx.fillStyle = '#cfe0ee'; ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillText('← → bank · ↑ ↓ climb / dive · W/S throttle', 692, H - 56);
  ctx.fillText('Shift brake · mouse steers · P pause · M mute', 692, H - 34);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd98a'; ctx.font = '800 15px Georgia, serif';
  ctx.fillText('Emberwind Courier', W - 36, H - 92);
  ctx.fillStyle = '#9fb6c9'; ctx.font = '600 11.5px system-ui, sans-serif';
  ctx.fillText('the dawn post must get through', W - 36, H - 70);
}

export function drawScene(ctx, W, H, f, now, muted, hud = true) {
  const sky = SKIES[SORTIES[f.sortie].sky];
  const cam = makeCamera(f, W, H);
  drawSky(ctx, W, H, f, sky, cam);
  drawPeaks(ctx, f, sky, cam);
  drawTerrain(ctx, W, f, sky, cam);
  drawRunway(ctx, f, sky, cam);
  drawVillageAndTrees(ctx, sky, cam);
  drawRings(ctx, f, cam, now);
  drawClouds(ctx, f, sky, cam, now);
  // The courier's shadow racing over sea and hillside.
  const ground = heightAt(f.x, f.y);
  const agl = f.z - Math.max(ground, 0);
  if (agl < 520) {
    const rx = Math.max(20, Math.min(96, 9500 / (agl + 70)));
    ctx.fillStyle = `rgba(10,18,26,${Math.max(0.05, 0.3 - agl / 1700)})`;
    ctx.beginPath();
    ctx.ellipse(W / 2 + f.bank * 26, H * 0.685 + 104, rx, rx * 0.22, 0, 0, 7);
    ctx.fill();
  }
  drawAircraft(ctx, W, H, f, now);
  if (hud) drawHud(ctx, W, H, f, now, muted);
  // Gentle vignette to seat the frame.
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(8,10,20,0.34)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

export function drawTitle(ctx, W, H, f, now, selected) {
  drawScene(ctx, W, H, f, now, false, false);
  ctx.fillStyle = 'rgba(10,16,30,0.42)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('T H E   D A W N   P O S T   O V E R   T H E   L A N T E R N   I S L E S', W / 2, 92);
  ctx.fillStyle = '#fff6e0';
  ctx.font = '800 84px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 18;
  ctx.fillText('Emberwind Courier', W / 2, 172);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f2e3c2';
  ctx.font = 'italic 600 21px Georgia, serif';
  ctx.fillText('Thread the lantern rings, mind the fuel, land the parcel home.', W / 2, 208);
  // Three sortie cards.
  const cardW = 348, cardH = 196, gap = 26;
  const x0 = W / 2 - (cardW * 3 + gap * 2) / 2, y0 = 252;
  SORTIES.forEach((s, i) => {
    const x = x0 + i * (cardW + gap);
    const active = i === selected;
    ctx.fillStyle = active ? 'rgba(24,36,56,0.92)' : 'rgba(13,20,32,0.78)';
    roundRect(ctx, x, y0, cardW, cardH, 16); ctx.fill();
    ctx.strokeStyle = active ? '#ffc95e' : 'rgba(255,217,138,0.35)';
    ctx.lineWidth = active ? 3 : 1.4;
    roundRect(ctx, x, y0, cardW, cardH, 16); ctx.stroke();
    ctx.fillStyle = '#ffc95e';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(`SORTIE ${i + 1}  ·  PRESS ${i + 1}`, x + cardW / 2, y0 + 36);
    ctx.fillStyle = '#fff6e0';
    ctx.font = '800 31px Georgia, serif';
    ctx.fillText(s.name, x + cardW / 2, y0 + 76);
    ctx.fillStyle = '#cfe0ee';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(s.tag, x + cardW / 2, y0 + 106);
    ctx.fillStyle = '#9fb6c9';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(`${s.rings.length} rings · fuel ${s.fuel} · wind ${s.windKt} kt${s.gustKt ? ' gusting' : ''}`,
                 x + cardW / 2, y0 + 138);
    // Mini ring pips on the card.
    for (let k = 0; k < s.rings.length; k++) {
      ctx.strokeStyle = '#ffc95e'; ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x + cardW / 2 + (k - (s.rings.length - 1) / 2) * 30, y0 + 168, 9, 0, 7);
      ctx.stroke();
    }
  });
  ctx.fillStyle = '#f7efdb';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('← → / A D bank   ·   ↑ ↓ climb & dive   ·   W / S throttle   ·   Shift brake   ·   mouse steers', W / 2, 506);
  ctx.fillStyle = '#cfe0ee';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('Stall below 78 kt. Too fast on the strip and she bounces. P pauses, M mutes, R restarts.', W / 2, 536);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText('Click a card, or press 1 · 2 · 3 to fly', W / 2, 584);
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(10,16,30,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6e0';
  ctx.font = '800 54px Georgia, serif';
  ctx.fillText('Holding pattern', W / 2, H / 2 - 30);
  ctx.fillStyle = '#cfe0ee';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('P or Esc to fly on · R to restart the sortie · T for the title', W / 2, H / 2 + 14);
}

export function drawDebrief(ctx, W, H, f) {
  ctx.fillStyle = 'rgba(10,16,30,0.52)';
  ctx.fillRect(0, 0, W, H);
  const sortie = SORTIES[f.sortie];
  const landed = f.state === 'landed';
  const w = 560, h = landed ? 470 : 330;
  const x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 0.92);
  ctx.textAlign = 'center';
  ctx.fillStyle = landed ? '#ffd98a' : '#ff8a70';
  ctx.font = '800 44px Georgia, serif';
  ctx.fillText(landed ? 'Parcel delivered' : 'Parcel lost', W / 2, y + 66);
  ctx.fillStyle = '#cfe0ee';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(landed
    ? `${sortie.name} — a ${f.landing.grade.toLowerCase()} arrival at Lantern Field`
    : (f.landing?.why || 'The sortie ended early'), W / 2, y + 96);
  const mm = Math.floor(f.time / 60), ss = Math.floor(f.time % 60);
  const lines = [
    ['Rings threaded', `${f.ring} of ${sortie.rings.length}   ·   ${f.ringPoints.reduce((a, b) => a + b, 0)} pts`],
    ['Time aloft', `${mm}:${String(ss).padStart(2, '0')}`],
    ['Fuel remaining', `${Math.round(f.fuel)}`],
    ['Hull', `${Math.max(0, Math.round(f.hull))}%`],
  ];
  if (landed) {
    lines.push(['Centreline', `${f.landing.centreOff.toFixed(1)} m off   ·   ${f.landing.centrePts} pts`]);
    lines.push(['Touchdown', `${f.landing.sink.toFixed(1)} m/s sink at ${Math.round(f.landing.speed)} kt   ·   ${f.landing.gentlePts + f.landing.speedPts} pts`]);
    lines.push(['Fuel + time + hull bonus', `${f.landing.fuelPts + f.landing.timePts + f.landing.hullPts} pts`]);
  }
  ctx.font = '600 16.5px system-ui, sans-serif';
  lines.forEach(([label, value], i) => {
    const ly = y + 140 + i * 34;
    ctx.textAlign = 'left'; ctx.fillStyle = '#9fb6c9';
    ctx.fillText(label, x + 52, ly);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f7efdb';
    ctx.fillText(value, x + w - 52, ly);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText(`Score  ${f.score}`, W / 2, y + h - 74);
  ctx.fillStyle = '#cfe0ee';
  ctx.font = '600 15.5px system-ui, sans-serif';
  ctx.fillText('R fly it again · T title · 1 / 2 / 3 another sortie', W / 2, y + h - 36);
}
