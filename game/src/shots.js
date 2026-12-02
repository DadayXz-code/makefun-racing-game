// shots.js — deterministic screenshot modes, driven by ?shot= in the URL.
// The screenshots are real renders of the game code: each mode just puts the
// same game into a chosen state (title, launch, mid-race, finish) with fixed
// numbers, so every render of the same mode looks the same.

import { TOTAL_LAPS } from './cars.js';

export function applyShot(game, search) {
  const shot = search.get('shot');
  if (!shot) return;
  const L = game.track.length;

  if (shot === 'title') {
    game.state = 'title';
    game.titleTime = 1.2;
    return;
  }

  if (shot === 'start') {
    // The launch: lights counting down, cars bunched on the grid.
    game.startRace();
    game.state = 'countdown';
    game.countdownT = 3.0;
    game.lastTick = 3;
    game.raceTime = 0;
    game.updateCamera(1);
    return;
  }

  if (shot === 'race') {
    // Mid-race, lap 2: the player is hunting the leader through the hairpin.
    // The player auto-drives in this mode, so it stays on the racing line.
    game.startRace();
    game.state = 'race';
    game.autoDrive = true;
    game.raceTime = 96.4;
    game.cars[1].bestLapTime = 46.12;
    game.cars[0].bestLapTime = 47.82;
    game.cars[2].bestLapTime = 48.05;
    game.cars[3].bestLapTime = 49.31;
    // Leader just ahead, player close behind, the other two further back.
    game.placeCarAtS(game.cars[1], 1.62 * L, -24, 430);
    game.placeCarAtS(game.cars[0], 1.585 * L, 26, 445);
    game.placeCarAtS(game.cars[2], 1.47 * L, -28, 415);
    game.placeCarAtS(game.cars[3], 1.31 * L, 24, 405);
    for (const c of game.cars) c.lapStartTime = 48.6;
    game.standings = game.cars.slice().sort((a, b) => b.s - a.s);
    game.standings.forEach((c, i) => {
      c.position = i + 1;
    });
    game.camera.x = game.player.x;
    game.camera.y = game.player.y;
    game.camera.scale = 0.8;
    game.camera.mode = 'follow';
    return;
  }

  if (shot === 'finish') {
    // The chequered flag: the player wins by a nose, results table up.
    game.startRace();
    game.raceTime = 148.32;
    game.finishTime = 148.32;
    game.player.bestLapTime = 46.9;
    game.player.lastLapTime = 47.1;
    game.player.lap = TOTAL_LAPS;
    game.player.finished = true;
    game.player.finishTime = 148.32;
    game.cars[1].bestLapTime = 46.12;
    game.cars[1].lap = TOTAL_LAPS;
    game.cars[1].finished = true;
    game.cars[1].finishTime = 148.97;
    game.cars[2].bestLapTime = 48.05;
    game.cars[2].lap = TOTAL_LAPS;
    game.cars[2].finished = false;
    game.cars[2].finishTime = null;
    game.cars[3].bestLapTime = 49.31;
    game.cars[3].lap = TOTAL_LAPS - 1;
    game.cars[3].finished = false;
    game.cars[3].finishTime = null;
    game.placeCarAtS(game.cars[0], 0.06 * L, 0, 0);
    game.placeCarAtS(game.cars[1], 0.045 * L, -26, 0);
    game.placeCarAtS(game.cars[2], 2.94 * L, 24, 380);
    game.placeCarAtS(game.cars[3], 2.71 * L, -24, 360);
    // placeCarAtS derives the lap from distance; the results table needs the
    // real race laps, so set them back after placing the cars.
    game.player.lap = TOTAL_LAPS;
    game.cars[1].lap = TOTAL_LAPS;
    game.cars[2].lap = TOTAL_LAPS;
    game.cars[3].lap = TOTAL_LAPS - 1;
    game.player.speed = 0;
    game.cars[1].speed = 0;
    game.results = [game.cars[0], game.cars[1], game.cars[2], game.cars[3]];
    game.standings = game.results.slice();
    game.standings.forEach((c, i) => {
      c.position = i + 1;
    });
    game.state = 'finished';
    game.camera.x = game.player.x;
    game.camera.y = game.player.y;
    game.camera.scale = 0.8;
    game.camera.mode = 'follow';
  }
}
