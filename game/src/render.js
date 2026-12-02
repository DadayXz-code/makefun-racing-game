// render.js — everything the player sees: the circuit, the cars, the HUD and the
// title / countdown / pause / finish screens. All art is drawn on the canvas;
// there are no image assets.

import { HALF_WIDTH, TRACK_WIDTH } from './track.js';
import { kmh, TOTAL_LAPS } from './cars.js';

const W = 1280;
const H = 720;

function fmtTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  draw(game) {
    const ctx = this.ctx;
    const cam = game.camera;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    // World transform: camera centred on the player (or the whole track on title).
    ctx.translate(W / 2, H / 2);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.x, -cam.y);
    this.drawGround(game, ctx);
    this.drawTrack(game, ctx);
    this.drawDecorations(game, ctx);
    this.drawSkids(game, ctx);
    this.drawParticles(game, ctx);
    for (const car of game.cars) this.drawCar(ctx, car, car === game.player);
    ctx.restore();

    this.drawSpeedLines(game, ctx);
    if (game.state === 'title') this.drawTitle(game, ctx);
    else this.drawHud(game, ctx);
    if (game.state === 'countdown') this.drawCountdown(game, ctx);
    if (game.state === 'paused') this.drawPaused(game, ctx);
    if (game.state === 'finished') this.drawFinish(game, ctx);
    if (game.message && game.messageT > 0) this.drawMessage(game, ctx);
  }

  drawGround(game, ctx) {
    const b = game.track.bounds;
    ctx.fillStyle = '#1d5c2e';
    ctx.fillRect(b.minX - 500, b.minY - 500, b.w + 1000, b.h + 1000);
    // Mown-grass stripes: wide alternating bands across the whole field.
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let x = b.minX - 500; x < b.maxX + 500; x += 240) {
      ctx.fillRect(x, b.minY - 500, 120, b.h + 1000);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    for (const d of game.decorations.grassDots) {
      ctx.fillRect(d[0], d[1], 3, 3);
    }
  }

  trackPath(game, ctx) {
    const pts = game.track.points;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  drawTrack(game, ctx) {
    const pts = game.track.points;
    // Verge / run-off.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    this.trackPath(game, ctx);
    ctx.strokeStyle = '#c9a35c';
    ctx.lineWidth = TRACK_WIDTH + 34;
    ctx.stroke();
    // Asphalt.
    this.trackPath(game, ctx);
    ctx.strokeStyle = '#3a3f46';
    ctx.lineWidth = TRACK_WIDTH;
    ctx.stroke();
    // Asphalt shading: darker inner band.
    this.trackPath(game, ctx);
    ctx.strokeStyle = '#34383e';
    ctx.lineWidth = TRACK_WIDTH - 26;
    ctx.stroke();
    // Edge lines.
    this.trackPath(game, ctx);
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 4;
    ctx.setLineDash([]);
    ctx.stroke();
    // Centre dashes.
    this.trackPath(game, ctx);
    ctx.strokeStyle = 'rgba(240,220,120,0.85)';
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 34]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Red/white curbs on the outside edge, alternating every few samples.
    ctx.lineWidth = 10;
    for (let i = 0; i < pts.length; i += 5) {
      const a = pts[i];
      const b = pts[(i + 5) % pts.length];
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const nx = Math.cos(ang + Math.PI / 2);
      const ny = Math.sin(ang + Math.PI / 2);
      const off = HALF_WIDTH + 12;
      ctx.strokeStyle = (i / 5) % 2 === 0 ? '#d23b2e' : '#f2f2f2';
      ctx.beginPath();
      ctx.moveTo(a[0] + nx * off, a[1] + ny * off);
      ctx.lineTo(b[0] + nx * off, b[1] + ny * off);
      ctx.stroke();
    }

    // Start / finish line: a checkered band across the track at s = 0.
    const p0 = game.track.points[0];
    const p1 = game.track.points[1];
    const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    const nx = Math.cos(ang + Math.PI / 2);
    const ny = Math.sin(ang + Math.PI / 2);
    const cell = 9.5;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 12; c++) {
        const across = -HALF_WIDTH + c * cell;
        const along = r * cell - 4;
        const cx = p0[0] + nx * across + Math.cos(ang) * along;
        const cy = p0[1] + ny * across + Math.sin(ang) * along;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#ffffff';
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillRect(-cell / 2, -cell / 2, cell, cell);
        ctx.restore();
      }
    }
    // "START" painted on the asphalt just past the line.
    ctx.save();
    ctx.translate(p0[0] + Math.cos(ang) * 46, p0[1] + Math.sin(ang) * 46);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', 0, 0);
    ctx.restore();
  }

  drawDecorations(game, ctx) {
    for (const t of game.decorations.trees) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.arc(t[0] + 5, t[1] + 6, t[2], 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c7a3a';
      ctx.beginPath();
      ctx.arc(t[0], t[1], t[2], 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f9e4d';
      ctx.beginPath();
      ctx.arc(t[0] - t[2] * 0.25, t[1] - t[2] * 0.25, t[2] * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of game.decorations.tires) {
      ctx.fillStyle = '#151515';
      ctx.beginPath();
      ctx.arc(s[0], s[1], 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c2c2c';
      ctx.beginPath();
      ctx.arc(s[0], s[1], 7, 0, Math.PI * 2);
      ctx.fill();
    }
    // Grandstand beside the start straight, rotated to sit along the track.
    const g = game.decorations.stand;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle);
    ctx.fillStyle = '#7a4a21';
    ctx.fillRect(-g.w / 2, -g.h / 2, g.w, g.h);
    ctx.fillStyle = '#e8e8e8';
    for (let i = 0; i < 4; i++) ctx.fillRect(-g.w / 2 + 8, -g.h / 2 + 8 + i * 11, g.w - 16, 5);
    ctx.fillStyle = '#274e7d';
    ctx.font = 'bold 17px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SUNSET RIDGE', 0, -g.h / 2 - 8);
    ctx.restore();
  }

  drawSkids(game, ctx) {
    ctx.lineCap = 'round';
    for (const m of game.skidMarks) {
      ctx.strokeStyle = `rgba(10,10,10,${m.alpha.toFixed(2)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    }
  }

  drawParticles(game, ctx) {
    for (const p of game.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color.replace('A', a.toFixed(2));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawCar(ctx, car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Wheels.
    ctx.fillStyle = '#0c0c0c';
    const wob = car.steerVisual * 5;
    ctx.save();
    ctx.translate(11, -11);
    ctx.rotate(wob * 0.02);
    ctx.fillRect(-7, -4, 14, 8);
    ctx.restore();
    ctx.save();
    ctx.translate(11, 11);
    ctx.rotate(wob * 0.02);
    ctx.fillRect(-7, -4, 14, 8);
    ctx.restore();
    ctx.fillRect(-13, -13, 14, 7);
    ctx.fillRect(-13, 6, 14, 7);
    // Body.
    ctx.fillStyle = car.dark;
    roundRect(ctx, -19, -11, 38, 22, 6);
    ctx.fill();
    ctx.fillStyle = car.color;
    roundRect(ctx, -18, -10, 36, 20, 5);
    ctx.fill();
    // Nose stripe + cockpit.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(6, -3, 11, 6);
    ctx.fillStyle = '#101418';
    roundRect(ctx, -6, -7, 13, 14, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(140,200,255,0.5)';
    ctx.fillRect(-4, -6, 6, 12);
    // Headlights.
    ctx.fillStyle = '#ffe9a3';
    ctx.fillRect(16, -8, 3, 4);
    ctx.fillRect(16, 4, 3, 4);
    // Number on the roof.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(car.driver.name === 'YOU' ? '1' : car.driver.name[0], 0, 0);
    ctx.restore();

    // Player marker + name tag above the car.
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    if (isPlayer) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(-7, -40);
      ctx.lineTo(7, -40);
      ctx.closePath();
      ctx.fill();
    }
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(car.driver.name, 1, -27);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.driver.name, 0, -28);
    ctx.restore();
  }

  drawSpeedLines(game, ctx) {
    const p = game.player;
    if (!p || game.state !== 'race') return;
    const ratio = Math.max(0, (Math.abs(p.speed) - 360) / (520 - 360));
    if (ratio <= 0) return;
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${(0.35 * ratio).toFixed(2)})`;
    ctx.lineWidth = 2;
    const n = Math.floor(10 * ratio);
    for (let i = 0; i < n; i++) {
      const seed = (i * 137 + Math.floor(game.raceTime * 24) * 31) % 97;
      const edge = seed % 4;
      const t = (seed * 7) % 100 / 100;
      let x1;
      let y1;
      let x2;
      let y2;
      const len = 40 + ratio * 60;
      if (edge === 0) { x1 = t * W; y1 = -4; x2 = x1; y2 = len; }
      else if (edge === 1) { x1 = t * W; y1 = H + 4; x2 = x1; y2 = H - len; }
      else if (edge === 2) { x1 = -4; y1 = t * H; x2 = len; y2 = y1; }
      else { x1 = W + 4; y1 = t * H; x2 = W - len; y2 = y1; }
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  hudPanel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(8,14,10,0.72)';
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawHud(game, ctx) {
    const p = game.player;
    // Top-left: lap counter.
    this.hudPanel(ctx, 16, 14, 190, 64);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('LAP', 30, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(`${Math.min(p.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 78, 46);

    // Top-centre: race time + best lap.
    this.hudPanel(ctx, W / 2 - 150, 14, 300, 64);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('TIME', W / 2, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText(fmtTime(game.raceTime), W / 2, 64);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#bfe3ff';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText(`BEST ${fmtTime(p.bestLapTime)}`, W / 2 + 140, 36);

    // Top-right: position + live standings.
    this.hudPanel(ctx, W - 216, 14, 200, 64);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('POSITION', W - 202, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(`${p.position}/4`, W - 118, 46);

    // Bottom-left: big speed readout.
    this.hudPanel(ctx, 16, H - 92, 240, 78);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(kmh(p.speed)), 32, H - 36);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillText('km/h', 132, H - 36);
    const ratio = Math.min(1, Math.abs(p.speed) / 520);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(32, H - 26, 208, 8);
    ctx.fillStyle = ratio > 0.85 ? '#ff5a3c' : '#ffd94d';
    ctx.fillRect(32, H - 26, 208 * ratio, 8);

    // Bottom-right: minimap with live dots.
    const mw = 230;
    const mh = 132;
    const mx = W - mw - 16;
    const my = H - mh - 14;
    this.hudPanel(ctx, mx, my, mw, mh);
    const b = game.track.bounds;
    const sc = Math.min((mw - 24) / b.w, (mh - 24) / b.h);
    const ox = mx + (mw - b.w * sc) / 2;
    const oy = my + (mh - b.h * sc) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(mx, my, mw, mh);
    ctx.clip();
    ctx.strokeStyle = '#9aa0a8';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const pts = game.track.points;
    ctx.moveTo(ox + (pts[0][0] - b.minX) * sc, oy + (pts[0][1] - b.minY) * sc);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(ox + (pts[i][0] - b.minX) * sc, oy + (pts[i][1] - b.minY) * sc);
    }
    ctx.closePath();
    ctx.stroke();
    for (const car of game.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + (car.x - b.minX) * sc, oy + (car.y - b.minY) * sc, car === p ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (car === p) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();

    // Live standings list, right side under the position panel.
    const order = game.standings;
    this.hudPanel(ctx, W - 216, 90, 200, 30 + order.length * 24);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText('STANDINGS', W - 202, 112);
    order.forEach((car, i) => {
      const y = 132 + i * 24;
      ctx.fillStyle = car.color;
      ctx.fillRect(W - 202, y - 9, 12, 12);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px Arial, sans-serif';
      ctx.fillText(`${i + 1}. ${car.driver.name}`, W - 184, y + 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#cfe8ff';
      ctx.fillText(car.finished ? fmtTime(car.finishTime) : `LAP ${Math.min(car.lap, TOTAL_LAPS)}`, W - 30, y + 2);
      ctx.textAlign = 'left';
    });

    if (game.sound.muted) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = 'bold 13px Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('MUTED (M)', W - 20, H - 160);
    }
  }

  drawTitle(game, ctx) {
    // Slim HUD strip on top so the cover shows lap / speed / position at a glance.
    this.hudPanel(ctx, 16, 14, 190, 64);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LAP', 30, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText('1/3', 78, 46);
    this.hudPanel(ctx, W - 216, 14, 200, 64);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('SPEED', W - 202, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText('0 km/h', W - 118, 46);

    // Title card.
    ctx.fillStyle = 'rgba(8,14,10,0.78)';
    roundRect(ctx, W / 2 - 360, 150, 720, 312, 16);
    ctx.fill();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.fillText('SUNSET RIDGE', W / 2, 216);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.fillText('GRAND PRIX', W / 2, 276);
    ctx.fillStyle = '#cfe8ff';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('3 laps · 4 drivers · one golden-hour circuit', W / 2, 318);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText('Arrow keys / WASD to drive · P pause · M mute', W / 2, 356);
    ctx.fillStyle = '#9fb8a8';
    ctx.font = '16px Arial, sans-serif';
    ctx.fillText('Brake early for the hairpin. The grass is slow. The wall is slower.', W / 2, 384);

    // Car colour picker (mouse).
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText('PICK YOUR CAR', W / 2, 408);
    game.uiHotspots = [];
    const colors = ['#e8442e', '#2e7de8', '#f2b705', '#19b8a6'];
    colors.forEach((c, i) => {
      const x = W / 2 - 108 + i * 72;
      const y = 428;
      ctx.fillStyle = c;
      roundRect(ctx, x - 26, y - 13, 52, 26, 7);
      ctx.fill();
      if (game.selectedColor === i) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      game.uiHotspots.push({ kind: 'color', index: i, x: x - 26, y: y - 13, w: 52, h: 26 });
    });

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial, sans-serif';
    const blink = Math.floor(game.titleTime * 2) % 2 === 0;
    if (blink) ctx.fillText('CLICK OR PRESS ENTER TO RACE', W / 2, 500);
    ctx.fillStyle = '#9fb8a8';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillText('An original top-down racer — no photos, no borrowed art, no network.', W / 2, 660);
  }

  drawCountdown(game, ctx) {
    const n = Math.ceil(game.countdownT);
    const label = game.countdownT <= 0 ? 'GO!' : String(n);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.font = 'bold 150px Arial, sans-serif';
    ctx.fillText(label, W / 2 + 4, H / 2 + 58);
    ctx.fillStyle = game.countdownT <= 0 ? '#7CFC66' : '#ffd94d';
    ctx.fillText(label, W / 2, H / 2 + 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('Hold UP to launch — don\'t jump the lights', W / 2, H / 2 + 110);
  }

  drawPaused(game, ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px Arial, sans-serif';
    ctx.fillText('PAUSED', W / 2, H / 2 - 10);
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('Press P or click to keep racing · R restarts the race', W / 2, H / 2 + 34);
  }

  drawMessage(game, ctx) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, game.messageT);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillText(game.message, W / 2 + 3, 168);
    ctx.fillStyle = '#ffd94d';
    ctx.fillText(game.message, W / 2, 165);
    ctx.restore();
  }

  drawFinish(game, ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, W, H);
    const results = game.results;
    const panelH = 150 + results.length * 40;
    ctx.fillStyle = 'rgba(8,14,10,0.88)';
    roundRect(ctx, W / 2 - 330, 120, 660, panelH, 16);
    ctx.fill();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    const p = game.player;
    ctx.fillStyle = p.position === 1 ? '#ffd94d' : '#ffffff';
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillText(p.position === 1 ? 'YOU WIN!' : `FINISH — P${p.position}`, W / 2, 178);
    ctx.fillStyle = '#cfe8ff';
    ctx.font = '19px Arial, sans-serif';
    ctx.fillText(`Race time ${fmtTime(game.raceTime)}  ·  Best lap ${fmtTime(p.bestLapTime)}`, W / 2, 212);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('POS', W / 2 - 290, 252);
    ctx.fillText('DRIVER', W / 2 - 220, 252);
    ctx.textAlign = 'right';
    ctx.fillText('BEST LAP', W / 2 + 190, 252);
    ctx.fillText('TOTAL', W / 2 + 290, 252);
    results.forEach((car, i) => {
      const y = 288 + i * 40;
      ctx.textAlign = 'left';
      ctx.fillStyle = i === 0 ? '#ffd94d' : '#ffffff';
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.fillText(`${i + 1}`, W / 2 - 290, y);
      ctx.fillStyle = car.color;
      ctx.fillRect(W / 2 - 250, y - 15, 18, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(car.driver.name + (car === p ? '  (YOU)' : ''), W / 2 - 220, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#cfe8ff';
      ctx.font = '19px Arial, sans-serif';
      ctx.fillText(fmtTime(car.bestLapTime), W / 2 + 190, y);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(car.finished ? fmtTime(car.finishTime) : fmtTime(game.raceTime), W / 2 + 290, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Arial, sans-serif';
    const blink = Math.floor(game.finishTime * 2) % 2 === 0;
    if (blink) ctx.fillText('Press R or click to race again', W / 2, 120 + panelH + 34);
    game.uiHotspots = [{ kind: 'again', x: W / 2 - 330, y: 120, w: 660, h: panelH }];
  }
}
