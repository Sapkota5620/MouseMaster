import { describe, it, expect } from 'vitest';
import { computeMapLayout, hitTest } from '../options/map.js';

const rects = [
  { id: 'a', left: 0, top: 0, width: 1920, height: 1080 },
  { id: 'b', left: 1920, top: 200, width: 960, height: 1040 },
];

describe('computeMapLayout', () => {
  it('scales bounding box of all presets into the canvas with padding', () => {
    const l = computeMapLayout(rects, 640, 280);
    const totalW = 2880,
      totalH = 1240; // 1920+960 wide; 200+1040 tall
    expect(l.scale).toBeCloseTo(Math.min((640 - 32) / totalW, (280 - 32) / totalH));
    expect(l.boxes).toHaveLength(2);
    expect(l.boxes[0]).toMatchObject({ x: expect.any(Number), w: expect.any(Number) });
  });
  it('handles negative coordinates (monitor left of primary)', () => {
    const l = computeMapLayout(
      [{ id: 'c', left: -2560, top: -300, width: 2560, height: 1440 }],
      640,
      280,
    );
    expect(l.boxes[0].x).toBeGreaterThanOrEqual(0);
    expect(l.boxes[0].x + l.boxes[0].w).toBeLessThanOrEqual(640);
  });
  it('single tiny preset still maps inside canvas', () => {
    const l = computeMapLayout([{ id: 'd', left: 5, top: 5, width: 10, height: 10 }], 640, 280);
    expect(Number.isFinite(l.scale)).toBe(true);
    expect(l.boxes[0].w).toBeGreaterThan(0);
  });
});

describe('hitTest', () => {
  const box = { id: 'a', x: 10, y: 20, w: 100, h: 50 };
  it('returns the box containing the point', () => {
    expect(hitTest([box], 15, 25)?.id).toBe('a');
  });
  it('returns null outside', () => {
    expect(hitTest([box], 9, 25)).toBeNull();
    expect(hitTest([box], 111, 25)).toBeNull();
  });
});
