// main.js — boot the game: build the Game, apply a screenshot mode when the
// URL asks for one (?shot=title|start|race|finish), then run the loop.

import { Game } from './game.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const game = new Game(canvas);

// Exposed for play-testing and screenshots: window.__game lets a test script
// read state, press keys and confirm laps actually advance.
window.__game = game;

applyShot(game, new URLSearchParams(window.location.search));
game.start();
