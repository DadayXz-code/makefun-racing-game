// cars.js — car physics, the starting grid, AI drivers and car-to-car collisions.
// One arcade model for player and AI alike: heading + forward speed + a lateral
// slip term that gives the drift feel. The track keeps cars honest: grass drags,
// the wall beyond the verge bounces you back and costs speed.

import { nearestOnTrack, pointAt, HALF_WIDTH } from './track.js';

export const TOTAL_LAPS = 3;
export const MAX_SPEED = 520; // px/s, about 260 km/h on the HUD
export const CAR_LENGTH = 36;
export const CAR_WIDTH = 19;

export const DRIVERS = [
  { name: 'YOU', color: '#e8442e', dark: '#8f1d10', isPlayer: true, skill: 1.0 },
  { name: 'NOVA', color: '#2e7de8', dark: '#144a94', isPlayer: false, skill: 0.97 },
  { name: 'ORIN', color: '#f2b705', dark: '#8a6700', isPlayer: false, skill: 0.94 },
  { name: 'KESS', color: '#19b8a6', dark: '#0a6b60', isPlayer: false, skill: 0.91 },
];

export class Car {
  constructor(driver, track, gridSlot) {
    this.driver = driver;
    this.color = driver.color;
    this.dark = driver.dark;
    this.isPlayer = driver.isPlayer;
    this.skill = driver.skill;
    // Grid slots sit just behind the start line, staggered left/right.
    const behind = 34 + gridSlot * 44;
    const lateral = gridSlot % 2 === 0 ? -30 : 30;
    const start = pointAt(track, -behind);
    const nx = Math.cos(start.angle + Math.PI / 2);
    const ny = Math.sin(start.angle + Math.PI / 2);
    this.x = start.x + nx * lateral;
    this.y = start.y + ny * lateral;
    this.angle = start.angle;
    this.speed = 0;
    this.slip = 0;
    this.s = -behind; // unwrapped distance along the loop
    this.lap = 1;
    this.nextCheckpoint = 0; // index into CHECKPOINTS below
    this.lapStartTime = 0;
    this.lastLapTime = null;
    this.bestLapTime = null;
    this.finished = false;
    this.finishTime = null;
    this.position = gridSlot + 1;
    this.offTrack = false;
    this.scraping = false;
    this.drifting = false;
    this.steerVisual = 0;
    this.aiTarget = 0;
  }
}

const CHECKPOINTS = [0.25, 0.5, 0.75, 1.0];

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

