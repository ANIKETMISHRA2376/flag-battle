import { useEffect, useRef, useCallback, useImperativeHandle, forwardRef } from 'react';
import Matter from 'matter-js';
import * as PIXI from 'pixi.js';
import FLAGS, { getFlagImageUrl } from '../flags';
import { playBounce, playEliminate } from '../audio';

const { Engine, World, Bodies, Body, Events, Runner } = Matter;

const FLAG_W = 20;
const FLAG_H = 14;
const RING_THICKNESS = 14;
const RING_PHYSICS_SEGS = 24;
const ROTATION_SPEED = 0.008;
const TOTAL_FLAGS = FLAGS.length;

// ══════════════════════════════════════════════════════
// Arena mode definitions
// ══════════════════════════════════════════════════════
const ARENA_MODES = [
  'ring', 'square', 'hexagon', 'triangle', 'star',
  'spinning_cross', 'bumpers', 'double_ring', 'blades', 'shrinking',
];

const MODE_LABELS = {
  ring: 'Spinning Ring',
  square: 'Square Arena',
  hexagon: 'Hexagon Arena',
  triangle: 'Triangle Arena',
  star: 'Star Arena',
  spinning_cross: 'Spinning Cross',
  bumpers: 'Bumper Arena',
  double_ring: 'Double Ring',
  blades: 'Spinning Blades',
  shrinking: 'Shrinking Ring',
};

const recentModes = [];
function pickMode() {
  const pool = ARENA_MODES.filter((m) => !recentModes.includes(m));
  const mode = pool[Math.floor(Math.random() * pool.length)];
  recentModes.push(mode);
  if (recentModes.length > 3) recentModes.shift();
  return mode;
}

// ══════════════════════════════════════════════════════
// Helper: metallic segment visual
// ══════════════════════════════════════════════════════
function lighten(hex, amt) {
  let r = (hex >> 16) & 0xff;
  let g = (hex >> 8) & 0xff;
  let b = hex & 0xff;
  r = Math.min(255, r + amt);
  g = Math.min(255, g + amt);
  b = Math.min(255, b + amt);
  return (r << 16) | (g << 8) | b;
}

// ══════════════════════════════════════════════════════
// Helper: build smooth circular ring (single visual + minimal physics)
// ══════════════════════════════════════════════════════
function buildSmoothRing(engine, CX, CY, radius, gapRadians, thickness, color) {
  const gapHalf = gapRadians / 2;
  const arcStart = gapHalf;
  const arcEnd = Math.PI * 2 - gapHalf;

  // --- Single smooth visual ---
  const visual = new PIXI.Graphics();
  const sx = Math.cos(arcStart) * radius;
  const sy = Math.sin(arcStart) * radius;

  // Outer glow
  visual.lineStyle(thickness + 6, lighten(color, 40), 0.12);
  visual.moveTo(sx, sy);
  visual.arc(0, 0, radius, arcStart, arcEnd);

  // Main thick ring
  visual.lineStyle(thickness, color, 1);
  visual.moveTo(sx, sy);
  visual.arc(0, 0, radius, arcStart, arcEnd);

  // Inner highlight
  const hR = radius - thickness * 0.15;
  visual.lineStyle(thickness * 0.3, lighten(color, 55), 0.25);
  visual.moveTo(Math.cos(arcStart) * hR, Math.sin(arcStart) * hR);
  visual.arc(0, 0, hR, arcStart, arcEnd);

  // Rounded end caps at gap edges
  visual.lineStyle(0);
  visual.beginFill(color);
  visual.drawCircle(Math.cos(arcStart) * radius, Math.sin(arcStart) * radius, thickness / 2);
  visual.drawCircle(Math.cos(arcEnd) * radius, Math.sin(arcEnd) * radius, thickness / 2);
  visual.endFill();

  visual.position.set(CX, CY);

  // --- Physics: minimal arc bodies hidden behind visual ---
  const meta = [];
  const totalArc = arcEnd - arcStart;
  for (let i = 0; i < RING_PHYSICS_SEGS; i++) {
    const angle = arcStart + totalArc * (i + 0.5) / RING_PHYSICS_SEGS;
    const x = CX + Math.cos(angle) * radius;
    const y = CY + Math.sin(angle) * radius;
    const segLen = 2 * radius * Math.sin(totalArc / RING_PHYSICS_SEGS / 2) * 1.15 + 2;
    const edgeAngle = angle + Math.PI / 2;

    const body = Bodies.rectangle(x, y, segLen, thickness + 2, {
      isStatic: true, angle: edgeAngle,
      friction: 0, restitution: 1.02, label: 'ring',
      chamfer: { radius: 2 },
    });
    meta.push({ body, baseAngle: angle, radius, edgeAngle });
    World.add(engine.world, body);
  }

  return { visual, meta };
}

