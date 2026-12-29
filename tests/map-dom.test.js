// @vitest-environment jsdom
// Smoke test for the interactive canvas layer (createMap): stubs 2d context,
// verifies draw calls, pointer round-trips, and hit/preview mapping.
import { describe, it, expect, beforeEach } from 'vitest';
import { createMap } from '../options/map.js';

function fakeCtx() {
  const ops = [];
  const handler = {
    get(_, prop) {
      if (prop === 'ops') return ops;
      return (...args) => ops.push([prop, ...args]);
    },
    set() {
      return true;
    },
  };
  return new Proxy({}, handler);
}

let canvas, ctx;
beforeEach(() => {
  ctx = fakeCtx();
  canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 280;
  canvas.getContext = () => ctx;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 280 });
});

const presets = [
  { id: 'a', name: 'Main', left: 0, top: 0, width: 1920, height: 1080 },
  { id: 'b', name: 'Side', left: 1920, top: 0, width: 1280, height: 1024 },
];

describe('createMap (jsdom)', () => {
  it('renders presets + bounds without throwing and issues fill/stroke ops', () => {
    const m = createMap(canvas);
    m.setPresets(presets);
    m.setBounds({ left: 0, top: 0, width: 3200, height: 1080 });
    m.redraw([]);
    const names = ctx.ops.map(([op]) => op);
    expect(names).toContain('fillRect');
    expect(names).toContain('strokeRect');
    expect(names).toContain('fillText'); // preset labels drawn
  });

  it('pointer position round-trips to screen coordinates', () => {
    const m = createMap(canvas);
    const bounds = { left: 100, top: 50, width: 1920, height: 1080 };
    m.setPresets([]);
    m.setBounds(bounds);
    const ev = { clientX: 16, clientY: 16 }; // exactly at pad → bounds origin
    const p = m.toScreen(ev);
    expect(Math.round(p.x)).toBe(100);
    expect(Math.round(p.y)).toBe(50);
  });

  it('hitPreset returns the preset under a pointer inside its box', () => {
    const m = createMap(canvas);
    m.setPresets(presets);
    m.setBounds({ left: 0, top: 0, width: 3200, height: 1080 });
    m.redraw([]);
    const l = { pad: 16, scale: (640 - 32) / 3200, offsetX: 0, offsetY: 0 };
    // center of preset 'a' (screen 960,540) -> canvas coords
    const cx = l.pad + 960 * l.scale;
    const cy = l.pad + 540 * l.scale;
    const hit = m.hitPreset({ clientX: cx, clientY: cy });
    expect(hit?.id).toBe('a');
  });

  it('previewBoxes converts screen rects to canvas boxes', () => {
    const m = createMap(canvas);
    m.setPresets(presets);
    m.setBounds({ left: 0, top: 0, width: 3200, height: 1080 });
    const boxes = m.previewBoxes([{ left: 0, top: 0, width: 1600, height: 1080 }]);
    expect(boxes[0].x).toBeCloseTo(16, 5);
    expect(boxes[0].w).toBeCloseTo(1600 * ((640 - 32) / 3200), 1);
  });
});