// Advance lap/checkpoint bookkeeping from the car's unwrapped distance s.
export function updateLapProgress(car, track, raceTime, onLap, onFinish) {
  const L = track.length;
  const lapStart = (car.lap - 1) * L;
  const inLap = car.s - lapStart;
  const cp = CHECKPOINTS[car.nextCheckpoint];
  if (cp !== undefined && inLap >= cp * L) {
    if (car.nextCheckpoint === 3) {
      // Crossed the start line with every checkpoint visited: a lap counts.
      const lapTime = raceTime - car.lapStartTime;
      car.lastLapTime = lapTime;
      if (car.bestLapTime === null || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
      car.lapStartTime = raceTime;
      if (car.lap >= TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = raceTime;
        if (onFinish) onFinish(car);
      } else {
        car.lap += 1;
        car.nextCheckpoint = 0;
        if (onLap) onLap(car);
      }
    } else {
      car.nextCheckpoint += 1;
    }
  }
}

// Shared arcade step. input: { throttle: 0..1, brake: 0..1, steer: -1..1 }.
export function stepCar(car, track, input, dt) {
  const accel = 400;
  const brakeForce = 780;
  const reverseMax = 130;
  if (input.throttle > 0) car.speed += accel * input.throttle * dt;
  if (input.brake > 0) {
    if (car.speed > 8) car.speed -= brakeForce * input.brake * dt;
    else car.speed -= accel * 0.55 * input.brake * dt; // reverse
  }
  // Rolling drag, plus heavy drag on the grass.
  const near = nearestOnTrack(track, car.x, car.y);
  car.offTrack = near.dist > HALF_WIDTH - 6;
  const grass = car.offTrack;
  const drag = grass ? 1.15 : 0.22;
  car.speed -= car.speed * drag * dt;
  if (car.speed < -reverseMax) car.speed = -reverseMax;
  const cap = grass ? 195 : MAX_SPEED;
  if (car.speed > cap) car.speed = cap;

  // Steering: sharper at low speed, and a lateral slip term for drift feel.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 240);
  const steerRate = 2.7 * (0.45 + 0.55 * (1 - speedFactor * 0.55));
  const dir = car.speed >= 0 ? 1 : -1;
  car.angle += input.steer * steerRate * speedFactor * dir * dt;
  car.steerVisual += (input.steer - car.steerVisual) * Math.min(1, dt * 10);

  const hardTurn = Math.abs(input.steer) > 0.75 && Math.abs(car.speed) > 300;
  car.drifting = hardTurn || (grass && Math.abs(car.speed) > 220);
  const targetSlip = hardTurn ? input.steer * 90 : 0;
  car.slip += (targetSlip - car.slip) * Math.min(1, dt * 6);

  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const px = -fy;
  const py = fx;
  car.x += (fx * car.speed + px * car.slip) * dt;
  car.y += (fy * car.speed + py * car.slip) * dt;

  // Track edge: beyond the verge the wall pushes the car back, bends its heading
  // back toward the racing line so it slides along the wall instead of grinding
  // into it, and costs speed.
  const after = nearestOnTrack(track, car.x, car.y);
  car.scraping = false;
  if (after.dist > HALF_WIDTH + 34) {
    const p = pointAt(track, after.along);
    const dx = car.x - p.x;
    const dy = car.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const push = HALF_WIDTH + 34;
    car.x = p.x + (dx / d) * push;
    car.y = p.y + (dy / d) * push;
    car.angle += wrapAngle(p.angle - car.angle) * 0.4;
    car.speed *= 0.8;
    car.slip *= 0.4;
    car.scraping = true;
  }

  // Unwrapped progress along the loop, from the nearest sample index.
  const N = track.points.length;
  const idx = after.index;
  const prevIdx = car._prevIndex === undefined ? idx : car._prevIndex;
  let delta = idx - prevIdx;
  if (delta < -N / 2) delta += N;
  if (delta > N / 2) delta -= N;
  car._prevIndex = idx;
  const segLen = track.length / N;
  car.s += delta * segLen;
}

// AI driver: chase a point ahead on the racing line, brake for curvature,
// rubber-band gently toward the player so the field stays close.
export function aiInput(car, track, playerS, dt) {
  const lookAhead = 110 + Math.abs(car.speed) * 0.32;
  const target = pointAt(track, car.s + lookAhead);
  car.aiTarget = car.s + lookAhead;
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  let steer = wrapAngle(desired - car.angle) / 0.55;
  steer = Math.max(-1, Math.min(1, steer));

  const ahead = pointAt(track, car.s + 150);
  const bend = Math.abs(ahead.curvature);
  let targetSpeed = MAX_SPEED * car.skill * (1 - Math.min(0.42, bend * 1.15));
  // Rubber band: a car far behind the player gains a little, one far ahead loses a little.
  const gap = playerS - car.s;
  if (gap > 320) targetSpeed *= 1.07;
  else if (gap < -420) targetSpeed *= 0.94;
  const near = nearestOnTrack(track, car.x, car.y);
  if (near.dist > HALF_WIDTH - 18) targetSpeed *= 0.82;

  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 26 ? 1 : 0;
  return { throttle, brake, steer };
}

// Simple circle push-apart so cars cannot drive through each other.
export function resolveCarCollisions(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 34;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg * 0.96;
        b.speed = avg * 0.96;
      }
    }
  }
}

// Rank key: finished cars by finish time, the rest by distance covered.
export function rankCars(cars) {
  const key = (c) =>
    c.finished ? 1e9 - (c.finishTime || 0) : c.s;
  return [...cars].sort((a, b) => key(b) - key(a));
}

export function kmh(speed) {
  return Math.round(Math.abs(speed) * 0.5);
}
