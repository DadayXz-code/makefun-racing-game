// game.js — the Sunset Ridge Grand Prix itself: state machine, main loop, input,
// camera, skid marks, particles and the race rules (3 laps, 4 drivers, checkpoints).
// All drawing lives in render.js, all sound in audio.js, physics in cars.js.

import { buildTrack, mulberry32, nearestOnTrack, pointAt, HALF_WIDTH } from './track.js';
import { Car, DRIVERS, TOTAL_LAPS, aiInput, rankCars, resolveCarCollisions, stepCar, updateLapProgress } from './cars.js';
import { Renderer } from './render.js';
import { SoundEngine } from './audio.js';

export const CAR_COLORS = ['#e8442e', '#2e7de8', '#f2b705', '#19b8a6'];
export const CAR_DARKS = ['#8f1d10', '#144a94', '#8a6700', '#0a6b60'];

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.track = buildTrack();
    this.renderer = new Renderer(canvas);
    this.sound = new SoundEngine();
    this.state = 'title';
    this.titleTime = 0;
    this.finishTime = 0;
    this.raceTime = 0;
    this.countdownT = 3;
    this.lastTick = 3;
    this.message = '';
    this.messageT = 0;
    this.selectedColor = 0;
    this.autoDrive = false; // screenshot / demo mode: the player drives itself
    this.uiHotspots = [];
    this.keys = {};
    this.camera = this.overviewCamera();
    this.skidMarks = [];
    this.particles = [];
    this.decorations = this.buildDecorations();
    this.standings = [];
    this.results = [];
    this._last = 0;
    this._raf = 0;
    this.resetRace();
    this.state = 'title';
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
    canvas.addEventListener('mousedown', (e) => this.onClick(e));
  }

  overviewCamera() {
    const b = this.track.bounds;
    const scale = Math.min(1150 / b.w, 560 / b.h, 0.62);
    return { x: b.minX + b.w / 2, y: b.minY + b.h / 2, scale, mode: 'overview' };
  }

  buildDecorations() {
    const rng = mulberry32(20261203);
    const trees = [];
    const grassDots = [];
    const b = this.track.bounds;
    let guard = 0;
    while (trees.length < 90 && guard++ < 4000) {
      const x = b.minX - 120 + rng() * (b.w + 240);
      const y = b.minY - 120 + rng() * (b.h + 240);
      if (nearestOnTrack(this.track, x, y).dist < HALF_WIDTH + 70) continue;
      trees.push([x, y, 12 + rng() * 16]);
    }
    for (let i = 0; i < 500; i++) {
      grassDots.push([
        b.minX - 200 + rng() * (b.w + 400),
        b.minY - 200 + rng() * (b.h + 400),
      ]);
    }
    // Tyre stacks guard the outside of the hairpin and the fast sweep.
    const tires = [];
    for (const s of [0.16, 0.17, 0.18, 0.42, 0.43, 0.44, 0.68, 0.69]) {
      const p = pointAt(this.track, s * this.track.length);
      const nx = Math.cos(p.angle + Math.PI / 2);
      const ny = Math.sin(p.angle + Math.PI / 2);
      tires.push([p.x + nx * (HALF_WIDTH + 46), p.y + ny * (HALF_WIDTH + 46)]);
    }
    const start = pointAt(this.track, 40);
    const sx = Math.cos(start.angle + Math.PI / 2);
    const sy = Math.sin(start.angle + Math.PI / 2);
    // Grandstand aligned with the start straight, well clear of the verge.
    const stand = {
      x: start.x + sx * (HALF_WIDTH + 175),
      y: start.y + sy * (HALF_WIDTH + 175),
      w: 190,
      h: 52,
      angle: start.angle,
    };
    return { trees, grassDots, tires, stand };
  }

  resetRace() {
    // The player's colour comes from the title-screen picker.
    DRIVERS[0].color = CAR_COLORS[this.selectedColor];
    DRIVERS[0].dark = CAR_DARKS[this.selectedColor];
    this.cars = DRIVERS.map((d, i) => new Car(d, this.track, i));
    this.player = this.cars[0];
    this.autoDrive = false;
    this.raceTime = 0;
    this.countdownT = 3;
    this.lastTick = 3;
    this.message = '';
    this.messageT = 0;
    this.skidMarks = [];
    this.particles = [];
    this.results = [];
    this.finishTime = 0;
    this.standings = rankCars(this.cars);
    this.cars.forEach((c, i) => {
      c.position = i + 1;
    });
    this.camera = this.overviewCamera();
  }

  startRace() {
    this.resetRace();
    this.state = 'countdown';
    this.sound.unlock();
    this.sound.click();
  }

  // Put a car at arc distance s (used by the screenshot modes).
  placeCarAtS(car, s, lateral = 0, speed = 0) {
    const p = pointAt(this.track, s);
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    car.x = p.x + nx * lateral;
    car.y = p.y + ny * lateral;
    car.angle = p.angle;
    car.speed = speed;
    car.s = s;
    car._prevIndex = nearestOnTrack(this.track, car.x, car.y).index;
    const L = this.track.length;
    car.lap = Math.min(TOTAL_LAPS, Math.floor(s / L) + 1);
    const inLap = s - (car.lap - 1) * L;
    car.nextCheckpoint = [0.25, 0.5, 0.75].filter((cp) => inLap >= cp * L).length;
    if (car.nextCheckpoint === 3) car.nextCheckpoint = 3;
  }

  onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys[e.code] = true;
    this.sound.unlock();
    if (e.code === 'Enter' || e.code === 'Space') {
      if (this.state === 'title') this.startRace();
      else if (this.state === 'finished') this.startRace();
      else if (this.state === 'paused') this.state = 'race';
    }
    if (e.code === 'KeyP') {
      if (this.state === 'race') this.state = 'paused';
      else if (this.state === 'paused') this.state = 'race';
    }
    if (e.code === 'KeyR') {
      if (this.state !== 'title') this.startRace();
    }
    if (e.code === 'KeyM') this.sound.toggleMute();
  }

  onClick(e) {
    this.sound.unlock();
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1280;
    const y = ((e.clientY - rect.top) / rect.height) * 720;
    if (this.state === 'title') {
      for (const h of this.uiHotspots) {
        if (h.kind === 'color' && x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
          this.selectedColor = h.index;
          this.sound.click();
          return;
        }
      }
      this.startRace();
      return;
    }
    if (this.state === 'paused') {
      this.state = 'race';
      return;
    }
    if (this.state === 'finished') {
      this.startRace();
    }
  }

  playerInput() {
    if (this.autoDrive) {
      return { throttle: 1, brake: 0, steer: this.autopilotSteer() };
    }
    const k = this.keys;
    return {
      throttle: k.ArrowUp || k.KeyW ? 1 : 0,
      brake: k.ArrowDown || k.KeyS ? 1 : 0,
      steer: (k.ArrowLeft || k.KeyA ? -1 : 0) + (k.ArrowRight || k.KeyD ? 1 : 0),
    };
  }

  // Steering hint from the same AI brain that drives the rivals: -1..1.
  // Exposed for automated play-testing (window.__game.autopilotSteer()).
  autopilotSteer() {
    return aiInput(this.player, this.track, this.player.s, 0.016).steer;
  }

  showMessage(text, seconds = 1.8) {
    this.message = text;
    this.messageT = seconds;
  }

  update(dt) {
    if (this.state === 'title') {
      this.titleTime += dt;
      this.camera = this.overviewCamera();
      return;
    }
    if (this.state === 'paused') return;

    if (this.state === 'countdown') {
      this.countdownT -= dt;
      const n = Math.ceil(this.countdownT);
      if (this.countdownT > 0 && n !== this.lastTick) {
        this.lastTick = n;
        this.sound.countdownTick(false);
      }
      if (this.countdownT <= 0) {
        this.state = 'race';
        this.sound.countdownTick(true);
        this.showMessage('GO!', 0.9);
        for (const c of this.cars) c.lapStartTime = 0;
      }
      this.updateCamera(dt);
      return;
    }

    if (this.state === 'race' || this.state === 'finished') {
      if (this.state === 'race') this.raceTime += dt;
      const input = this.playerInput();
      for (const car of this.cars) {
        const before = { x: car.x, y: car.y };
        if (car.finished) {
          // A finished car rolls gently to a stop instead of racing on.
          stepCar(car, this.track, { throttle: 0, brake: car.speed > 60 ? 0.6 : 0, steer: 0 }, dt);
        } else if (car.isPlayer && this.state === 'race') {
          stepCar(car, this.track, input, dt);
        } else if (!car.isPlayer) {
          stepCar(car, this.track, aiInput(car, this.track, this.player.s, dt), dt);
        }
        if (!car.finished && this.state === 'race') {
          updateLapProgress(
            car,
            this.track,
            this.raceTime,
            (c) => {
              if (c.isPlayer) {
                this.showMessage(c.lap === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${c.lap}`);
                this.sound.lapChime();
              }
            },
            (c) => {
              if (c.isPlayer) {
                this.state = 'finished';
                this.finishTime = this.raceTime;
                this.results = rankCars(this.cars);
                this.sound.fanfare();
                this.showMessage('', 0);
              }
            },
          );
        }
        if (this.state !== 'race') break;
        this.recordSkidsAndDust(car, before, dt);
        if (car.scraping) this.sound.scrape();
      }
      resolveCarCollisions(this.cars);
      this.standings = rankCars(this.cars);
      this.standings.forEach((c, i) => {
        c.position = i + 1;
      });
      if (this.messageT > 0) this.messageT -= dt;
      const ratio = Math.min(1, Math.abs(this.player.speed) / 520);
      const slip = this.player.drifting ? 1 : this.player.offTrack ? 0.4 : 0;
      this.sound.update(ratio, input.throttle, slip);
      this.updateParticles(dt);
      this.updateCamera(dt);
    }
  }

  recordSkidsAndDust(car, before, dt) {
    const moved = Math.hypot(car.x - before.x, car.y - before.y);
    if (moved < 1) return;
    if (car.drifting) {
      const bx = Math.cos(car.angle);
      const by = Math.sin(car.angle);
      const rx = -bx;
      const ry = -by;
      for (const side of [-1, 1]) {
        const px = -Math.sin(car.angle) * side * 9;
        const py = Math.cos(car.angle) * side * 9;
        this.skidMarks.push({
          x1: before.x + rx * 14 + px,
          y1: before.y + ry * 14 + py,
          x2: car.x + rx * 14 + px,
          y2: car.y + ry * 14 + py,
          alpha: 0.55,
        });
      }
      if (this.skidMarks.length > 500) this.skidMarks.splice(0, this.skidMarks.length - 500);
    }
    if (car.offTrack && Math.abs(car.speed) > 120 && Math.random() < 0.6) {
      this.particles.push({
        x: car.x + (Math.random() - 0.5) * 20,
        y: car.y + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 30,
        vy: (Math.random() - 0.5) * 30,
        life: 0.7,
        maxLife: 0.7,
        size: 7,
        color: 'rgba(206,186,138,A)',
      });
    }
    if (car.scraping && Math.random() < 0.7) {
      this.particles.push({
        x: car.x + (Math.random() - 0.5) * 24,
        y: car.y + (Math.random() - 0.5) * 24,
        vx: (Math.random() - 0.5) * 120,
        vy: (Math.random() - 0.5) * 120,
        life: 0.35,
        maxLife: 0.35,
        size: 3,
        color: 'rgba(255,200,80,A)',
      });
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const m of this.skidMarks) m.alpha -= dt * 0.05;
    this.skidMarks = this.skidMarks.filter((m) => m.alpha > 0.05);
  }

  updateCamera(dt) {
    const p = this.player;
    const speedRatio = Math.min(1, Math.abs(p.speed) / 520);
    const targetScale = 0.82 - speedRatio * 0.14;
    const lead = 90 + speedRatio * 60;
    const tx = p.x + Math.cos(p.angle) * lead;
    const ty = p.y + Math.sin(p.angle) * lead;
    const k = Math.min(1, dt * 4.5);
    this.camera.x += (tx - this.camera.x) * k;
    this.camera.y += (ty - this.camera.y) * k;
    this.camera.scale += (targetScale - this.camera.scale) * Math.min(1, dt * 2);
    this.camera.mode = 'follow';
  }

  frame(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - this._last) / 1000 || 0.016));
    this._last = now;
    this.update(dt);
    this.renderer.draw(this);
  }

  start() {
    this._last = performance.now();
    const loop = (now) => {
      this.frame(now);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }
}
