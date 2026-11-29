// The player inside exported games: three.js and the Game Studio runtime in one script.
import * as THREE from "three";
import { startGame } from "./gameruntime.js";
window.JS3DGame = { start: (el, game, opts) => startGame(THREE, el, game, opts || {}), THREE };
