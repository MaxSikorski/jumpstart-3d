// Rebuild the player with node tools/gameplayer-build.mjs.
// The player inside exported games: three.js and the Game Studio runtime in one script.
import * as THREE from "three";
import { startGame } from "./gameruntime.js";
import { cleanGame } from "./gameguard.js"; // jumpstart-3d: validate exported game data before play
window.JS3DGame = { start: (el, game, opts) => startGame(THREE, el, cleanGame(game), opts || {}), THREE };
