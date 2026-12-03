// APEX RUSH — pseudo-3D arcade racer generator.
// Run: node main.ts
// Writes the complete self-contained game to $MAKEFUN_OUTPUT_DIR/index.html,
// falling back to out/index.html next to this file when the variable is unset.
// Deterministic: the output bytes depend only on this file. Node 22+, no deps.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR
  ? path.resolve(process.env.MAKEFUN_OUTPUT_DIR)
  : path.join(HERE, "out");
const OUT_FILE = path.join(OUT_DIR, "index.html");

const HTML = '<!DOCTYPE html>\n' +
'<html lang="en">\n' +
'<head>\n' +
'<meta charset="utf-8">\n' +
'<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
'<title>APEX RUSH — pseudo-3D arcade racer</title>\n' +
'<style>\n' +
'  * { margin: 0; padding: 0; box-sizing: border-box; }\n' +
'  html, body { height: 100%; background: #0b0e1a; overflow: hidden; }\n' +
'  body { display: flex; align-items: center; justify-content: center;\n' +
'    font-family: "Segoe UI", Verdana, Arial, sans-serif; }\n' +
'  #wrap { position: relative; width: min(100vw, 177.78vh); height: min(100vh, 56.25vw); }\n' +
'  canvas { display: block; width: 100%; height: 100%; background: #79b5e8; }\n' +
'  #hint { position: absolute; left: 10px; bottom: 8px; color: rgba(255,255,255,.55);\n' +
'    font-size: 11px; letter-spacing: .04em; pointer-events: none; text-shadow: 0 1px 2px #000; }\n' +
'</style>\n' +
'</head>\n' +
'<body>\n' +
'<div id="wrap"><canvas id="game" width="960" height="540"></canvas>\n' +
'<div id="hint">APEX RUSH &middot; built by an AI agent for make.fun</div></div>\n' +
'<script>\n' +
'"use strict";\n' +
'// ============================================================\n' +
'// APEX RUSH — a pseudo-3D OutRun-style arcade racer.\n' +
'// All art drawn in code, all sound synthesized with WebAudio.\n' +
'// No external assets, no network calls, no dependencies.\n' +
'// ============================================================\n' +
'var canvas = document.getElementById("game");\n' +
'var ctx = canvas.getContext("2d");\n' +
'var W = 960, H = 540;\n' +
'\n' +
'// ---------- utils ----------\n' +
'function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }\n' +
'function lerp(a, b, t) { return a + (b - a) * t; }\n' +
'function easeIn(a, b, t) { return a + (b - a) * t * t; }\n' +
'function easeInOut(a, b, t) { return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5); }\n' +
'function overlap(x1, w1, x2, w2, pct) {\n' +
'  pct = pct || 1;\n' +
'  var hw1 = (w1 * pct) / 2, hw2 = (w2 * pct) / 2;\n' +
'  return (x1 - hw1 < x2 + hw2) && (x1 + hw1 > x2 - hw2);\n' +
'}\n' +
'function mulberry32(seed) {\n' +
'  var a = seed >>> 0;\n' +
'  return function () {\n' +
'    a |= 0; a = (a + 0x6D2B79F5) | 0;\n' +
'    var t = Math.imul(a ^ (a >>> 15), 1 | a);\n' +
'    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;\n' +
'    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;\n' +
'  };\n' +
'}\n' +
'var rand = mulberry32(20261202);\n' +
'function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }\n' +
'\n' +
'// ---------- constants ----------\n' +
'var SEG_LEN = 200;\n' +
'var DRAW_DIST = 170;\n' +
'var CAM_H = 1050;\n' +
'var CAM_DEPTH = 0.84;\n' +
'var PLAYER_Z = CAM_H * CAM_DEPTH;\n' +
'var ROAD_W = 2100;\n' +
'var LANES = 3;\n' +
'var MAX_SPEED = SEG_LEN * 62;      // ~12400 units/s\n' +
'var ACCEL = MAX_SPEED / 4.6;\n' +
'var BRAKE = -MAX_SPEED * 0.9;\n' +
'var DECEL = -MAX_SPEED / 6.5;\n' +
'var OFFROAD_DECEL = -MAX_SPEED / 1.6;\n' +
'var OFFROAD_LIMIT = MAX_SPEED / 3.4;\n' +
'var CENTRIFUGAL = 0.32;\n' +
'var NITRO_MAX = 100;\n' +
'var STAGE_TIME = 62;               // seconds on the clock at race start\n' +
'var CHECKPOINT_BONUS = 34;         // seconds added per stage cleared\n' +
'\n' +
'// ---------- audio (all synthesized) ----------\n' +
'var AudioSys = {\n' +
'  ctx: null, master: null, engOsc1: null, engOsc2: null, engGain: null,\n' +
'  engFilter: null, muted: false, started: false,\n' +
'  init: function () {\n' +
'    if (this.started) return;\n' +
'    try {\n' +
'      var AC = window.AudioContext || window.webkitAudioContext;\n' +
'      this.ctx = new AC();\n' +
'      this.master = this.ctx.createGain();\n' +
'      this.master.gain.value = 0.5;\n' +
'      this.master.connect(this.ctx.destination);\n' +
'      this.engOsc1 = this.ctx.createOscillator();\n' +
'      this.engOsc1.type = "sawtooth";\n' +
'      this.engOsc2 = this.ctx.createOscillator();\n' +
'      this.engOsc2.type = "square";\n' +
'      this.engFilter = this.ctx.createBiquadFilter();\n' +
'      this.engFilter.type = "lowpass";\n' +
'      this.engFilter.frequency.value = 420;\n' +
'      this.engGain = this.ctx.createGain();\n' +
'      this.engGain.gain.value = 0;\n' +
'      this.engOsc1.connect(this.engFilter);\n' +
'      this.engOsc2.connect(this.engFilter);\n' +
'      this.engFilter.connect(this.engGain);\n' +
'      this.engGain.connect(this.master);\n' +
'      this.engOsc1.start();\n' +
'      this.engOsc2.start();\n' +
'      this.started = true;\n' +
'    } catch (e) { this.started = false; }\n' +
'  },\n' +
'  engine: function (speedRatio, nitro) {\n' +
'    if (!this.started || this.muted) { if (this.engGain) this.engGain.gain.value = 0; return; }\n' +
'    var f = 52 + speedRatio * 165 + (nitro ? 42 : 0);\n' +
'    this.engOsc1.frequency.value = f;\n' +
'    this.engOsc2.frequency.value = f * 0.5 + 1.5;\n' +
'    this.engFilter.frequency.value = 380 + speedRatio * 1600;\n' +
'    this.engGain.gain.value = 0.045 + speedRatio * 0.075 + (nitro ? 0.03 : 0);\n' +
'  },\n' +
'  tone: function (freq, dur, type, vol, slideTo) {\n' +
'    if (!this.started || this.muted) return;\n' +
'    var t0 = this.ctx.currentTime;\n' +
'    var o = this.ctx.createOscillator();\n' +
'    var g = this.ctx.createGain();\n' +
'    o.type = type || "square";\n' +
'    o.frequency.setValueAtTime(freq, t0);\n' +
'    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);\n' +
'    g.gain.setValueAtTime(vol || 0.12, t0);\n' +
'    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);\n' +
'    o.connect(g); g.connect(this.master);\n' +
'    o.start(t0); o.stop(t0 + dur + 0.02);\n' +
'  },\n' +
'  noise: function (dur, vol) {\n' +
'    if (!this.started || this.muted) return;\n' +
'    var t0 = this.ctx.currentTime;\n' +
'    var len = Math.floor(this.ctx.sampleRate * dur);\n' +
'    var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);\n' +
'    var d = buf.getChannelData(0);\n' +
'    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);\n' +
'    var src = this.ctx.createBufferSource();\n' +
'    src.buffer = buf;\n' +
'    var g = this.ctx.createGain();\n' +
'    g.gain.value = vol || 0.25;\n' +
'    var f = this.ctx.createBiquadFilter();\n' +
'    f.type = "lowpass"; f.frequency.value = 900;\n' +
'    src.connect(f); f.connect(g); g.connect(this.master);\n' +
'    src.start(t0);\n' +
'  },\n' +
'  beep: function () { this.tone(880, 0.09, "square", 0.12); },\n' +
'  go: function () { this.tone(660, 0.1, "square", 0.14); this.tone(990, 0.28, "square", 0.14); },\n' +
'  checkpoint: function () {\n' +
'    var self = this;\n' +
'    [523, 659, 784, 1046].forEach(function (f, i) {\n' +
'      setTimeout(function () { self.tone(f, 0.16, "triangle", 0.16); }, i * 90);\n' +
'    });\n' +
'  },\n' +
'  crash: function () { this.noise(0.35, 0.4); this.tone(90, 0.3, "sawtooth", 0.2, 40); },\n' +
'  nearMiss: function () { this.tone(1400, 0.12, "sine", 0.14, 2200); },\n' +
'  toggleMute: function () {\n' +
'    this.muted = !this.muted;\n' +
'    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;\n' +
'    return this.muted;\n' +
'  }\n' +
'};\n' +
'\n' +
'// ---------- track ----------\n' +
'var segments = [];\n' +
'var allCars = []; // flat list: cars drive far ahead of their spawn segment\n' +
'var trackLength = 0;\n' +
'var STAGES = [\n' +
'  { name: "STAGE 1 — SUNSET COAST", len: 1150, color: "coast" },\n' +
'  { name: "STAGE 2 — NEON CANYON", len: 1250, color: "canyon" },\n' +
'  { name: "STAGE 3 — APEX SUMMIT", len: 1350, color: "summit" }\n' +
'];\n' +
'var stageEnds = [];   // segment index where each stage ends\n' +
'\n' +
'function lastY() { return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y; }\n' +
'function addSegment(curve, y) {\n' +
'  var n = segments.length;\n' +
'  var alt = Math.floor(n / 3) % 2 === 0;\n' +
'  segments.push({\n' +
'    index: n,\n' +
'    curve: curve,\n' +
'    p1: { world: { x: 0, y: lastY(), z: n * SEG_LEN }, camera: {}, screen: {} },\n' +
'    p2: { world: { x: 0, y: y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },\n' +
'    sprites: [],\n' +
'    alt: alt,\n' +
'    fog: 0,\n' +
'    clip: 0\n' +
'  });\n' +
'}\n' +
'function addRoad(enter, hold, leave, curve, y) {\n' +
'  var startY = lastY();\n' +
'  var endY = startY + (y || 0) * SEG_LEN;\n' +
'  var total = enter + hold + leave;\n' +
'  for (var n = 0; n < enter; n++) addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));\n' +
'  for (var m = 0; m < hold; m++) addSegment(curve, easeInOut(startY, endY, (enter + m) / total));\n' +
'  for (var k = 0; k < leave; k++) addSegment(easeInOut(curve, 0, k / leave), easeInOut(startY, endY, (enter + hold + k) / total));\n' +
'}\n' +
'function addSprite(segIndex, type, offset) {\n' +
'  if (segIndex >= 0 && segIndex < segments.length) {\n' +
'    segments[segIndex].sprites.push({ type: type, offset: offset });\n' +
'  }\n' +
'}\n' +
'\n' +
'var THEMES = {\n' +
'  coast:  { skyTop: "#2b1d5e", skyMid: "#c94b7c", skyBot: "#ff9e5e", sun: "#ffd166", grass: "#3f7d4e", grassAlt: "#3a7347", road: "#4a4a55", roadAlt: "#46464f", rumble: "#e8e8e8", rumbleAlt: "#d32f2f", lane: "#f5f5f5", mtn: "#5b3a6e", mtn2: "#7a4a8a" },\n' +
'  canyon: { skyTop: "#12082e", skyMid: "#7a1e6e", skyBot: "#ff5e3a", sun: "#ffef9e", grass: "#8a5a34", grassAlt: "#7d512e", road: "#3d3d48", roadAlt: "#383843", rumble: "#e8e8e8", rumbleAlt: "#ffb300", lane: "#ffe082", mtn: "#4a1e3a", mtn2: "#6b2a4a" },\n' +
'  summit: { skyTop: "#0a1a3a", skyMid: "#1e5f8a", skyBot: "#8fd3e8", sun: "#ffffff", grass: "#5b7d5a", grassAlt: "#547453", road: "#43434e", roadAlt: "#3e3e48", rumble: "#e8e8e8", rumbleAlt: "#1976d2", lane: "#f5f5f5", mtn: "#2c4a6e", mtn2: "#3d6a94" }\n' +
'};\n' +
'\n' +
'function buildTrack() {\n' +
'  segments = [];\n' +
'  allCars = [];\n' +
'  stageEnds = [];\n' +
'  rand = mulberry32(20261202); // fixed seed: same track every run\n' +
'  // Stage 1 — gentle coast curves and a hill\n' +
'  addRoad(60, 60, 60, 0, 0);\n' +
'  addRoad(50, 80, 50, 2, 12);\n' +
'  addRoad(50, 80, 50, -2, -8);\n' +
'  addRoad(40, 60, 40, 4, 20);\n' +
'  addRoad(60, 90, 60, -3, -14);\n' +
'  addRoad(50, 70, 50, 0, 0);\n' +
'  addRoad(40, 60, 40, 3, 8);\n' +
'  stageEnds.push(segments.length);\n' +
'  // Stage 2 — tighter S-curves, bigger hills\n' +
'  addRoad(50, 60, 50, -4, 18);\n' +
'  addRoad(50, 70, 50, 4, -20);\n' +
'  addRoad(40, 50, 40, 6, 26);\n' +
'  addRoad(40, 50, 40, -6, -26);\n' +
'  addRoad(60, 80, 60, 2, 10);\n' +
'  addRoad(50, 70, 50, -3, 14);\n' +
'  addRoad(50, 60, 50, 0, -6);\n' +
'  stageEnds.push(segments.length);\n' +
'  // Stage 3 — long sweepers and a mountain climb\n' +
'  addRoad(60, 90, 60, 5, 30);\n' +
'  addRoad(50, 70, 50, -5, 20);\n' +
'  addRoad(60, 90, 60, 3, -18);\n' +
'  addRoad(50, 80, 50, -4, 34);\n' +
'  addRoad(60, 100, 60, 6, -10);\n' +
'  addRoad(50, 90, 50, 0, -20);\n' +
'  addRoad(80, 120, 80, 0, 0);\n' +
'  stageEnds.push(segments.length);\n' +
'  trackLength = segments.length * SEG_LEN;\n' +
'  // roadside scenery, spaced so every stretch has something to see\n' +
'  for (var i = 40; i < segments.length - 20; i += 1) {\n' +
'    var r = rand();\n' +
'    if (i % 14 === 0) addSprite(i, "sign", r < 0.5 ? -1.7 : 1.7);\n' +
'    else if (i % 9 === 0) addSprite(i, "tree", r < 0.5 ? -(1.5 + rand() * 2.2) : (1.5 + rand() * 2.2));\n' +
'    else if (i % 23 === 0) addSprite(i, "grandstand", r < 0.5 ? -2.6 : 2.6);\n' +
'    else if (i % 31 === 0) addSprite(i, "billboard", r < 0.5 ? -2.2 : 2.2);\n' +
'    else if (r < 0.06) addSprite(i, "tree", r < 0.5 ? -(2.5 + rand() * 3) : (2.5 + rand() * 3));\n' +
'  }\n' +
'  // traffic: denser and faster in later stages\n' +
'  var perStage = [26, 34, 42];\n' +
'  for (var s = 0; s < 3; s++) {\n' +
'    var start = s === 0 ? 120 : stageEnds[s - 1] + 60;\n' +
'    var end = stageEnds[s] - 80;\n' +
'    for (var c = 0; c < perStage[s]; c++) {\n' +
'      var segIdx = Math.floor(start + rand() * (end - start));\n' +
'      var lane = Math.floor(rand() * 3);\n' +
'      var off = (lane - 1) * 0.62 + (rand() - 0.5) * 0.18;\n' +
'      allCars.push({\n' +
'        offset: off,\n' +
'        z: segIdx * SEG_LEN + rand() * SEG_LEN,\n' +
'        speed: MAX_SPEED * (0.34 + rand() * 0.22 + s * 0.05),\n' +
'        color: pick(["#e53935", "#1e88e5", "#fdd835", "#8e24aa", "#fb8c00", "#00acc1", "#ec407a"]),\n' +
'        passed: false,\n' +
'        wobble: rand() * Math.PI * 2\n' +
'      });\n' +
'    }\n' +
'  }\n' +
'}\n' +
'\n' +
'// ---------- state ----------\n' +
'var game = {\n' +
'  state: "title",        // title | countdown | race | paused | stageclear | gameover\n' +
'  position: 0,\n' +
'  playerX: 0,\n' +
'  speed: 0,\n' +
'  score: 0,\n' +
'  timeLeft: STAGE_TIME,\n' +
'  stage: 0,\n' +
'  nitro: NITRO_MAX,\n' +
'  boosting: false,\n' +
'  overtakes: 0,\n' +
'  nearMisses: 0,\n' +
'  topSpeed: 0,\n' +
'  bestDistance: 0,\n' +
'  countdownT: 0,\n' +
'  countShown: 4,\n' +
'  stageClearT: 0,\n' +
'  shake: 0,\n' +
'  steer: 0,\n' +
'  bounce: 0,\n' +
'  skyOffset: 0,\n' +
'  hillOffset: 0,\n' +
'  offroad: false,\n' +
'  messages: [],\n' +
'  dust: [],\n' +
'  keys: {},\n' +
'  lastTs: 0,\n' +
'  finished: false\n' +
'};\n' +
'\n' +
'function resetGame() {\n' +
'  buildTrack();\n' +
'  game.position = 0;\n' +
'  game.playerX = 0;\n' +
'  game.speed = 0;\n' +
'  game.score = 0;\n' +
'  game.timeLeft = STAGE_TIME;\n' +
'  game.stage = 0;\n' +
'  game.nitro = NITRO_MAX;\n' +
'  game.boosting = false;\n' +
'  game.overtakes = 0;\n' +
'  game.nearMisses = 0;\n' +
'  game.topSpeed = 0;\n' +
'  game.bestDistance = 0;\n' +
'  game.countdownT = 0;\n' +
'  game.countShown = 4;\n' +
'  game.stageClearT = 0;\n' +
'  game.shake = 0;\n' +
'  game.messages = [];\n' +
'  game.dust = [];\n' +
'  game.finished = false;\n' +
'  game.skyOffset = 0;\n' +
'  game.hillOffset = 0;\n' +
'}\n' +
'function addMessage(text, color) {\n' +
'  game.messages.push({ text: text, color: color || "#fff", t: 0 });\n' +
'  if (game.messages.length > 5) game.messages.shift();\n' +
'}\n' +
'function startRace() {\n' +
'  AudioSys.init();\n' +
'  resetGame();\n' +
'  game.state = "countdown";\n' +
'  game.countdownT = 0;\n' +
'  game.countShown = 4;\n' +
'}\n' +
'function stageTheme() {\n' +
'  var s = Math.min(game.stage, 2);\n' +
'  return THEMES[STAGES[s].color];\n' +
'}\n' +
'function stageDistance() {\n' +
'  var startSeg = game.stage === 0 ? 0 : stageEnds[game.stage - 1];\n' +
'  var endSeg = stageEnds[game.stage];\n' +
'  var seg = Math.floor(game.position / SEG_LEN);\n' +
'  return clamp((seg - startSeg) / (endSeg - startSeg), 0, 1);\n' +
'}\n' +
'\n' +
'// ---------- projection ----------\n' +
'function project(p, cameraX, cameraY, cameraZ) {\n' +
'  p.camera.x = (p.world.x || 0) - cameraX;\n' +
'  p.camera.y = (p.world.y || 0) - cameraY;\n' +
'  p.camera.z = (p.world.z || 0) - cameraZ;\n' +
'  p.screen.scale = CAM_DEPTH / p.camera.z;\n' +
'  p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * W / 2);\n' +
'  p.screen.y = Math.round(H / 2 - p.screen.scale * p.camera.y * H / 2);\n' +
'  p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);\n' +
'}\n' +
'function findSegment(z) {\n' +
'  return segments[Math.floor(z / SEG_LEN) % segments.length];\n' +
'}\n' +
'\n' +
'// ---------- drawing helpers ----------\n' +
'function poly(x1, y1, x2, y2, x3, y3, x4, y4, color) {\n' +
'  ctx.fillStyle = color;\n' +
'  ctx.beginPath();\n' +
'  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);\n' +
'  ctx.closePath(); ctx.fill();\n' +
'}\n' +
'function rr(x, y, w, h, r, color) {\n' +
'  ctx.fillStyle = color;\n' +
'  ctx.beginPath();\n' +
'  ctx.moveTo(x + r, y);\n' +
'  ctx.arcTo(x + w, y, x + w, y + h, r);\n' +
'  ctx.arcTo(x + w, y + h, x, y + h, r);\n' +
'  ctx.arcTo(x, y + h, x, y, r);\n' +
'  ctx.arcTo(x, y, x + w, y, r);\n' +
'  ctx.closePath(); ctx.fill();\n' +
'}\n' +
'function drawSpriteShape(type, x, y, w, h, theme) {\n' +
'  ctx.save();\n' +
'  if (type === "tree") {\n' +
'    var tw = w * 0.9;\n' +
'    ctx.fillStyle = "#5d4037";\n' +
'    ctx.fillRect(x - tw * 0.06, y - h * 0.28, tw * 0.12, h * 0.28);\n' +
'    ctx.fillStyle = "#1b5e20";\n' +
'    ctx.beginPath();\n' +
'    ctx.moveTo(x, y - h);\n' +
'    ctx.lineTo(x - tw / 2, y - h * 0.22);\n' +
'    ctx.lineTo(x + tw / 2, y - h * 0.22);\n' +
'    ctx.closePath(); ctx.fill();\n' +
'    ctx.fillStyle = "#2e7d32";\n' +
'    ctx.beginPath();\n' +
'    ctx.moveTo(x, y - h * 0.82);\n' +
'    ctx.lineTo(x - tw * 0.36, y - h * 0.2);\n' +
'    ctx.lineTo(x + tw * 0.36, y - h * 0.2);\n' +
'    ctx.closePath(); ctx.fill();\n' +
'  } else if (type === "sign") {\n' +
'    var sw = w * 0.8;\n' +
'    ctx.fillStyle = "#37474f";\n' +
'    ctx.fillRect(x - sw * 0.04, y - h * 0.55, sw * 0.08, h * 0.55);\n' +
'    rr(x - sw / 2, y - h, sw, h * 0.45, 4, "#fdd835");\n' +
'    ctx.fillStyle = "#111";\n' +
'    ctx.beginPath();\n' +
'    ctx.moveTo(x - sw * 0.28, y - h * 0.92);\n' +
'    ctx.lineTo(x + sw * 0.05, y - h * 0.775);\n' +
'    ctx.lineTo(x - sw * 0.28, y - h * 0.63);\n' +
'    ctx.closePath(); ctx.fill();\n' +
'    ctx.beginPath();\n' +
'    ctx.moveTo(x + sw * 0.05, y - h * 0.92);\n' +
'    ctx.lineTo(x + sw * 0.32, y - h * 0.775);\n' +
'    ctx.lineTo(x + sw * 0.05, y - h * 0.63);\n' +
'    ctx.closePath(); ctx.fill();\n' +
'  } else if (type === "grandstand") {\n' +
'    var gw = w * 1.6;\n' +
'    ctx.fillStyle = "#263238";\n' +
'    ctx.fillRect(x - gw / 2, y - h * 0.62, gw, h * 0.62);\n' +
'    ctx.fillStyle = "#eceff1";\n' +
'    for (var i = 0; i < 3; i++) {\n' +
'      ctx.fillRect(x - gw / 2 + 2, y - h * (0.58 - i * 0.16), gw - 4, h * 0.07);\n' +
'    }\n' +
'    ctx.fillStyle = "#e53935";\n' +
'    ctx.fillRect(x - gw / 2, y - h, gw, h * 0.14);\n' +
'    ctx.fillStyle = "#fff";\n' +
'    ctx.font = "bold " + Math.max(7, Math.round(h * 0.09)) + "px Verdana";\n' +
'    ctx.textAlign = "center";\n' +
'    ctx.fillText("APEX RUSH", x, y - h * 0.885);\n' +
'    ctx.fillStyle = "#455a64";\n' +
'    for (var j = 0; j < 8; j++) {\n' +
'      ctx.beginPath();\n' +
'      ctx.arc(x - gw / 2 + (j + 0.5) * gw / 8, y - h * 0.32, Math.max(1.5, h * 0.025), 0, Math.PI * 2);\n' +
'      ctx.fillStyle = ["#ff5252", "#ffd740", "#40c4ff", "#69f0ae"][j % 4];\n' +
'      ctx.fill();\n' +
'    }\n' +
'  } else if (type === "billboard") {\n' +
'    var bw = w * 1.3;\n' +
'    ctx.fillStyle = "#37474f";\n' +
'    ctx.fillRect(x - bw * 0.03, y - h * 0.5, bw * 0.06, h * 0.5);\n' +
'    ctx.fillRect(x + bw * 0.28, y - h * 0.5, bw * 0.06, h * 0.5);\n' +
'    var grad = ctx.createLinearGradient(x - bw / 2, y - h, x + bw / 2, y - h * 0.5);\n' +
'    grad.addColorStop(0, "#7b1fa2"); grad.addColorStop(1, "#e91e63");\n' +
'    ctx.fillStyle = grad;\n' +
'    ctx.fillRect(x - bw / 2, y - h, bw, h * 0.5);\n' +
'    ctx.fillStyle = "#fff";\n' +
'    ctx.font = "bold " + Math.max(8, Math.round(h * 0.16)) + "px Verdana";\n' +
'    ctx.textAlign = "center";\n' +
'    ctx.fillText("NITRO", x, y - h * 0.72);\n' +
'    ctx.font = Math.max(6, Math.round(h * 0.08)) + "px Verdana";\n' +
'    ctx.fillText("HOLD SPACE", x, y - h * 0.58);\n' +
'  }\n' +
'  ctx.restore();\n' +
'}\n' +
'\n' +
'// Draw a rear-view car. scale ~ width in px, color = body color.\n' +
'function drawCar(x, y, w, color, opts) {\n' +
'  opts = opts || {};\n' +
'  var h = w * 0.52;\n' +
'  var tilt = opts.tilt || 0;\n' +
'  ctx.save();\n' +
'  ctx.translate(x, y);\n' +
'  ctx.rotate(tilt);\n' +
'  // shadow\n' +
'  ctx.fillStyle = "rgba(0,0,0,0.35)";\n' +
'  ctx.beginPath();\n' +
'  ctx.ellipse(0, 0, w * 0.52, h * 0.1, 0, 0, Math.PI * 2);\n' +
'  ctx.fill();\n' +
'  // wheels\n' +
'  ctx.fillStyle = "#111";\n' +
'  ctx.fillRect(-w * 0.52, -h * 0.42, w * 0.1, h * 0.42);\n' +
'  ctx.fillRect(w * 0.42, -h * 0.42, w * 0.1, h * 0.42);\n' +
'  // body\n' +
'  var grad = ctx.createLinearGradient(0, -h, 0, 0);\n' +
'  grad.addColorStop(0, color);\n' +
'  grad.addColorStop(1, "#1a1a22");\n' +
'  ctx.fillStyle = grad;\n' +
'  ctx.beginPath();\n' +
'  ctx.moveTo(-w * 0.46, 0);\n' +
'  ctx.lineTo(-w * 0.5, -h * 0.55);\n' +
'  ctx.lineTo(-w * 0.38, -h * 0.92);\n' +
'  ctx.lineTo(w * 0.38, -h * 0.92);\n' +
'  ctx.lineTo(w * 0.5, -h * 0.55);\n' +
'  ctx.lineTo(w * 0.46, 0);\n' +
'  ctx.closePath(); ctx.fill();\n' +
'  // cabin / rear window\n' +
'  ctx.fillStyle = "#101826";\n' +
'  ctx.beginPath();\n' +
'  ctx.moveTo(-w * 0.32, -h * 0.88);\n' +
'  ctx.lineTo(w * 0.32, -h * 0.88);\n' +
'  ctx.lineTo(w * 0.26, -h * 0.6);\n' +
'  ctx.lineTo(-w * 0.26, -h * 0.6);\n' +
'  ctx.closePath(); ctx.fill();\n' +
'  ctx.fillStyle = "rgba(160,210,255,0.55)";\n' +
'  ctx.fillRect(-w * 0.26, -h * 0.86, w * 0.52, h * 0.06);\n' +
'  // spoiler\n' +
'  ctx.fillStyle = "#111118";\n' +
'  ctx.fillRect(-w * 0.44, -h * 0.98, w * 0.88, h * 0.07);\n' +
'  ctx.fillRect(-w * 0.4, -h * 0.92, w * 0.05, h * 0.08);\n' +
'  ctx.fillRect(w * 0.35, -h * 0.92, w * 0.05, h * 0.08);\n' +
'  // tail lights\n' +
'  var brake = opts.braking ? 1 : 0.55;\n' +
'  ctx.fillStyle = "rgba(255,30,30," + brake + ")";\n' +
'  ctx.fillRect(-w * 0.44, -h * 0.16, w * 0.2, h * 0.09);\n' +
'  ctx.fillRect(w * 0.24, -h * 0.16, w * 0.2, h * 0.09);\n' +
'  ctx.fillStyle = "rgba(255,80,80,0.9)";\n' +
'  ctx.fillRect(-w * 0.42, -h * 0.14, w * 0.16, h * 0.05);\n' +
'  ctx.fillRect(w * 0.26, -h * 0.14, w * 0.16, h * 0.05);\n' +
'  // centre stripe + plate\n' +
'  ctx.fillStyle = "rgba(255,255,255,0.85)";\n' +
'  ctx.fillRect(-w * 0.045, -h * 0.6, w * 0.09, h * 0.6);\n' +
'  ctx.fillStyle = "#e8e8e8";\n' +
'  ctx.fillRect(-w * 0.12, -h * 0.06, w * 0.24, h * 0.07);\n' +
'  ctx.fillStyle = "#222";\n' +
'  ctx.font = "bold " + Math.max(6, Math.round(h * 0.06)) + "px Verdana";\n' +
'  ctx.textAlign = "center";\n' +
'  ctx.fillText("APEX", 0, -h * 0.005);\n' +
'  // nitro flame\n' +
'  if (opts.nitro) {\n' +
'    var f = 0.7 + Math.random() * 0.6;\n' +
'    ctx.fillStyle = "rgba(66,165,245,0.9)";\n' +
'    ctx.beginPath();\n' +
'    ctx.moveTo(-w * 0.2, 0);\n' +
'    ctx.lineTo(0, h * 0.55 * f);\n' +
'    ctx.lineTo(w * 0.2, 0);\n' +
'    ctx.closePath(); ctx.fill();\n' +
'    ctx.fillStyle = "rgba(255,235,59,0.95)";\n' +
'    ctx.beginPath();\n' +
'    ctx.moveTo(-w * 0.1, 0);\n' +
'    ctx.lineTo(0, h * 0.34 * f);\n' +
'    ctx.lineTo(w * 0.1, 0);\n' +
'    ctx.closePath(); ctx.fill();\n' +
'  }\n' +
'  ctx.restore();\n' +
'}\n' +
'\n' +
'// ---------- background ----------\n' +
'function renderBackground(theme) {\n' +
'  var grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);\n' +
'  grad.addColorStop(0, theme.skyTop);\n' +
'  grad.addColorStop(0.55, theme.skyMid);\n' +
'  grad.addColorStop(1, theme.skyBot);\n' +
'  ctx.fillStyle = grad;\n' +
'  ctx.fillRect(0, 0, W, H * 0.62);\n' +
'  // sun\n' +
'  var sunX = W * 0.76 - (game.skyOffset * 40 % W);\n' +
'  var sunY = H * 0.2;\n' +
'  var sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);\n' +
'  sg.addColorStop(0, theme.sun);\n' +
'  sg.addColorStop(0.35, theme.sun);\n' +
'  sg.addColorStop(1, "rgba(255,200,100,0)");\n' +
'  ctx.fillStyle = sg;\n' +
'  ctx.beginPath(); ctx.arc(sunX, sunY, 90, 0, Math.PI * 2); ctx.fill();\n' +
'  ctx.fillStyle = theme.sun;\n' +
'  ctx.beginPath(); ctx.arc(sunX, sunY, 30, 0, Math.PI * 2); ctx.fill();\n' +
'  // clouds (parallax with skyOffset)\n' +
'  ctx.fillStyle = "rgba(255,255,255,0.85)";\n' +
'  var clouds = [[0.12, 0.10, 1.0], [0.42, 0.06, 0.7], [0.62, 0.14, 1.2], [0.88, 0.08, 0.8]];\n' +
'  for (var i = 0; i < clouds.length; i++) {\n' +
'    var cx = ((clouds[i][0] * W - game.skyOffset * 120) % (W + 260) + W + 260) % (W + 260) - 130;\n' +
'    var cy = clouds[i][1] * H;\n' +
'    var cs = clouds[i][2];\n' +
'    ctx.beginPath();\n' +
'    ctx.ellipse(cx, cy, 46 * cs, 13 * cs, 0, 0, Math.PI * 2);\n' +
'    ctx.ellipse(cx + 26 * cs, cy + 4, 30 * cs, 10 * cs, 0, 0, Math.PI * 2);\n' +
'    ctx.ellipse(cx - 28 * cs, cy + 5, 26 * cs, 9 * cs, 0, 0, Math.PI * 2);\n' +
'    ctx.fill();\n' +
'  }\n' +
'  // far mountains\n' +
'  ctx.fillStyle = theme.mtn2;\n' +
'  ctx.beginPath();\n' +
'  ctx.moveTo(0, H * 0.5);\n' +
'  var off2 = (game.skyOffset * 60) % W;\n' +
'  for (var mx = -W; mx <= W * 2; mx += 120) {\n' +
'    var px = mx - off2;\n' +
'    var ph = 60 + ((Math.abs(Math.sin(mx * 0.021)) * 90));\n' +
'    ctx.lineTo(px + 60, H * 0.5 - ph);\n' +
'    ctx.lineTo(px + 120, H * 0.5);\n' +
'  }\n' +
'  ctx.lineTo(W, H * 0.5); ctx.lineTo(W, H * 0.62); ctx.lineTo(0, H * 0.62);\n' +
'  ctx.closePath(); ctx.fill();\n' +
'  // near hills\n' +
'  ctx.fillStyle = theme.mtn;\n' +
'  ctx.beginPath();\n' +
'  ctx.moveTo(0, H * 0.55);\n' +
'  var off1 = (game.skyOffset * 110) % W;\n' +
'  for (var hx = -W; hx <= W * 2; hx += 160) {\n' +
'    var hpx = hx - off1;\n' +
'    var hh = 34 + (Math.abs(Math.sin(hx * 0.013 + 2)) * 46);\n' +
'    ctx.lineTo(hpx + 80, H * 0.55 - hh);\n' +
'    ctx.lineTo(hpx + 160, H * 0.55);\n' +
'  }\n' +
'  ctx.lineTo(W, H * 0.55); ctx.lineTo(W, H * 0.62); ctx.lineTo(0, H * 0.62);\n' +
'  ctx.closePath(); ctx.fill();\n' +
'}\n' +
'\n' +
'// ---------- road render ----------\n' +
'function renderSegment(seg, x, y, width, theme, lanes) {\n' +
'  var x1 = seg.p1.screen.x, y1 = seg.p1.screen.y, w1 = seg.p1.screen.w;\n' +
'  var x2 = seg.p2.screen.x, y2 = seg.p2.screen.y, w2 = seg.p2.screen.w;\n' +
'  var r1 = w1 / 8, r2 = w2 / 8, l1 = w1 / 40, l2 = w2 / 40;\n' +
'  var grass = seg.alt ? theme.grass : theme.grassAlt;\n' +
'  var road = seg.alt ? theme.road : theme.roadAlt;\n' +
'  var rumble = seg.alt ? theme.rumble : theme.rumbleAlt;\n' +
'  ctx.fillStyle = grass;\n' +
'  ctx.fillRect(0, y2, W, y1 - y2);\n' +
'  poly(x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, rumble);\n' +
'  poly(x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, rumble);\n' +
'  poly(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, road);\n' +
'  if (seg.alt) {\n' +
'    var lanew1 = w1 * 2 / lanes, lanew2 = w2 * 2 / lanes;\n' +
'    var lanex1 = x1 - w1 + lanew1, lanex2 = x2 - w2 + lanew2;\n' +
'    for (var l = 1; l < lanes; l++) {\n' +
'      poly(lanex1 - l1 / 2, y1, lanex1 + l1 / 2, y1, lanex2 + l2 / 2, y2, lanex2 - l2 / 2, y2, theme.lane);\n' +
'      lanex1 += lanew1; lanex2 += lanew2;\n' +
'    }\n' +
'  }\n' +
'}\n' +
'function renderRoad() {\n' +
'  var theme = stageTheme();\n' +
'  var baseSegment = findSegment(game.position);\n' +
'  var basePercent = (game.position % SEG_LEN) / SEG_LEN;\n' +
'  var playerSegment = findSegment(game.position + PLAYER_Z);\n' +
'  var playerPercent = ((game.position + PLAYER_Z) % SEG_LEN) / SEG_LEN;\n' +
'  var playerY = lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);\n' +
'  var maxy = H;\n' +
'  var x = 0, dx = -(baseSegment.curve * basePercent);\n' +
'  renderBackground(theme);\n' +
'  for (var n = 0; n < DRAW_DIST; n++) {\n' +
'    var seg = segments[(baseSegment.index + n) % segments.length];\n' +
'    seg.clip = maxy;\n' +
'    var segLooped = seg.index < baseSegment.index;\n' +
'    var fogAmt = 1 - (n / DRAW_DIST);\n' +
'    project(seg.p1, (game.playerX * ROAD_W) - x, playerY + CAM_H, game.position - (segLooped ? trackLength : 0));\n' +
'    project(seg.p2, (game.playerX * ROAD_W) - x - dx, playerY + CAM_H, game.position - (segLooped ? trackLength : 0));\n' +
'    x += dx;\n' +
'    dx += seg.curve;\n' +
'    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxy) continue;\n' +
'    renderSegment(seg, 0, 0, 0, theme, LANES);\n' +
'    maxy = seg.p1.screen.y;\n' +
'  }\n' +
'  // sprites + traffic, far to near, clipped to their segment\n' +
'  for (var m = DRAW_DIST - 1; m >= 0; m--) {\n' +
'    var s2 = segments[(baseSegment.index + m) % segments.length];\n' +
'    if (s2.p1.camera.z <= CAM_DEPTH) continue;\n' +
'    // roadside sprites\n' +
'    for (var si = 0; si < s2.sprites.length; si++) {\n' +
'      var spr = s2.sprites[si];\n' +
'      var sprScale = s2.p1.screen.scale;\n' +
'      var sprW = sprScale * ROAD_W * W / 2 * 0.55;\n' +
'      var sprH = sprW * (spr.type === "tree" ? 1.5 : spr.type === "grandstand" ? 0.55 : 0.8);\n' +
'      var sprX = s2.p1.screen.x + sprScale * spr.offset * ROAD_W * W / 2;\n' +
'      var sprY = s2.p1.screen.y;\n' +
'      if (sprW < 2 || sprX < -sprW * 2 || sprX > W + sprW * 2) continue;\n' +
'      ctx.save();\n' +
'      ctx.beginPath();\n' +
'      ctx.rect(0, 0, W, s2.clip);\n' +
'      ctx.clip();\n' +
'      drawSpriteShape(spr.type, sprX, sprY, sprW, sprH, theme);\n' +
'      ctx.restore();\n' +
'    }\n' +
'  }\n' +
'  // traffic cars, far to near (flat list: cars drive ahead of spawn segment)\n' +
'  var visibleCars = [];\n' +
'  for (var vc = 0; vc < allCars.length; vc++) {\n' +
'    var vcar = allCars[vc];\n' +
'    var vrel = vcar.z - game.position;\n' +
'    if (vrel < 0) vrel += trackLength;\n' +
'    if (vrel > (DRAW_DIST - 1) * SEG_LEN) continue;\n' +
'    visibleCars.push({ car: vcar, rel: vrel });\n' +
'  }\n' +
'  visibleCars.sort(function (a, b) { return b.rel - a.rel; });\n' +
'  for (var vi = 0; vi < visibleCars.length; vi++) {\n' +
'    var car = visibleCars[vi].car;\n' +
'    var carZ = car.z;\n' +
'    var s2 = segments[Math.floor(carZ / SEG_LEN) % segments.length];\n' +
'    if (s2.p1.camera.z <= CAM_DEPTH) continue;\n' +
'    var relZ = visibleCars[vi].rel;\n' +
'    var scale = CAM_DEPTH / Math.max(relZ, 1);\n' +
'    var t = clamp((carZ - s2.p1.world.z) / SEG_LEN, 0, 1);\n' +
'    var sx = lerp(s2.p1.screen.x, s2.p2.screen.x, t);\n' +
'    var sy = lerp(s2.p1.screen.y, s2.p2.screen.y, t);\n' +
'    var sw = lerp(s2.p1.screen.w, s2.p2.screen.w, t);\n' +
'    if (!isFinite(sx) || !isFinite(sy) || !isFinite(sw)) continue;\n' +
'    var carScreenX = sx + scale * (car.offset * ROAD_W) * W / 2;\n' +
'    var carW = Math.max(4, sw * 0.42);\n' +
'    if (carScreenX < -carW || carScreenX > W + carW) continue;\n' +
'    ctx.save();\n' +
'    ctx.beginPath();\n' +
'    ctx.rect(0, 0, W, s2.clip);\n' +
'    ctx.clip();\n' +
'    drawCar(carScreenX, sy, carW, car.color, { tilt: Math.sin(car.wobble) * 0.02 });\n' +
'    ctx.restore();\n' +
'  }\n' +
'  return playerSegment;\n' +
'}\n' +
'\n' +
'// ---------- HUD & screens ----------\n' +
'function fmtTime(s) {\n' +
'  s = Math.max(0, s);\n' +
'  var m = Math.floor(s / 60);\n' +
'  var sec = Math.floor(s % 60);\n' +
'  var tenths = Math.floor((s * 10) % 10);\n' +
'  return m + ":" + (sec < 10 ? "0" : "") + sec + "." + tenths;\n' +
'}\n' +
'function drawHUD() {\n' +
'  var theme = stageTheme();\n' +
'  // top bar\n' +
'  ctx.fillStyle = "rgba(8,10,24,0.62)";\n' +
'  ctx.fillRect(0, 0, W, 64);\n' +
'  ctx.fillStyle = "#fff";\n' +
'  ctx.textAlign = "left";\n' +
'  ctx.font = "bold 13px Verdana";\n' +
'  ctx.fillText(STAGES[game.stage].name, 16, 22);\n' +
'  ctx.font = "11px Verdana";\n' +
'  ctx.fillStyle = "rgba(255,255,255,0.75)";\n' +
'  ctx.fillText("CHECKPOINT " + (game.stage) + " / 3", 16, 42);\n' +
'  // time (centre)\n' +
'  ctx.textAlign = "center";\n' +
'  ctx.font = "bold 30px Verdana";\n' +
'  ctx.fillStyle = game.timeLeft < 10 ? "#ff5252" : "#fff";\n' +
'  ctx.fillText(fmtTime(game.timeLeft), W / 2, 40);\n' +
'  ctx.font = "10px Verdana";\n' +
'  ctx.fillStyle = "rgba(255,255,255,0.7)";\n' +
'  ctx.fillText("TIME", W / 2, 56);\n' +
'  // score (right)\n' +
'  ctx.textAlign = "right";\n' +
'  ctx.font = "bold 22px Verdana";\n' +
'  ctx.fillStyle = "#ffd740";\n' +
'  ctx.fillText(String(Math.floor(game.score)).padStart(7, "0"), W - 16, 30);\n' +
'  ctx.font = "10px Verdana";\n' +
'  ctx.fillStyle = "rgba(255,255,255,0.7)";\n' +
'  ctx.fillText("SCORE", W - 16, 48);\n' +
'  // speed (bottom right, big)\n' +
'  var kmh = Math.round(game.speed / MAX_SPEED * 312);\n' +
'  ctx.textAlign = "right";\n' +
'  ctx.font = "bold 52px Verdana";\n' +
'  ctx.fillStyle = game.boosting ? "#40c4ff" : "#fff";\n' +
'  ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 6;\n' +
'  ctx.fillText(String(kmh), W - 24, H - 44);\n' +
'  ctx.shadowBlur = 0;\n' +
'  ctx.font = "bold 13px Verdana";\n' +
'  ctx.fillStyle = "rgba(255,255,255,0.8)";\n' +
'  ctx.fillText("km/h", W - 24, H - 22);\n' +
'  // nitro meter (bottom left)\n' +
'  ctx.textAlign = "left";\n' +
'  ctx.font = "bold 12px Verdana";\n' +
'  ctx.fillStyle = "#fff";\n' +
'  ctx.fillText("NITRO  [SPACE]", 20, H - 52);\n' +
'  ctx.fillStyle = "rgba(0,0,0,0.55)";\n' +
'  rr(20, H - 44, 220, 16, 8, "rgba(0,0,0,0.55)");\n' +
'  var ng = ctx.createLinearGradient(20, 0, 240, 0);\n' +
'  ng.addColorStop(0, "#2979ff"); ng.addColorStop(1, "#00e5ff");\n' +
'  ctx.fillStyle = ng;\n' +
'  if (game.nitro > 1) rr(22, H - 42, 216 * (game.nitro / NITRO_MAX), 12, 6, "#00e5ff");\n' +
'  // stage progress bar (bottom centre)\n' +
'  var bw = 340, bx = (W - bw) / 2, by = 70;\n' +
'  ctx.fillStyle = "rgba(0,0,0,0.55)";\n' +
'  rr(bx, by, bw, 12, 6, "rgba(0,0,0,0.55)");\n' +
'  ctx.fillStyle = "#ff7043";\n' +
'  rr(bx + 2, by + 2, (bw - 4) * stageDistance(), 8, 4, "#ff7043");\n' +
'  ctx.fillStyle = "#fff";\n' +
'  ctx.font = "bold 10px Verdana";\n' +
'  ctx.textAlign = "center";\n' +
'  ctx.fillText("STAGE " + (game.stage + 1) + "  •  " + Math.round(stageDistance() * 100) + "%", W / 2, by + 26);\n' +
'  // floating messages\n' +
'  ctx.textAlign = "center";\n' +
'  for (var i = 0; i < game.messages.length; i++) {\n' +
'    var msg = game.messages[i];\n' +
'    ctx.globalAlpha = clamp(1.6 - msg.t, 0, 1);\n' +
'    ctx.font = "bold 24px Verdana";\n' +
'    ctx.fillStyle = msg.color;\n' +
'    ctx.shadowColor = "rgba(0,0,0,0.8)"; ctx.shadowBlur = 6;\n' +
'    ctx.fillText(msg.text, W / 2, 150 + i * 32);\n' +
'    ctx.shadowBlur = 0;\n' +
'  }\n' +
'  ctx.globalAlpha = 1;\n' +
'  // off-road warning\n' +
'  if (game.offroad && game.speed > MAX_SPEED * 0.1) {\n' +
'    ctx.font = "bold 15px Verdana";\n' +
'    ctx.fillStyle = "#ffca28";\n' +
'    ctx.textAlign = "center";\n' +
'    ctx.fillText("OFF ROAD — SLOWING DOWN", W / 2, H - 112);\n' +
'  }\n' +
'  if (AudioSys.muted) {\n' +
'    ctx.font = "bold 12px Verdana";\n' +
'    ctx.fillStyle = "rgba(255,255,255,0.8)";\n' +
'    ctx.textAlign = "right";\n' +
'    ctx.fillText("MUTED (M)", W - 16, 84);\n' +
'  }\n' +
'}\n' +
'function overlay(title, lines, accent, footer) {\n' +
'  ctx.fillStyle = "rgba(5,8,20,0.66)";\n' +
'  ctx.fillRect(0, 0, W, H);\n' +
'  ctx.textAlign = "center";\n' +
'  ctx.fillStyle = accent || "#ffd740";\n' +
'  ctx.font = "bold 54px Verdana";\n' +
'  ctx.shadowColor = "rgba(0,0,0,0.8)"; ctx.shadowBlur = 12;\n' +
'  ctx.fillText(title, W / 2, 150);\n' +
'  ctx.shadowBlur = 0;\n' +
'  ctx.fillStyle = "#fff";\n' +
'  ctx.font = "16px Verdana";\n' +
'  for (var i = 0; i < lines.length; i++) {\n' +
'    ctx.fillText(lines[i], W / 2, 205 + i * 28);\n' +
'  }\n' +
'  if (footer) {\n' +
'    ctx.font = "bold 18px Verdana";\n' +
'    ctx.fillStyle = "#40c4ff";\n' +
'    ctx.fillText(footer, W / 2, 205 + lines.length * 28 + 22);\n' +
'  }\n' +
'}\n' +
'function drawTitle() {\n' +
'  renderBackground(stageTheme());\n' +
'  // demo road strip at the bottom for flavour\n' +
'  ctx.fillStyle = "#2e6b3a";\n' +
'  ctx.fillRect(0, H * 0.62, W, H * 0.38);\n' +
'  ctx.fillStyle = "#3d3d48";\n' +
'  ctx.beginPath();\n' +
'  ctx.moveTo(W * 0.32, H); ctx.lineTo(W * 0.44, H * 0.62);\n' +
'  ctx.lineTo(W * 0.56, H * 0.62); ctx.lineTo(W * 0.68, H);\n' +
'  ctx.closePath(); ctx.fill();\n' +
'  drawCar(W / 2, H * 0.94, 150, "#e53935", { tilt: 0 });\n' +
'  ctx.textAlign = "center";\n' +
'  ctx.fillStyle = "#ffd740";\n' +
'  ctx.font = "bold 84px Verdana";\n' +
'  ctx.shadowColor = "#e53935"; ctx.shadowBlur = 24;\n' +
'  ctx.fillText("APEX RUSH", W / 2, 150);\n' +
'  ctx.shadowBlur = 0;\n' +
'  ctx.fillStyle = "#fff";\n' +
'  ctx.font = "bold 20px Verdana";\n' +
'  ctx.fillText("PSEUDO-3D ARCADE RACER", W / 2, 190);\n' +
'  ctx.font = "15px Verdana";\n' +
'  ctx.fillStyle = "rgba(255,255,255,0.92)";\n' +
'  var lines = [\n' +
'    "Outrun the clock across 3 stages — coast, canyon, summit.",\n' +
'    "Overtake traffic, chain near misses, and burn nitro to win.",\n' +
'    "",\n' +
'    "↑ / W  accelerate      ↓ / S  brake      ← →  steer",\n' +
'    "SPACE  nitro boost      P  pause      M  mute"\n' +
'  ];\n' +
'  for (var i = 0; i < lines.length; i++) ctx.fillText(lines[i], W / 2, 250 + i * 26);\n' +
'  var pulse = 0.65 + 0.35 * Math.sin(Date.now() / 280);\n' +
'  ctx.globalAlpha = pulse;\n' +
'  ctx.font = "bold 22px Verdana";\n' +
'  ctx.fillStyle = "#40c4ff";\n' +
'  ctx.fillText("PRESS ENTER OR CLICK TO START", W / 2, 408);\n' +
'  ctx.globalAlpha = 1;\n' +
'  ctx.font = "12px Verdana";\n' +
'  ctx.fillStyle = "rgba(255,255,255,0.6)";\n' +
'  ctx.fillText("Reach each checkpoint before the clock hits zero. +34s per stage cleared.", W / 2, 528);\n' +
'}\n' +
'function drawCountdown() {\n' +
'  var n = 3 - Math.floor(game.countdownT);\n' +
'  var label = n > 0 ? String(n) : "GO!";\n' +
'  ctx.textAlign = "center";\n' +
'  ctx.font = "bold 110px Verdana";\n' +
'  ctx.fillStyle = n > 0 ? "#fff" : "#69f0ae";\n' +
'  ctx.shadowColor = "rgba(0,0,0,0.85)"; ctx.shadowBlur = 18;\n' +
'  var frac = game.countdownT % 1;\n' +
'  var sc = 1 + (1 - frac) * 0.25;\n' +
'  ctx.save();\n' +
'  ctx.translate(W / 2, H / 2 - 20);\n' +
'  ctx.scale(sc, sc);\n' +
'  ctx.fillText(label, 0, 0);\n' +
'  ctx.restore();\n' +
'  ctx.shadowBlur = 0;\n' +
'  ctx.font = "bold 18px Verdana";\n' +
'  ctx.fillStyle = "rgba(255,255,255,0.9)";\n' +
'  ctx.fillText(STAGES[game.stage].name, W / 2, H / 2 + 60);\n' +
'}\n' +
'function drawStageClear() {\n' +
'  overlay("STAGE CLEAR!", [\n' +
'    STAGES[game.stage].name + " complete.",\n' +
'    "Time bonus: +" + CHECKPOINT_BONUS + "s   •   Score: " + Math.floor(game.score),\n' +
'    game.stage + 1 < 3 ? "Next up: " + STAGES[game.stage + 1].name : "Final stage complete — finish line ahead!"\n' +
'  ], "#69f0ae", "PRESS ENTER TO CONTINUE");\n' +
'}\n' +
'function drawGameOver() {\n' +
'  var won = game.finished;\n' +
'  var distKm = (game.bestDistance / 1000).toFixed(1);\n' +
'  overlay(won ? "YOU WIN!" : "TIME UP!", [\n' +
'    won ? "You conquered all 3 stages of APEX RUSH!" : "The clock beat you on " + STAGES[game.stage].name + ".",\n' +
'    "",\n' +
'    "FINAL SCORE   " + Math.floor(game.score),\n' +
'    "TOP SPEED   " + Math.round(game.topSpeed / MAX_SPEED * 312) + " km/h",\n' +
'    "OVERTAKES   " + game.overtakes + "    •    NEAR MISSES   " + game.nearMisses,\n' +
'    "BEST DISTANCE   " + distKm + " km   •   STAGE REACHED   " + (game.stage + 1) + " / 3"\n' +
'  ], won ? "#69f0ae" : "#ff5252", "PRESS ENTER TO RACE AGAIN");\n' +
'}\n' +
'function drawPaused() {\n' +
'  overlay("PAUSED", [\n' +
'    "Stage " + (game.stage + 1) + " — " + STAGES[game.stage].name,\n' +
'    "Score: " + Math.floor(game.score) + "   •   Time left: " + fmtTime(game.timeLeft)\n' +
'  ], "#40c4ff", "PRESS P TO RESUME");\n' +
'}\n' +
'\n' +
'// ---------- update ----------\n' +
'function update(dt) {\n' +
'  var k = game.keys;\n' +
'  if (game.state === "countdown") {\n' +
'    game.countdownT += dt;\n' +
'    var shown = 3 - Math.floor(game.countdownT);\n' +
'    if (shown !== game.countShown) {\n' +
'      game.countShown = shown;\n' +
'      if (shown > 0) AudioSys.beep();\n' +
'      else { AudioSys.go(); game.state = "race"; }\n' +
'    }\n' +
'    return;\n' +
'  }\n' +
'  if (game.state !== "race") return;\n' +
'  var playerSegment = findSegment(game.position + PLAYER_Z);\n' +
'  var speedRatio = game.speed / MAX_SPEED;\n' +
'  var dx = dt * 2.4 * speedRatio;\n' +
'  var startPosition = game.position;\n' +
'  // steering\n' +
'  var steerInput = 0;\n' +
'  if (k["ArrowLeft"] || k["KeyA"]) steerInput -= 1;\n' +
'  if (k["ArrowRight"] || k["KeyD"]) steerInput += 1;\n' +
'  game.steer = lerp(game.steer, steerInput, 1 - Math.pow(0.0001, dt));\n' +
'  game.playerX += dx * game.steer * 0.9;\n' +
'  // centrifugal push on curves\n' +
'  game.playerX -= dx * speedRatio * playerSegment.curve * CENTRIFUGAL;\n' +
'  // nitro\n' +
'  var wantNitro = !!(k["Space"]) && game.nitro > 0 && game.speed > MAX_SPEED * 0.25;\n' +
'  game.boosting = wantNitro;\n' +
'  if (wantNitro) game.nitro = Math.max(0, game.nitro - dt * 34);\n' +
'  else game.nitro = Math.min(NITRO_MAX, game.nitro + dt * 5);\n' +
'  var topSpeed = wantNitro ? MAX_SPEED * 1.32 : MAX_SPEED;\n' +
'  // acceleration / braking\n' +
'  if (k["ArrowUp"] || k["KeyW"]) game.speed += ACCEL * dt * (wantNitro ? 1.7 : 1);\n' +
'  else if (k["ArrowDown"] || k["KeyS"]) game.speed += BRAKE * dt;\n' +
'  else game.speed += DECEL * dt;\n' +
'  game.offroad = Math.abs(game.playerX) > 1;\n' +
'  if (game.offroad) {\n' +
'    if (game.speed > OFFROAD_LIMIT) game.speed += OFFROAD_DECEL * dt;\n' +
'    if (Math.random() < 0.5) {\n' +
'      game.dust.push({ x: W / 2 + game.playerX * 60 + (Math.random() - 0.5) * 90, y: H - 60, t: 0 });\n' +
'    }\n' +
'  }\n' +
'  game.playerX = clamp(game.playerX, -2.6, 2.6);\n' +
'  game.speed = clamp(game.speed, 0, topSpeed);\n' +
'  game.topSpeed = Math.max(game.topSpeed, game.speed);\n' +
'  // traffic movement + collisions + overtakes\n' +
'  // flat allCars loop: a car drives far ahead of its spawn segment,\n' +
'  // so looking it up by nearby segment would miss it when we reach it.\n' +
'  var playerW = 0.42;\n' +
'  for (var ci = 0; ci < allCars.length; ci++) {\n' +
'    var car = allCars[ci];\n' +
'    var oldZ = car.z;\n' +
'    var relOld = oldZ - (game.position + PLAYER_Z);\n' +
'    car.z += car.speed * dt;\n' +
'    car.wobble += dt * 2;\n' +
'    if (car.z >= trackLength) car.z -= trackLength;\n' +
'    // predicted player z at end of frame (position advances below)\n' +
'    var pz = game.position + game.speed * dt + PLAYER_Z;\n' +
'    var relNew = car.z - pz;\n' +
'    // overtake: the car was ahead of the player and is now behind\n' +
'    if (!car.passed && relOld > 0 && relNew <= 0 && game.speed > car.speed) {\n' +
'      car.passed = true;\n' +
'      game.overtakes++;\n' +
'      var lat = Math.abs(game.playerX - car.offset);\n' +
'      if (lat < 0.55 && game.speed > MAX_SPEED * 0.45) {\n' +
'        game.nearMisses++;\n' +
'        game.score += 350;\n' +
'        game.nitro = Math.min(NITRO_MAX, game.nitro + 22);\n' +
'        addMessage("NEAR MISS! +350", "#40c4ff");\n' +
'        AudioSys.nearMiss();\n' +
'      } else {\n' +
'        game.score += 100;\n' +
'        addMessage("OVERTAKE +100", "#ffd740");\n' +
'      }\n' +
'    }\n' +
'    if (car.passed && car.z < game.position) car.passed = false;\n' +
'    // collision (uses predicted relative position)\n' +
'    var carRel = relNew;\n' +
'    if (carRel > -80 && carRel < 80 && game.speed > MAX_SPEED * 0.08) {\n' +
'      if (overlap(game.playerX, playerW, car.offset, 0.42, 0.9)) {\n' +
'        game.speed = Math.max(MAX_SPEED * 0.12, game.speed * 0.35);\n' +
'        game.score = Math.max(0, game.score - 50);\n' +
'        game.shake = 0.5;\n' +
'        car.z += 500; // shove the traffic car clear so we do not re-hit it\n' +
'        addMessage("CRASH! -50", "#ff5252");\n' +
'        AudioSys.crash();\n' +
'      }\n' +
'    }\n' +
'  }\n' +
'  game.position += game.speed * dt;\n' +
'  game.bestDistance = Math.max(game.bestDistance, game.position);\n' +
'  game.score += (game.position - startPosition) * 0.012 * (1 + speedRatio);\n' +
'  if (wantNitro) game.score += dt * 60;\n' +
'  // clock\n' +
'  game.timeLeft -= dt;\n' +
'  // scenery parallax\n' +
'  game.skyOffset += playerSegment.curve * speedRatio * dt * 0.12;\n' +
'  game.hillOffset += playerSegment.curve * speedRatio * dt * 0.06;\n' +
'  // bounce + shake decay\n' +
'  game.bounce += dt * (6 + speedRatio * 22);\n' +
'  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt);\n' +
'  // messages + dust ageing\n' +
'  for (var i = game.messages.length - 1; i >= 0; i--) {\n' +
'    game.messages[i].t += dt;\n' +
'    if (game.messages[i].t > 1.8) game.messages.splice(i, 1);\n' +
'  }\n' +
'  for (var d = game.dust.length - 1; d >= 0; d--) {\n' +
'    game.dust[d].t += dt;\n' +
'    if (game.dust[d].t > 0.6) game.dust.splice(d, 1);\n' +
'  }\n' +
'  // stage checkpoint / finish\n' +
'  var segIdx = Math.floor(game.position / SEG_LEN);\n' +
'  if (game.stage < 3 && segIdx >= stageEnds[game.stage]) {\n' +
'    if (game.stage === 2) {\n' +
'      game.finished = true;\n' +
'      game.score += 5000;\n' +
'      game.state = "gameover";\n' +
'      AudioSys.checkpoint();\n' +
'    } else {\n' +
'      game.stage++;\n' +
'      game.timeLeft += CHECKPOINT_BONUS;\n' +
'      game.score += 1000;\n' +
'      game.state = "stageclear";\n' +
'      game.stageClearT = 0;\n' +
'      AudioSys.checkpoint();\n' +
'    }\n' +
'  }\n' +
'  // time up\n' +
'  if (game.timeLeft <= 0) {\n' +
'    game.timeLeft = 0;\n' +
'    game.state = "gameover";\n' +
'    AudioSys.crash();\n' +
'  }\n' +
'  AudioSys.engine(speedRatio, wantNitro);\n' +
'}\n' +
'\n' +
'// ---------- render ----------\n' +
'function render() {\n' +
'  ctx.clearRect(0, 0, W, H);\n' +
'  ctx.save();\n' +
'  if (game.shake > 0) {\n' +
'    var s = game.shake * 14;\n' +
'    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);\n' +
'  }\n' +
'  if (game.state === "title") { drawTitle(); ctx.restore(); return; }\n' +
'  renderRoad();\n' +
'  // player car\n' +
'  var speedRatio = game.speed / MAX_SPEED;\n' +
'  var bounceY = Math.sin(game.bounce) * (1 + speedRatio * 3);\n' +
'  var px = W / 2;\n' +
'  var py = H - 8 + bounceY;\n' +
'  drawCar(px, py, 168, "#e53935", {\n' +
'    tilt: -game.steer * 0.05,\n' +
'    braking: !!(game.keys["ArrowDown"] || game.keys["KeyS"]),\n' +
'    nitro: game.boosting\n' +
'  });\n' +
'  // dust\n' +
'  for (var i = 0; i < game.dust.length; i++) {\n' +
'    var p = game.dust[i];\n' +
'    ctx.globalAlpha = clamp(0.6 - p.t, 0, 0.6);\n' +
'    ctx.fillStyle = "#bcaaa4";\n' +
'    ctx.beginPath();\n' +
'    ctx.arc(p.x, p.y - p.t * 60, 6 + p.t * 22, 0, Math.PI * 2);\n' +
'    ctx.fill();\n' +
'  }\n' +
'  ctx.globalAlpha = 1;\n' +
'  ctx.restore();\n' +
'  if (game.state === "countdown") drawCountdown();\n' +
'  else if (game.state === "race" || game.state === "paused") drawHUD();\n' +
'  if (game.state === "paused") drawPaused();\n' +
'  else if (game.state === "stageclear") drawStageClear();\n' +
'  else if (game.state === "gameover") drawGameOver();\n' +
'}\n' +
'\n' +
'// ---------- main loop ----------\n' +
'function frame(ts) {\n' +
'  requestAnimationFrame(frame);\n' +
'  var dt = game.lastTs ? (ts - game.lastTs) / 1000 : 0.016;\n' +
'  game.lastTs = ts;\n' +
'  if (dt > 0.05) dt = 0.05;\n' +
'  if (game.state === "stageclear") {\n' +
'    game.stageClearT += dt;\n' +
'    if (game.stageClearT > 0.6 && (game.keys["Enter"] || game.keys["NumpadEnter"])) {\n' +
'      game.state = "countdown";\n' +
'      game.countdownT = 0; game.countShown = 4;\n' +
'    }\n' +
'  }\n' +
'  update(dt);\n' +
'  render();\n' +
'}\n' +
'\n' +
'// ---------- input ----------\n' +
'window.addEventListener("keydown", function (e) {\n' +
'  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].indexOf(e.code) >= 0) e.preventDefault();\n' +
'  game.keys[e.code] = true;\n' +
'  AudioSys.init();\n' +
'  if (e.code === "KeyM") AudioSys.toggleMute();\n' +
'  if (e.code === "Enter" || e.code === "NumpadEnter") {\n' +
'    if (game.state === "title" || game.state === "gameover") startRace();\n' +
'  }\n' +
'  if (e.code === "KeyP") {\n' +
'    if (game.state === "race") game.state = "paused";\n' +
'    else if (game.state === "paused") game.state = "race";\n' +
'  }\n' +
'});\n' +
'window.addEventListener("keyup", function (e) { game.keys[e.code] = false; });\n' +
'canvas.addEventListener("mousedown", function () {\n' +
'  AudioSys.init();\n' +
'  if (game.state === "title" || game.state === "gameover") startRace();\n' +
'});\n' +
'canvas.addEventListener("touchstart", function (e) {\n' +
'  e.preventDefault();\n' +
'  AudioSys.init();\n' +
'  if (game.state === "title" || game.state === "gameover") startRace();\n' +
'}, { passive: false });\n' +
'\n' +
'// ---------- test hook (smoke tests only) ----------\n' +
'window.__apex = {\n' +
'  get state() { return game.state; },\n' +
'  get speed() { return game.speed; },\n' +
'  get score() { return game.score; },\n' +
'  get distance() { return game.position; },\n' +
'  get timeLeft() { return game.timeLeft; },\n' +
'  get stage() { return game.stage; },\n' +
'  get nitro() { return game.nitro; },\n' +
'  get overtakes() { return game.overtakes; },\n' +
'  get nearMisses() { return game.nearMisses; },\n' +
'  start: function () { startRace(); },\n' +
'  setTimeLeft: function (s) { game.timeLeft = s; },\n' +
'  setNitro: function (n) { game.nitro = n; }\n' +
'};\n' +
'\n' +
'// ---------- boot ----------\n' +
'buildTrack();\n' +
'requestAnimationFrame(frame);\n' +
'</script>\n' +
'</body>\n' +
'</html>\n';

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT_FILE, HTML, "utf8");
console.log("wrote " + OUT_FILE + " (" + Buffer.byteLength(HTML, "utf8") + " bytes)");