// ══════════════════════════════════════════════════════
// Helper: vertex generators
// ══════════════════════════════════════════════════════
function getPolygonVerts(sides, radius, rotOffset) {
  const verts = [];
  for (let i = 0; i < sides; i++) {
    const a = (Math.PI * 2 * i) / sides - Math.PI / 2 + (rotOffset || 0);
    verts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  return verts;
}

function getStarVerts(tips, outerR, innerR) {
  const total = tips * 2;
  const verts = [];
  for (let i = 0; i < total; i++) {
    const a = (Math.PI * 2 * i) / total - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    verts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return verts;
}

// ══════════════════════════════════════════════════════
// Helper: build smooth polygon/star shape (corner gap for elimination)
// ══════════════════════════════════════════════════════
const CORNER_GAP_MIN = 70; // minimum clear opening (px) between cut points

function buildSmoothShape(engine, CX, CY, vertices, gapCorner, thickness, color) {
  const N = vertices.length;
  const visual = new PIXI.Graphics();

  // Auto-select bottom-most vertex when gapCorner < 0
  if (gapCorner < 0) {
    let maxY = -Infinity;
    for (let i = 0; i < N; i++) {
      if (vertices[i].y > maxY) { maxY = vertices[i].y; gapCorner = i; }
    }
  }

  const prevIdx = (gapCorner - 1 + N) % N;
  const nextIdx = (gapCorner + 1) % N;
  const gV = vertices[gapCorner];
  const prevV = vertices[prevIdx];
  const nextV = vertices[nextIdx];

  // Compute corner interior angle to size the trim dynamically
  const dx1 = prevV.x - gV.x, dy1 = prevV.y - gV.y;
  const dx2 = nextV.x - gV.x, dy2 = nextV.y - gV.y;
  const l1 = Math.hypot(dx1, dy1), l2 = Math.hypot(dx2, dy2);
  const cosA = Math.max(-1, Math.min(1, (dx1 * dx2 + dy1 * dy2) / (l1 * l2)));
  const halfAngle = Math.acos(cosA) / 2;
  const sinHalf = Math.max(0.17, Math.sin(halfAngle));
  const trimDist = (CORNER_GAP_MIN / 2) / sinHalf;

  const inFrac = Math.min(trimDist / l1, 0.45);
  const outFrac = Math.min(trimDist / l2, 0.45);
  // cutA = trim on incoming edge (prevV→gV), cutB = trim on outgoing edge (gV→nextV)
  const cutA = { x: gV.x + dx1 * inFrac, y: gV.y + dy1 * inFrac };
  const cutB = { x: gV.x + dx2 * outFrac, y: gV.y + dy2 * outFrac };

  // Draw continuous path: cutB → nextV → ... → prevV → cutA (skipping gapCorner)
  function drawEdges(lineW, lineColor, lineAlpha) {
    visual.lineStyle(lineW, lineColor, lineAlpha);
    visual.moveTo(cutB.x, cutB.y);
    let idx = nextIdx;
    for (let k = 0; k < N - 1; k++) {
      visual.lineTo(vertices[idx].x, vertices[idx].y);
      idx = (idx + 1) % N;
    }
    // idx is now gapCorner — draw to cutA instead of the vertex
    visual.lineTo(cutA.x, cutA.y);
  }

  drawEdges(thickness + 6, lighten(color, 40), 0.12);  // glow
  drawEdges(thickness, color, 1);                        // main wall
  drawEdges(thickness * 0.3, lighten(color, 55), 0.25);  // highlight

  // Rounded corners at non-gap vertices + end caps at gap opening
  visual.lineStyle(0);
  visual.beginFill(color);
  for (let i = 0; i < N; i++) {
    if (i === gapCorner) continue;
    visual.drawCircle(vertices[i].x, vertices[i].y, thickness / 2);
  }
  visual.drawCircle(cutA.x, cutA.y, thickness / 2);
  visual.drawCircle(cutB.x, cutB.y, thickness / 2);
  visual.endFill();

  visual.position.set(CX, CY);

  // --- Physics: trimmed bodies for edges meeting at gap corner, full bodies elsewhere ---
  const meta = [];

  function addEdgeBody(x1, y1, x2, y2) {
    const mx = (x1 + x2) / 2 + CX;
    const my = (y1 + y2) / 2 + CY;
    const len = Math.hypot(x2 - x1, y2 - y1) + 4;
    const edgeAngle = Math.atan2(y2 - y1, x2 - x1);
    const baseAngle = Math.atan2(my - CY, mx - CX);
    const dist = Math.hypot(mx - CX, my - CY);
    const body = Bodies.rectangle(mx, my, len, thickness + 2, {
      isStatic: true, angle: edgeAngle,
      friction: 0, restitution: 1.02, label: 'ring',
      chamfer: { radius: 2 },
    });
    meta.push({ body, baseAngle, radius: dist, edgeAngle });
    World.add(engine.world, body);
  }

  for (let i = 0; i < N; i++) {
    const v1 = vertices[i];
    const v2 = vertices[(i + 1) % N];
    if (i === prevIdx) {
      // Edge ending at gap corner: v1 → cutA (trimmed)
      addEdgeBody(v1.x, v1.y, cutA.x, cutA.y);
    } else if (i === gapCorner) {
      // Edge starting from gap corner: cutB → v2 (trimmed)
      addEdgeBody(cutB.x, cutB.y, v2.x, v2.y);
    } else {
      addEdgeBody(v1.x, v1.y, v2.x, v2.y);
    }
  }

  return { visual, meta };
}

// ══════════════════════════════════════════════════════
// Main Arena Component
// ══════════════════════════════════════════════════════
export { MODE_LABELS, ARENA_MODES };

export default forwardRef(function Arena({ onAliveCount, onRoundWinner, onEliminate, onModeChange, roundKey, isPaused }, ref) {
  const containerRef = useRef(null);
  const pixiAppRef = useRef(null);
  const engineRef = useRef(null);
  const runnerRef = useRef(null);
  const destroyedRef = useRef(false);
  const pausedRef = useRef(false);
  const arenaInternals = useRef(null);

  const cleanup = useCallback(() => {
    destroyedRef.current = true;
    if (runnerRef.current) {
      Runner.stop(runnerRef.current);
      runnerRef.current = null;
    }
    if (engineRef.current) {
      Events.off(engineRef.current);
      World.clear(engineRef.current.world, false);
      Engine.clear(engineRef.current);
      engineRef.current = null;
    }
    if (pixiAppRef.current) {
      pixiAppRef.current.ticker.stop();
      pixiAppRef.current.destroy(true, { children: true, texture: false, baseTexture: false });
      pixiAppRef.current = null;
    }
    const el = containerRef.current;
    if (el) {
      while (el.firstChild) el.removeChild(el.firstChild);
    }
  }, []);

  useEffect(() => {
    cleanup();
    destroyedRef.current = false;

    const el = containerRef.current;
    if (!el) return;

    const rafId = requestAnimationFrame(() => {
      if (destroyedRef.current) return;
      initArena(el);
    });

    return () => {
      cancelAnimationFrame(rafId);
      cleanup();
    };

    function initArena(el) {
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (W === 0 || H === 0) return;

      const CX = W / 2;
      const CY = H / 2;
      const RING_RADIUS = Math.min(W, H) * 0.42;

      // Pick arena mode for this round
      const mode = pickMode();
      if (onModeChange) onModeChange(mode);

      // --- PIXI ---
      const app = new PIXI.Application({
        width: W, height: H, backgroundAlpha: 0, antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true,
      });
      el.appendChild(app.view);
      app.view.style.width = '100%';
      app.view.style.height = '100%';
      app.view.style.display = 'block';
      pixiAppRef.current = app;

      // --- Matter.js ---
      const engine = Engine.create({
        gravity: { x: 0, y: 0 },
        enableSleeping: false,
      });
      engineRef.current = engine;
      const runner = Runner.create({ delta: 1000 / 60 });
      runnerRef.current = runner;
      Runner.run(runner, engine);

      // --- Radar circles ---
      {
        const radarGfx = new PIXI.Graphics();
        radarGfx.alpha = 0.1;
        for (let i = 1; i <= 4; i++) {
          radarGfx.lineStyle(0.8, 0xffffff);
          radarGfx.drawCircle(CX, CY, RING_RADIUS * (i / 4.5));
        }
        app.stage.addChild(radarGfx);
      }

      // ════════════════════════════════════════════
      // MODE-SPECIFIC: Walls, obstacles, visuals
      // ════════════════════════════════════════════
      let ringMeta = [];
      const ringVisuals = [];  // { gfx, dir: 1|-1 }
      const ringVisualContainer = new PIXI.Container();
      app.stage.addChild(ringVisualContainer);

      const obstacleContainer = new PIXI.Container();
      app.stage.addChild(obstacleContainer);
      const obstacleMeta = [];

      // Shrinking mode state
      let currentRadius = RING_RADIUS;
      let prevShrinkRadius = RING_RADIUS;
      let shrinkRate = 0;

      const MODE_COLORS = {
        ring: 0x708090, square: 0x4a90d9, hexagon: 0x50b87a,
        triangle: 0xd94a4a, star: 0xd4a017, spinning_cross: 0x708090,
        bumpers: 0x708090, double_ring: 0x6a5acd, blades: 0xb84a4a,
        shrinking: 0xcc3333,
      };
      const wallColor = MODE_COLORS[mode] || 0x708090;

      if (mode === 'ring') {
        const result = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.35, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(result.visual);
        ringVisuals.push({ gfx: result.visual, dir: 1 });
        ringMeta = result.meta;

      } else if (mode === 'square') {
        const result = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.35, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(result.visual);
        ringVisuals.push({ gfx: result.visual, dir: 1 });
        ringMeta = result.meta;

        const INNER_RADIUS = RING_RADIUS * 0.6;
        const innerVerts = getPolygonVerts(4, INNER_RADIUS, Math.PI / 4);
        const innerResult = buildSmoothShape(engine, CX, CY, innerVerts, -1, RING_THICKNESS, lighten(wallColor, 28));
        ringVisualContainer.addChild(innerResult.visual);
        ringVisuals.push({ gfx: innerResult.visual, dir: -1 });
        innerResult.meta.forEach((m) => { m.inner = true; });
        ringMeta = ringMeta.concat(innerResult.meta);

      } else if (mode === 'hexagon') {
        const result = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.35, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(result.visual);
        ringVisuals.push({ gfx: result.visual, dir: 1 });
        ringMeta = result.meta;

        const INNER_RADIUS = RING_RADIUS * 0.6;
        const innerVerts = getPolygonVerts(6, INNER_RADIUS, 0);
        const innerResult = buildSmoothShape(engine, CX, CY, innerVerts, -1, RING_THICKNESS, lighten(wallColor, 28));
        ringVisualContainer.addChild(innerResult.visual);
        ringVisuals.push({ gfx: innerResult.visual, dir: -1 });
        innerResult.meta.forEach((m) => { m.inner = true; });
        ringMeta = ringMeta.concat(innerResult.meta);

      } else if (mode === 'triangle') {
        const result = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.35, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(result.visual);
        ringVisuals.push({ gfx: result.visual, dir: 1 });
        ringMeta = result.meta;

        const INNER_RADIUS = RING_RADIUS * 0.6;
        const innerVerts = getPolygonVerts(3, INNER_RADIUS, 0);
        const innerResult = buildSmoothShape(engine, CX, CY, innerVerts, -1, RING_THICKNESS, lighten(wallColor, 28));
        ringVisualContainer.addChild(innerResult.visual);
        ringVisuals.push({ gfx: innerResult.visual, dir: -1 });
        innerResult.meta.forEach((m) => { m.inner = true; });
        ringMeta = ringMeta.concat(innerResult.meta);

      } else if (mode === 'star') {
        const result = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.35, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(result.visual);
        ringVisuals.push({ gfx: result.visual, dir: 1 });
        ringMeta = result.meta;

        const INNER_RADIUS = RING_RADIUS * 0.6;
        const innerVerts = getStarVerts(5, INNER_RADIUS, INNER_RADIUS * 0.5);
        const innerResult = buildSmoothShape(engine, CX, CY, innerVerts, -1, RING_THICKNESS, lighten(wallColor, 28));
        ringVisualContainer.addChild(innerResult.visual);
        ringVisuals.push({ gfx: innerResult.visual, dir: -1 });
        innerResult.meta.forEach((m) => { m.inner = true; });
        ringMeta = ringMeta.concat(innerResult.meta);

      } else if (mode === 'spinning_cross') {
        const result = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.35, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(result.visual);
        ringVisuals.push({ gfx: result.visual, dir: 1 });
        ringMeta = result.meta;

        // Spinning cross arms in center
        const ARM_LENGTH = RING_RADIUS * 0.65;
        const ARM_THICKNESS = 10;
        for (let i = 0; i < 4; i++) {
          const angle = (Math.PI / 2) * i;
          const ax = CX + Math.cos(angle) * ARM_LENGTH * 0.5;
          const ay = CY + Math.sin(angle) * ARM_LENGTH * 0.5;
          const arm = Bodies.rectangle(ax, ay, ARM_LENGTH, ARM_THICKNESS, {
            isStatic: true, angle, friction: 0, restitution: 1.2, label: 'obstacle',
            chamfer: { radius: 4 },
          });
          World.add(engine.world, arm);

          const gfx = new PIXI.Graphics();
          gfx.beginFill(0xff4444);
          gfx.drawRoundedRect(-ARM_LENGTH / 2, -ARM_THICKNESS / 2, ARM_LENGTH, ARM_THICKNESS, 5);
          gfx.endFill();
          gfx.beginFill(0xff8888, 0.5);
          gfx.drawRoundedRect(-ARM_LENGTH / 2 + 2, -ARM_THICKNESS / 2 + 2, ARM_LENGTH - 4, ARM_THICKNESS - 4, 4);
          gfx.endFill();
          gfx.position.set(ax, ay);
          gfx.rotation = angle;
          obstacleContainer.addChild(gfx);

          obstacleMeta.push({ body: arm, gfx, baseAngle: angle, dist: ARM_LENGTH * 0.5, type: 'cross' });
        }

      } else if (mode === 'bumpers') {
        const result = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.35, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(result.visual);
        ringVisuals.push({ gfx: result.visual, dir: 1 });
        ringMeta = result.meta;

        // Bouncy bumpers inside
        const BUMPER_R = RING_RADIUS * 0.12;
        const bumperPositions = [
          { x: CX, y: CY },
          { x: CX - RING_RADIUS * 0.35, y: CY - RING_RADIUS * 0.25 },
          { x: CX + RING_RADIUS * 0.35, y: CY - RING_RADIUS * 0.25 },
          { x: CX - RING_RADIUS * 0.3, y: CY + RING_RADIUS * 0.3 },
          { x: CX + RING_RADIUS * 0.3, y: CY + RING_RADIUS * 0.3 },
        ];
        bumperPositions.forEach((pos) => {
          const bumper = Bodies.circle(pos.x, pos.y, BUMPER_R, {
            isStatic: true, restitution: 1.5, friction: 0, label: 'bumper',
          });
          World.add(engine.world, bumper);

          const gfx = new PIXI.Graphics();
          gfx.beginFill(0xff6600, 0.3);
          gfx.drawCircle(0, 0, BUMPER_R + 3);
          gfx.endFill();
          gfx.beginFill(0xff8800);
          gfx.drawCircle(0, 0, BUMPER_R);
          gfx.endFill();
          gfx.beginFill(0xffcc44, 0.6);
          gfx.drawCircle(-BUMPER_R * 0.25, -BUMPER_R * 0.25, BUMPER_R * 0.5);
          gfx.endFill();
          gfx.position.set(pos.x, pos.y);
          obstacleContainer.addChild(gfx);
          obstacleMeta.push({ body: bumper, gfx, type: 'bumper' });
        });

      } else if (mode === 'double_ring') {
        const outerResult = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.35, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(outerResult.visual);
        ringVisuals.push({ gfx: outerResult.visual, dir: 1 });
        ringMeta = outerResult.meta;

        const INNER_RADIUS = RING_RADIUS * 0.6;
        const innerResult = buildSmoothRing(engine, CX, CY, INNER_RADIUS, 0.5, RING_THICKNESS, 0x8a6acd);
        ringVisualContainer.addChild(innerResult.visual);
        ringVisuals.push({ gfx: innerResult.visual, dir: -1 });
        innerResult.meta.forEach((m) => { m.inner = true; });
        ringMeta = ringMeta.concat(innerResult.meta);

      } else if (mode === 'blades') {
        const result = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.35, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(result.visual);
        ringVisuals.push({ gfx: result.visual, dir: 1 });
        ringMeta = result.meta;

        // 3 blades at 120° apart, passing through center
        const BLADE_LENGTH = RING_RADIUS * 1.3;
        const BLADE_THICKNESS = 8;
        for (let i = 0; i < 3; i++) {
          const angle = (Math.PI * 2 / 3) * i;
          const blade = Bodies.rectangle(CX, CY, BLADE_LENGTH, BLADE_THICKNESS, {
            isStatic: true, angle, friction: 0, restitution: 1.2, label: 'obstacle',
            chamfer: { radius: 3 },
          });
          World.add(engine.world, blade);

          const gfx = new PIXI.Graphics();
          gfx.beginFill(0xcc4444);
          gfx.drawRoundedRect(-BLADE_LENGTH / 2, -BLADE_THICKNESS / 2, BLADE_LENGTH, BLADE_THICKNESS, 4);
          gfx.endFill();
          gfx.beginFill(0xff6666, 0.4);
          gfx.drawRoundedRect(-BLADE_LENGTH / 2 + 3, -BLADE_THICKNESS / 2 + 2, BLADE_LENGTH - 6, BLADE_THICKNESS - 4, 3);
          gfx.endFill();
          gfx.position.set(CX, CY);
          gfx.rotation = angle;
          obstacleContainer.addChild(gfx);

          obstacleMeta.push({ body: blade, gfx, baseAngle: angle, type: 'blade' });
        }

      } else if (mode === 'shrinking') {
        const result = buildSmoothRing(engine, CX, CY, RING_RADIUS, 0.8, RING_THICKNESS, wallColor);
        ringVisualContainer.addChild(result.visual);
        ringVisuals.push({ gfx: result.visual, dir: 1 });
        ringMeta = result.meta;
        currentRadius = RING_RADIUS;
        shrinkRate = 0.15;
      }

      // --- Elimination boundary ---
      {
        const wallDist = RING_RADIUS + 100;
        const wallLen = (RING_RADIUS + 100) * 4;
        const wallThk = 300;
        World.add(engine.world, [
          Bodies.rectangle(CX, CY - wallDist - wallThk / 2, wallLen, wallThk, { isStatic: true, isSensor: true, label: 'eliminator' }),
          Bodies.rectangle(CX, CY + wallDist + wallThk / 2, wallLen, wallThk, { isStatic: true, isSensor: true, label: 'eliminator' }),
          Bodies.rectangle(CX - wallDist - wallThk / 2, CY, wallThk, wallLen, { isStatic: true, isSensor: true, label: 'eliminator' }),
          Bodies.rectangle(CX + wallDist + wallThk / 2, CY, wallThk, wallLen, { isStatic: true, isSensor: true, label: 'eliminator' }),
        ]);
      }

      // --- Spawn flags ---
      const flagContainer = new PIXI.Container();
      app.stage.addChild(flagContainer);

      const shuffled = [...FLAGS].sort(() => Math.random() - 0.5);
      const bodies = [];
      const spriteData = [];
      const eliminatedSet = new Set();
      let alive = TOTAL_FLAGS;
      let roundEnded = false;
      let lastTick = 0;

      shuffled.forEach((flag, idx) => {
        let x, y, vx, vy;

        {
          const spawnR = RING_RADIUS * 0.6;
          const a = (idx / TOTAL_FLAGS) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
          const r = Math.random() * spawnR * 0.7 + 10;
          x = CX + Math.cos(a) * r;
          y = CY + Math.sin(a) * r;
          const speed = 2 + Math.random() * 3;
          const vAngle = Math.random() * Math.PI * 2;
          vx = Math.cos(vAngle) * speed;
          vy = Math.sin(vAngle) * speed;
        }

        const body = Bodies.rectangle(x, y, FLAG_W, FLAG_H, {
          restitution: 1.02,
          friction: 0,
          frictionAir: 0,
          frictionStatic: 0,
          density: 0.0008,
          inertia: Infinity,
          inverseInertia: 0,
          angle: Math.random() * Math.PI * 2,
          label: `flag_${flag.code}`,
          slop: 0,
        });
        Body.setVelocity(body, { x: vx, y: vy });
        World.add(engine.world, body);
        bodies.push(body);

        const shadow = new PIXI.Graphics();
        shadow.beginFill(0x000000, 0.2);
        shadow.drawRoundedRect(-FLAG_W / 2, -FLAG_H / 2, FLAG_W, FLAG_H, 2);
        shadow.endFill();
        flagContainer.addChild(shadow);

        const sprite = PIXI.Sprite.from(getFlagImageUrl(flag.code));
        sprite.anchor.set(0.5);
        sprite.width = FLAG_W;
        sprite.height = FLAG_H;
        flagContainer.addChild(sprite);

        spriteData.push({ sprite, shadow, code: flag.code });
      });

      onAliveCount(TOTAL_FLAGS);

      arenaInternals.current = {
        bodies, spriteData, eliminatedSet, engine, CX, CY, RING_RADIUS, mode,
        getAlive: () => alive, setAlive: (v) => { alive = v; },
        getRoundEnded: () => roundEnded,
      };

      function eliminateFlag(flagBody) {
        if (eliminatedSet.has(flagBody.id) || roundEnded) return;
        eliminatedSet.add(flagBody.id);
        World.remove(engine.world, flagBody);

        const idx = bodies.indexOf(flagBody);
        if (idx !== -1 && spriteData[idx]) {
          spriteData[idx].sprite.visible = false;
          spriteData[idx].shadow.visible = false;
          onEliminate(spriteData[idx].code);
        }
        playEliminate();

        alive -= 1;
        const now = performance.now();
        if (now - lastTick > 50) {
          lastTick = now;
          onAliveCount(Math.max(0, alive));
        }

        if (alive <= 1 && !roundEnded) {
          roundEnded = true;
          onAliveCount(Math.max(0, alive));
          if (runnerRef.current) Runner.stop(runnerRef.current);
          if (pixiAppRef.current) pixiAppRef.current.ticker.stop();
          const survivorIdx = bodies.findIndex((b) => !eliminatedSet.has(b.id));
          onRoundWinner(survivorIdx !== -1 ? spriteData[survivorIdx].code : null);
        }
      }

      // --- AGITATOR ---
      {
        const MIN_SPEED = 1.5;
        const AGITATE_FORCE = 0.00004;
        const MAX_SPEED = 12;
        Events.on(engine, 'beforeUpdate', () => {
          if (roundEnded || destroyedRef.current) return;
          for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            if (eliminatedSet.has(b.id)) continue;
            const vx = b.velocity.x;
            const vy = b.velocity.y;
            const speed = Math.sqrt(vx * vx + vy * vy);
            if (speed < MIN_SPEED) {
              const kickAngle = Math.random() * Math.PI * 2;
              Body.applyForce(b, b.position, {
                x: Math.cos(kickAngle) * AGITATE_FORCE,
                y: Math.sin(kickAngle) * AGITATE_FORCE,
              });
            }
            // Shrinking mode: push flags outward when ring < 60%
            if (mode === 'shrinking' && currentRadius < RING_RADIUS * 0.6) {
              const dx = b.position.x - CX;
              const dy = b.position.y - CY;
              const dist = Math.sqrt(dx * dx + dy * dy) || 1;
              const pushStrength = 0.00006 * (1 - currentRadius / RING_RADIUS);
              Body.applyForce(b, b.position, {
                x: (dx / dist) * pushStrength,
                y: (dy / dist) * pushStrength,
              });
            }
            if (speed > MAX_SPEED) {
              const scale = MAX_SPEED / speed;
              Body.setVelocity(b, { x: vx * scale, y: vy * scale });
            }
          }
        });
      }

      // Collision-based elimination + bounce sound
      Events.on(engine, 'collisionStart', (event) => {
        if (roundEnded || destroyedRef.current) return;
        let hasElim = false;
        for (const pair of event.pairs) {
          let flagBody = null;
          if (pair.bodyA.label === 'eliminator' && pair.bodyB.label?.startsWith('flag_')) flagBody = pair.bodyB;
          else if (pair.bodyB.label === 'eliminator' && pair.bodyA.label?.startsWith('flag_')) flagBody = pair.bodyA;
          if (flagBody) { eliminateFlag(flagBody); hasElim = true; }
        }
        if (!hasElim) playBounce();
      });

      // Distance-based safety-net elimination
      {
        const fixedElimRadiusSq = (RING_RADIUS + 150) * (RING_RADIUS + 150);
        Events.on(engine, 'afterUpdate', () => {
          if (roundEnded || destroyedRef.current) return;
          const elimR = mode === 'shrinking' ? currentRadius + 30 : RING_RADIUS + 150;
          const elimRadiusSq = elimR * elimR;
          for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            if (eliminatedSet.has(b.id)) continue;
            const dx = b.position.x - CX;
            const dy = b.position.y - CY;
            if (dx * dx + dy * dy > elimRadiusSq) {
              eliminateFlag(b);
            }
          }
        });
      }

      // --- Sparkles ---
      const sparkleContainer = new PIXI.Container();
      app.stage.addChild(sparkleContainer);
      const sparkles = [];
      for (let i = 0; i < 25; i++) {
        const g = new PIXI.Graphics();
        g.beginFill(0xffffff, 0.3 + Math.random() * 0.6);
        g.drawCircle(0, 0, 0.6 + Math.random() * 1.5);
        g.endFill();
        g.position.set(Math.random() * W, Math.random() * H);
        sparkleContainer.addChild(g);
        sparkles.push({ gfx: g, phase: Math.random() * Math.PI * 2, bx: g.position.x, by: g.position.y });
      }

      // --- Main render loop ---
      let time = 0;
      let ringAngle = 0;
      let crossAngle = 0;
      const CROSS_SPEED = 0.012;

      app.ticker.add((delta) => {
        if (destroyedRef.current) return;
        time += delta;

        // ── Rotate ring walls ──
        if (ringMeta.length > 0) {
          ringAngle += ROTATION_SPEED * delta;

          if (mode === 'shrinking' && !roundEnded) {
            currentRadius = Math.max(RING_RADIUS * 0.15, currentRadius - shrinkRate * delta);
            const scaleRatio = currentRadius / prevShrinkRadius;
            if (Math.abs(scaleRatio - 1) > 0.0001) {
              ringMeta.forEach(({ body }) => {
                Body.scale(body, scaleRatio, scaleRatio);
              });
              prevShrinkRadius = currentRadius;
            }
          }

          const gfxScale = mode === 'shrinking' ? currentRadius / RING_RADIUS : 1;

          // Rotate visuals as single smooth shapes
          for (const rv of ringVisuals) {
            rv.gfx.rotation = ringAngle * rv.dir;
            if (mode === 'shrinking') rv.gfx.scale.set(gfxScale);
          }

          // Rotate physics bodies
          ringMeta.forEach(({ body, baseAngle, radius: origRadius, edgeAngle, inner }) => {
            const r = mode === 'shrinking' ? (origRadius / RING_RADIUS) * currentRadius : origRadius;
            const dir = inner ? -1 : 1;
            const newA = baseAngle + ringAngle * dir;
            Body.setPosition(body, { x: CX + Math.cos(newA) * r, y: CY + Math.sin(newA) * r });
            Body.setAngle(body, edgeAngle + ringAngle * dir);
          });
        }

        // ── Spinning cross update ──
        if (mode === 'spinning_cross' && !roundEnded) {
          crossAngle += CROSS_SPEED * delta;
          obstacleMeta.forEach(({ body, gfx, baseAngle, dist, type }) => {
            if (type !== 'cross') return;
            const newA = baseAngle + crossAngle;
            Body.setPosition(body, {
              x: CX + Math.cos(newA) * dist,
              y: CY + Math.sin(newA) * dist,
            });
            Body.setAngle(body, newA);
            Body.setVelocity(body, {
              x: -Math.sin(newA) * dist * CROSS_SPEED * 2,
              y: Math.cos(newA) * dist * CROSS_SPEED * 2,
            });
            gfx.position.set(body.position.x, body.position.y);
            gfx.rotation = body.angle;
          });
        }

        // ── Blades rotation ──
        if (mode === 'blades' && !roundEnded) {
          crossAngle += CROSS_SPEED * delta;
          obstacleMeta.forEach(({ body, gfx, baseAngle, type }) => {
            if (type !== 'blade') return;
            const newA = baseAngle + crossAngle;
            Body.setAngle(body, newA);
            Body.setPosition(body, { x: CX, y: CY });
            gfx.rotation = newA;
          });
        }

        // ── Sync flag sprites ──
        for (let i = 0; i < spriteData.length; i++) {
          const { sprite, shadow } = spriteData[i];
          if (!sprite.visible) continue;
          const b = bodies[i];
          sprite.position.set(b.position.x, b.position.y);
          sprite.rotation = b.angle;
          shadow.position.set(b.position.x + 1.5, b.position.y + 1.5);
          shadow.rotation = b.angle;
        }

        // ── Sparkle float ──
        for (const s of sparkles) {
          s.gfx.alpha = 0.15 + Math.sin(time * 0.04 + s.phase) * 0.5;
          s.gfx.position.y = s.by + Math.sin(time * 0.02 + s.phase) * 6;
          s.gfx.position.x = s.bx + Math.cos(time * 0.018 + s.phase) * 3;
        }
      });
    }
  }, [roundKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Expose respawnFlag via ref
  useImperativeHandle(ref, () => ({
    respawnFlag(code) {
      const internals = arenaInternals.current;
      if (!internals || internals.getRoundEnded()) return false;
      const { bodies, spriteData, eliminatedSet, engine, CX, CY, RING_RADIUS, mode: arenaMode } = internals;

      const idx = spriteData.findIndex((s) => s.code === code);
      if (idx === -1) return false;
      const body = bodies[idx];
      if (!eliminatedSet.has(body.id)) return false;

      eliminatedSet.delete(body.id);

      {
        const spawnR = RING_RADIUS * 0.3;
        const angle = Math.random() * Math.PI * 2;
        const r = Math.random() * spawnR;
        Body.setPosition(body, { x: CX + Math.cos(angle) * r, y: CY + Math.sin(angle) * r });
        const speed = 2 + Math.random() * 3;
        const vAngle = Math.random() * Math.PI * 2;
        Body.setVelocity(body, { x: Math.cos(vAngle) * speed, y: Math.sin(vAngle) * speed });
      }
      Body.setAngle(body, Math.random() * Math.PI * 2);
      World.add(engine.world, body);

      spriteData[idx].sprite.visible = true;
      spriteData[idx].shadow.visible = true;

      // Spawn glow effect — bright flash that fades out
      const glow = new PIXI.Graphics();
      const px = body.position.x;
      const py = body.position.y;
      glow.beginFill(0xffff00, 0.7);
      glow.drawCircle(px, py, 20);
      glow.endFill();
      const app = pixiAppRef.current;
      if (app) {
        app.stage.addChild(glow);
        let life = 1.0;
        const fadeOut = () => {
          life -= 0.05;
          glow.alpha = life;
          if (life <= 0) {
            app.stage.removeChild(glow);
            glow.destroy();
            app.ticker.remove(fadeOut);
          }
        };
        app.ticker.add(fadeOut);
      }

      const newAlive = internals.getAlive() + 1;
      internals.setAlive(newAlive);
      onAliveCount(newAlive);
      return true;
    },
  }), [onAliveCount]);

  // Pause / Resume effect
  useEffect(() => {
    pausedRef.current = isPaused;
    if (isPaused) {
      if (runnerRef.current && engineRef.current) Runner.stop(runnerRef.current);
      if (pixiAppRef.current) pixiAppRef.current.ticker.stop();
    } else {
      if (runnerRef.current && engineRef.current) Runner.run(runnerRef.current, engineRef.current);
      if (pixiAppRef.current) pixiAppRef.current.ticker.start();
    }
  }, [isPaused]);

  return (
    <div
      ref={containerRef}
      className="w-full relative"
      style={{ aspectRatio: '1 / 1' }}
    />
  );
});
