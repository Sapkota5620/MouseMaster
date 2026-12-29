import { it, expect } from 'vitest';
import { serializePresets, parsePresets } from '../background/transfer.js';

const good = {
  id: 'x1',
  name: 'Left',
  left: 0,
  top: 0,
  width: 960,
  height: 1080,
  offset: { x: 0, y: 0 },
};

it('round-trips presets, assigning fresh ids on import', () => {
  const { presets, errors } = parsePresets(
    serializePresets([good, { ...good, id: 'x2', name: 'Right' }]),
  );
  expect(errors).toEqual([]);
  expect(presets.map((p) => p.name)).toEqual(['Left', 'Right']);
  expect(presets[0].id).not.toBe('x1'); // fresh ids, never overwrite locals
});

it('accepts a bare array too', () => {
  const { presets } = parsePresets(JSON.stringify([good]));
  expect(presets).toHaveLength(1);
});

it('rejects invalid JSON and missing arrays with clear messages', () => {
  expect(parsePresets('{oops').errors[0]).toMatch(/not valid JSON/);
  expect(parsePresets('{"a":1}').errors[0]).toMatch(/No presets array/);
});

it('skips invalid entries but imports the rest', () => {
  const text = serializePresets([
    good,
    { name: 'Broken', left: 'zzz', top: 0, width: 50, height: 60 },
  ]);
  const { presets, errors } = parsePresets(text);
  expect(presets).toHaveLength(1);
  expect(errors[0]).toMatch(/Skipped entry 2 \(Broken\)/);
});

it('sanitizes malformed offsets to null and rounds good ones', () => {
  const text = JSON.stringify([
    { ...good, offset: { x: 'a', y: 2 } },
    { ...good, id: 'z', offset: { x: 10.6, y: 20.2 } },
  ]);
  const { presets } = parsePresets(text);
  expect(presets[0].offset).toBeNull();
  expect(presets[1].offset).toEqual({ x: 11, y: 20 });
});

it('rounds and normalizes coordinates on import', () => {
  const { presets } = parsePresets(
    JSON.stringify([{ name: ' R ', left: 3.4, top: 4.5, width: 100.6, height: 200.4 }]),
  );
  expect(presets[0]).toMatchObject({ name: 'R', left: 3, top: 5, width: 101, height: 200 });
});
