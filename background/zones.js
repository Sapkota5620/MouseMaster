// FancyZones-style layout generator. Pure math in "screen space" (the same
// units as presets). The options screen-map converts between canvas px and
// screen px, so every template below is testable without a canvas.

export const LAYOUTS = [
  { id: 'grid-2', name: 'Grid 2×2', zoneCount: 4 },
  { id: 'grid-3', name: 'Grid 3×3', zoneCount: 9 },
  { id: 'columns-2', name: 'Columns 2', zoneCount: 2 },
  { id: 'columns-3', name: 'Columns 3', zoneCount: 3 },
  { id: 'columns-4', name: 'Columns 4', zoneCount: 4 },
  { id: 'rows-2', name: 'Rows 2', zoneCount: 2 },
  { id: 'focus', name: 'Focus (3:2:3)', zoneCount: 3 },
  { id: 'left-thirds', name: 'Left + thirds', zoneCount: 3 },
];

// bounds: {left, top, width, height}. Returns zones [{left,top,width,height}]
export function layoutZones(layoutId, bounds) {
  const { left: x, top: y, width: w, height: h } = bounds;
  const col = (i, n) => {
    const cw = w / n;
    return {
      left: x + Math.round(i * cw),
      top: y,
      width: Math.round((i + 1) * cw) - Math.round(i * cw),
      height: h,
    };
  };
  switch (layoutId) {
    case 'columns-2':
      return [col(0, 2), col(1, 2)];
    case 'columns-3':
      return [col(0, 3), col(1, 3), col(2, 3)];
    case 'columns-4':
      return [col(0, 4), col(1, 4), col(2, 4), col(3, 4)];
    case 'rows-2':
      return [
        { left: x, top: y, width: w, height: Math.round(h / 2) },
        { left: x, top: y + Math.round(h / 2), width: w, height: h - Math.round(h / 2) },
      ];
    case 'grid-2': {
      const zones = [];
      const rh = Math.round(h / 2);
      for (const [ri, top] of [y, y + rh].entries()) {
        for (let c = 0; c < 2; c++) {
          const z = col(c, 2);
          zones.push({ ...z, top, height: ri === 0 ? rh : h - rh });
        }
      }
      return zones;
    }
    case 'grid-3': {
      const zones = [];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const z = col(c, 3);
          const rh = h / 3;
          zones.push({
            ...z,
            top: y + Math.round(r * rh),
            height: Math.round((r + 1) * rh) - Math.round(r * rh),
          });
        }
      }
      return zones;
    }
    case 'focus': {
      // 3/8 + 2/8 + 3/8
      const a = Math.round((w * 3) / 8),
        b = Math.round((w * 5) / 8);
      return [
        { left: x, top: y, width: a, height: h },
        { left: x + a, top: y, width: b - a, height: h },
        { left: x + b, top: y, width: w - b, height: h },
      ];
    }
    case 'left-thirds': {
      // big left 2/3, right column split in 3? -> left + 2 stacked
      const lw = Math.round((w * 2) / 3),
        hh = Math.round(h / 2);
      return [
        { left: x, top: y, width: lw, height: h },
        { left: x + lw, top: y, width: w - lw, height: hh },
        { left: x + lw, top: y + hh, width: w - lw, height: h - hh },
      ];
    }
    default:
      throw new Error(`Unknown layout: ${layoutId}`);
  }
}

// Five sensible starting presets across the given bounds (like a general
// multi-monitor / ultrawide setup). bounds: {left, top, width, height}
export function generalPresets(bounds, makeId) {
  const { left: x, top: y, width: w, height: h } = bounds;
  const half = Math.round(w / 2);
  const twoThirds = Math.round((w * 2) / 3);
  const mk = (name, left, top, width, height) => ({
    id: makeId(),
    name,
    offset: { x, y },
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(width),
    height: Math.round(height),
  });
  return [
    mk('Full', x, y, w, h),
    mk('Left half', x, y, half, h),
    mk('Right half', x + half, y, w - half, h),
    mk('Left 2/3', x, y, twoThirds, h),
    mk('Right 1/3', x + twoThirds, y, w - twoThirds, h),
  ];
}

// Names for generated zones, e.g. presetsFromLayout('columns-2', 'Desktop', bounds)
export function presetsFromLayout(layoutId, baseName, bounds, makeId) {
  return layoutZones(layoutId, bounds).map((z, i) => ({
    ...z,
    id: makeId(),
    name: `${baseName} ${i + 1}`,
    offset: bounds ? { x: bounds.left, y: bounds.top } : null,
  }));
}

// Normalize a drag rectangle (canvas or screen coords, any corner order).
export function rectFromPoints(a, b) {
  const left = Math.min(a.x, b.x),
    top = Math.min(a.y, b.y);
  return { left, top, width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}
