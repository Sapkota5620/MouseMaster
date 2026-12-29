export function computeMapLayout(rects, canvasW, canvasH, pad = 16) {
  if (rects.length === 0) return { scale: 1, offsetX: 0, offsetY: 0, boxes: [] };
  const minX = Math.min(...rects.map((r) => r.left));
  const minY = Math.min(...rects.map((r) => r.top));
  const maxX = Math.max(...rects.map((r) => r.left + r.width));
  const maxY = Math.max(...rects.map((r) => r.top + r.height));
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
  return { scale, offsetX: minX, offsetY: minY, boxes };
}

export function hitTest(boxes, cx, cy) {
  return boxes.find((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) ?? null;
}

const PALETTE = ['#0a84ff', '#12b0ff', '#ff9400', '#57ff89', '#be95ff', '#ff4b56'];

export function drawMap(presets, canvas, onSelect) {
  const ctx = canvas.getContext('2d');
  const { boxes } = computeMapLayout(presets, canvas.width, canvas.height);
  const css = getComputedStyle(document.body);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = css.getPropertyValue('--page-bg-color').trim() || '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const [i, b] of boxes.entries()) {
    ctx.fillStyle = PALETTE[i % PALETTE.length];
    ctx.globalAlpha = 0.35;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = PALETTE[i % PALETTE.length];
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = css.color || '#000';
    ctx.font = '12px -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(b.preset.name, b.x + 4, b.y + 14);
  }
  canvas.onclick = (ev) => {
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / rect.width, sy = canvas.height / rect.height;
    const hit = hitTest(boxes, (ev.clientX - rect.left) * sx, (ev.clientY - rect.top) * sy);
    if (hit) onSelect(hit.preset);
  };
}
