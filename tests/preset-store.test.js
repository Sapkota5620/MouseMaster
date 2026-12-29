import { describe, it, expect } from 'vitest';
import {
  validatePreset,
  normalizePreset,
  captureFromWindow,
  toWindowCreateParams,
  toWindowUpdateParams,
  PresetStore,
  suggestPresetName,
} from '../background/preset-store.js';
import { memoryStorage } from './fakes.js';

describe('validatePreset', () => {
  it('accepts a full numeric preset', () => {
    expect(validatePreset({ name: 'A', left: 0, top: 0, width: 800, height: 600 }).ok).toBe(true);
  });
  it('accepts negative coordinates', () => {
    expect(validatePreset({ name: 'A', left: -1920, top: -100, width: 800, height: 600 }).ok).toBe(
      true,
    );
  });
  it('rejects missing name and non-finite coords', () => {
    const r = validatePreset({ name: ' ', left: NaN, top: 0, width: 800, height: 600 });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('name');
    expect(r.errors.join()).toContain('left');
  });
  it('rejects tiny sizes', () => {
    expect(validatePreset({ name: 'A', left: 0, top: 0, width: 50, height: 600 }).ok).toBe(false);
  });
});

describe('normalizePreset', () => {
  it('rounds coordinates and assigns id/offset', () => {
    const p = normalizePreset({ name: ' A ', left: 1.4, top: 2.9, width: 100.5, height: 200.5 });
    expect(p).toMatchObject({ left: 1, top: 3, width: 101, height: 201, name: 'A', offset: null });
    expect(typeof p.id).toBe('string');
  });
  it('rounds nested offset coordinates', () => {
    const p = normalizePreset({
      name: 'A',
      left: 10,
      top: 20,
      width: 800,
      height: 600,
      offset: { x: 10.6, y: 20.3 },
    });
    expect(p.offset).toEqual({ x: 11, y: 20 });
  });
});

describe('captureFromWindow', () => {
  it('stores offset equal to window origin', () => {
    const p = captureFromWindow({ left: 1920, top: 0, width: 1920, height: 1080 }, 'M2 full');
    expect(p).toMatchObject({
      name: 'M2 full',
      left: 1920,
      top: 0,
      width: 1920,
      height: 1080,
      offset: { x: 1920, y: 0 },
    });
  });
});

describe('suggestPresetName', () => {
  it('includes index and coordinates', () => {
    expect(suggestPresetName(2, { left: 100, top: 50 })).toBe('Position 3 — 100,50');
  });
});

describe('param converters', () => {
  const p = { id: 'x', name: 'n', left: 10, top: 20, width: 300, height: 400, offset: null };
  it('create params carry url and type', () => {
    expect(toWindowCreateParams(p, 'https://a.b')).toEqual({
      url: 'https://a.b',
      left: 10,
      top: 20,
      width: 300,
      height: 400,
      type: 'normal',
    });
  });
  it('create params OMIT url entirely when empty (windows.create with empty url breaks in Firefox)', () => {
    const params = toWindowCreateParams(p);
    expect('url' in params).toBe(false);
    expect(params).toMatchObject({ left: 10, top: 20, type: 'normal' });
  });
  it('update params exclude url/type', () => {
    expect(toWindowUpdateParams(p)).toEqual({ left: 10, top: 20, width: 300, height: 400 });
  });
});

describe('PresetStore', () => {
  it('saves, lists, gets and removes via storage', async () => {
    const store = new PresetStore(memoryStorage());
    const saved = await store.save({ name: 'P1', left: 0, top: 0, width: 800, height: 600 });
    await store.save({ name: 'P2', left: 1920, top: 0, width: 800, height: 600 });
    expect((await store.all()).map((p) => p.name)).toEqual(['P1', 'P2']);
    expect((await store.get(saved.id)).name).toBe('P1');
    await store.remove(saved.id);
    expect((await store.all()).map((p) => p.name)).toEqual(['P2']);
  });
  it('updating an existing id replaces in place', async () => {
    const store = new PresetStore(memoryStorage());
    const p = await store.save({ name: 'P', left: 0, top: 0, width: 800, height: 600 });
    await store.save({ ...p, name: 'P-renamed' });
    expect(await store.all()).toHaveLength(1);
    expect((await store.get(p.id)).name).toBe('P-renamed');
  });
  it('rejects invalid presets', async () => {
    const store = new PresetStore(memoryStorage());
    await expect(
      store.save({ name: '', left: 0, top: 0, width: 800, height: 600 }),
    ).rejects.toThrow(/Invalid preset/);
  });
});
