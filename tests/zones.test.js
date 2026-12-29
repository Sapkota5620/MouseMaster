import { describe, it, expect } from 'vitest';
import {
  LAYOUTS,
  layoutZones,
  presetsFromLayout,
  generalPresets,
  rectFromPoints,
} from '../background/zones.js';
import { computeMapLayout, canvasToScreen } from '../options/map.js';

const bounds = { left: 0, top: 0, width: 1920, height: 1080 };

describe('layoutZones', () => {
  for (const l of LAYOUTS) {
    it(`${l.id}: produces ${l.zoneCount} integer zones tiling the bounds exactly`, () => {
      const zones = layoutZones(l.id, bounds);
      expect(zones).toHaveLength(l.zoneCount);
      let area = 0;
      for (const z of zones) {
        for (const k of ['left', 'top', 'width', 'height'])
          expect(Number.isInteger(z[k])).toBe(true);
        expect(z.left).toBeGreaterThanOrEqual(0);
        expect(z.top).toBeGreaterThanOrEqual(0);
        expect(z.left + z.width).toBeLessThanOrEqual(1920);
        expect(z.top + z.height).toBeLessThanOrEqual(1080);
        area += z.width * z.height;
      }
      // tiling: zones cover (near) the full area — rounding tolerance per zone
      expect(area).toBeGreaterThan(1920 * 1080 - l.zoneCount * 1920);
      expect(area).toBeLessThanOrEqual(1920 * 1080 + l.zoneCount * 1920);
    });
  }

  it('columns-2 splits at half width', () => {
    expect(layoutZones('columns-2', bounds)).toEqual([
      { left: 0, top: 0, width: 960, height: 1080 },
      { left: 960, top: 0, width: 960, height: 1080 },
    ]);
  });

  it('focus gives wide sides, narrow center', () => {
    const [a, b, c] = layoutZones('focus', bounds);
    expect(b.width).toBeLessThan(a.width);
    expect(a.width).toBe(c.width);
  });

  it('offset bounds are respected (second monitor)', () => {
    const zones = layoutZones('columns-2', { left: 1920, top: -300, width: 1920, height: 1080 });
    expect(zones[0].left).toBe(1920);
    expect(zones[1].left).toBe(2880);
    expect(zones[0].top).toBe(-300);
  });

  it('unknown layout throws', () => {
    expect(() => layoutZones('nope', bounds)).toThrow(/Unknown layout/);
  });
});

describe('presetsFromLayout', () => {
  it('names zones base 1..N with ids and bounds offset', () => {
    const makeId = () => 'x1';
    const ps = presetsFromLayout('columns-2', 'Split', bounds, makeId);
    expect(ps.map((p) => p.name)).toEqual(['Split 1', 'Split 2']);
    expect(ps[0]).toMatchObject({ id: 'x1', offset: { x: 0, y: 0 } });
  });
});

describe('generalPresets', () => {
  it('returns exactly 5 valid presets (Full + halves + thirds) anchored to bounds', () => {
    const ps = generalPresets({ left: 100, top: 50, width: 1920, height: 1080 }, () => 'g');
    expect(ps).toHaveLength(5);
    expect(ps.map((p) => p.name)).toEqual([
      'Full',
      'Left half',
      'Right half',
      'Left 2/3',
      'Right 1/3',
    ]);
    for (const p of ps) {
      expect(p.offset).toEqual({ x: 100, y: 50 });
      expect(p.left).toBeGreaterThanOrEqual(100);
      expect(p.left + p.width).toBeLessThanOrEqual(2020);
      expect(p.width).toBeGreaterThanOrEqual(100);
      expect(p.height).toBe(1080);
    }
    // Left 2/3 + Right 1/3 tile the full width
    const l = ps.find((p) => p.name === 'Left 2/3'),
      r = ps.find((p) => p.name === 'Right 1/3');
    expect(r.left).toBe(l.left + l.width);
  });
});

describe('rectFromPoints', () => {
  it('normalizes reversed drags', () => {
    expect(rectFromPoints({ x: 100, y: 200 }, { x: 40, y: 50 })).toEqual({
      left: 40,
      top: 50,
      width: 60,
      height: 150,
    });
  });
});

describe('map coordinate round-trip', () => {
  it('canvasToScreen inverts computeMapLayout', () => {
    const rects = [{ id: 'a', ...bounds }];
    const layout = computeMapLayout(rects, 640, 280);
    const p = canvasToScreen(layout, layout.pad, layout.pad);
    expect(Math.round(p.x)).toBe(0);
    expect(Math.round(p.y)).toBe(0);
    const far = canvasToScreen(
      layout,
      layout.pad + 1920 * layout.scale,
      layout.pad + 1080 * layout.scale,
    );
    expect(Math.round(far.x)).toBe(1920);
    expect(Math.round(far.y)).toBe(1080);
  });
  it('empty presets + explicit bounds anchors to bounds', () => {
    const layout = computeMapLayout([], 640, 280, 16, {
      left: 1920,
      top: 0,
      width: 3840,
      height: 1200,
    });
    expect(layout.offsetX).toBe(1920);
    const p = canvasToScreen(layout, layout.pad, layout.pad);
    expect(Math.round(p.x)).toBe(1920);
  });
  it('bounds + far-away presets union: every box lands on the canvas', () => {
    const bounds = { left: 0, top: 0, width: 1920, height: 1080 };
    const rects = [
      { id: 'a', left: 0, top: 0, width: 1920, height: 1080 },
      { id: 'b', left: 1920, top: 0, width: 2560, height: 1440 }, // second monitor
    ];
    const layout = computeMapLayout(rects, 640, 280, 16, bounds);
    for (const box of layout.boxes) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.w).toBeLessThanOrEqual(640 + 0.001);
      expect(box.y + box.h).toBeLessThanOrEqual(280 + 0.001);
    }
    // preset left of primary (negative coords) also stays visible
    const l2 = computeMapLayout(
      [{ id: 'c', left: -2560, top: 0, width: 2560, height: 1440 }, ...rects],
      640,
      280,
      16,
      bounds,
    );
    expect(l2.offsetX).toBeLessThanOrEqual(-2560);
    expect(l2.boxes.find((b) => b.id === 'c').x).toBeGreaterThanOrEqual(0);
  });
});
