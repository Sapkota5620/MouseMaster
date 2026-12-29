// Interactive screen-map renderer for the options page.
// - computeMapLayout / hitTest / canvasToScreen are pure and unit-tested.
// - createMap wires a canvas: draws presets, the active screen bounds, a
//   drag-preview rectangle, and translates pointer events to screen coords.

export function computeMapLayout(rects, canvasW, canvasH, pad = 16, bounds = null) {
  if (rects.length === 0 && !bounds) {
    return { scale: 1, offsetX: 0, offsetY: 0, pad, boxes: [] };
  }
  // The visible area must cover BOTH the layout bounds and every preset,
  // otherwise presets on other monitors scale off-canvas.
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  if (bounds) {
    minX = bounds.left;
    minY = bounds.top;
    maxX = bounds.left + bounds.width;
    maxY = bounds.top + bounds.height;
  }
  for (const r of rects) {
    minX = Math.min(minX, r.left);
    minY = Math.min(minY, r.top);
    maxX = Math.max(maxX, r.left + r.width);
    maxY = Math.max(maxY, r.top + r.height);
  }
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const scale = Math.min((canvasW - 2 * pad) / spanX, (canvasH - 2 * pad) / spanY);
  const boxes = rects.map((r) => ({
    id: r.id,
    x: pad + (r.left - minX) * scale,
    y: pad + (r.top - minY) * scale,
    w: Math.max(r.width * scale, 2),
    h: Math.max(r.height * scale, 2),
    preset: r,
  }));
  return { scale, offsetX: minX, offsetY: minY, pad, boxes };
}

export function hitTest(boxes, cx, cy) {
  return boxes.find((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) ?? null;
}

// Convert a canvas point to screen/preset coordinates (inverse of layout).
export function canvasToScreen(layout, cx, cy) {
  return {
    x: (cx - layout.pad) / layout.scale + layout.offsetX,
    y: (cy - layout.pad) / layout.scale + layout.offsetY,
  };
}

function cssColor(name, fallback) {
  const v = getComputedStyle(document.body).getPropertyValue(name).trim();
  return v || fallback;
}

const PALETTE = ['#3592fc', '#12b0ff', '#ff9500', '#57ff89', '#be95ff', '#ff4b56'];

export function createMap(canvas) {
  const ctx = canvas.getContext('2d');
  const state = { presets: [], bounds: null, layout: null };

  function recompute() {
    state.layout = computeMapLayout(state.presets, canvas.width, canvas.height, 16, state.bounds);
  }

  function draw(previewRects = [], selectedId = null) {
    const arr =
      previewRects == null ? [] : Array.isArray(previewRects) ? previewRects : [previewRects];
    const { layout } = state;
    const bg = cssColor('--bg', '#fff');
    const grid = cssColor('--bg-indented', '#f2f2f2');
    const line = cssColor('--fg-shadow', '#606060');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Screen bounds area
    if (state.bounds) {
      const b = layout.boxes.length
        ? layout
        : computeMapLayout([], canvas.width, canvas.height, 16, state.bounds);
      const x = b.pad + (state.bounds.left - b.offsetX) * b.scale;
      const y = b.pad + (state.bounds.top - b.offsetY) * b.scale;
      const w = state.bounds.width * b.scale;
      const h = state.bounds.height * b.scale;
      ctx.fillStyle = grid;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = line;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
    }

    for (const [i, box] of layout.boxes.entries()) {
      const color = PALETTE[i % PALETTE.length];
      ctx.fillStyle = color;
      ctx.globalAlpha = box.id === selectedId ? 0.55 : 0.3;
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = box.id === selectedId ? 3 : 1.5;
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      ctx.fillStyle = cssColor('--fg', '#000');
      ctx.font = '12px -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(box.preset.name, box.x + 5, box.y + 15);
      ctx.fillText(`${box.preset.width}×${box.preset.height}`, box.x + 5, box.y + 29);
    }

    if (arr.length) {
      for (const p of arr) {
        ctx.fillStyle = cssColor('--highlight-1', '#ff9500');
        ctx.globalAlpha = 0.25;
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = cssColor('--highlight-1', '#ff9500');
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(p.x, p.y, p.w, p.h);
        ctx.setLineDash([]);
      }
    }
  }

  function toCanvas(ev) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - r.left) * (canvas.width / r.width),
      y: (ev.clientY - r.top) * (canvas.height / r.height),
    };
  }

  return {
    setPresets(presets) {
      state.presets = presets;
      recompute();
    },
    setBounds(bounds) {
      state.bounds = bounds;
      recompute();
    },
    redraw(preview, selectedId) {
      draw(preview, selectedId);
    },
    hitPreset(ev) {
      const p = toCanvas(ev);
      return hitTest(state.layout.boxes, p.x, p.y);
    },
    toScreen(ev) {
      const p = toCanvas(ev);
      return canvasToScreen(state.layout, p.x, p.y);
    },
    // rect in screen coords -> canvas rect for preview drawing
    previewBox(screenRect) {
      const l = state.layout;
      return {
        x: l.pad + (screenRect.left - l.offsetX) * l.scale,
        y: l.pad + (screenRect.top - l.offsetY) * l.scale,
        w: screenRect.width * l.scale,
        h: screenRect.height * l.scale,
      };
    },
    // multiple screen rects -> canvas preview boxes
    previewBoxes(screenRects) {
      return screenRects.map((r) => this.previewBox(r));
    },
  };
}
