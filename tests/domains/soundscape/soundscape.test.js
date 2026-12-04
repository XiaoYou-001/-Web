import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTROLS, CONTROL_KEYS, normalizeSounds, blendSounds, describeSounds, soundSignature
} from '../../../src/domains/soundscape/soundscape.js';
import { CITY_PRESETS, findCityPreset } from '../../../src/domains/soundscape/soundscapes.js';

test('soundscape parameters are clamped and fall back per key', () => {
  const normalized = normalizeSounds({ humidity: 2, wind: -3, crowd: 0.5, birds: 'x', water: null, bells: 0.9 });
  assert.equal(normalized.humidity, 1);
  assert.equal(normalized.wind, 0);
  assert.equal(normalized.crowd, 0.5);
  assert.equal(normalized.bells, 0.9);
  // 字符串与 null 均回落到默认值，而不是抛错
  assert.equal(typeof normalized.birds, 'number');
  assert.equal(typeof normalized.water, 'number');
  assert.deepEqual(Object.keys(normalized).sort(), [...CONTROL_KEYS].sort());
});

test('normalizeSounds reads a fallback profile when input is missing', () => {
  const fromFallback = normalizeSounds(undefined, { humidity: 0.8, wind: 0.1, crowd: 0.2, birds: 0.3, water: 0.4, bells: 0 });
  assert.equal(fromFallback.humidity, 0.8);
  assert.equal(fromFallback.wind, 0.1);
  const empty = normalizeSounds(null);
  assert.equal(empty.bells, 0);
  for (const key of CONTROL_KEYS) assert.ok(empty[key] >= 0 && empty[key] <= 1);
});

test('blendSounds mixes by weight and degrades gracefully', () => {
  const a = { humidity: 1, wind: 1, crowd: 1, birds: 1, water: 1, bells: 1 };
  const b = { humidity: 0, wind: 0, crowd: 0, birds: 0, water: 0, bells: 0 };
  const even = blendSounds([{ sounds: a, weight: 1 }, { sounds: b, weight: 1 }]);
  for (const key of CONTROL_KEYS) assert.equal(Math.round(even[key] * 100), 50);
  const biased = blendSounds([{ sounds: a, weight: 3 }, { sounds: b, weight: 1 }]);
  for (const key of CONTROL_KEYS) assert.equal(Math.round(biased[key] * 100), 75);
  // 空列表或权重全为 0 时退回第一份，不产生 NaN
  const fallback = blendSounds([{ sounds: a, weight: 0 }]);
  assert.equal(fallback.humidity, 1);
  const empty = blendSounds([]);
  for (const key of CONTROL_KEYS) assert.ok(Number.isFinite(empty[key]));
});

test('describeSounds produces readable text and never reports an empty description', () => {
  const loud = describeSounds({ humidity: 0, wind: 0, crowd: 0.9, birds: 0.7, water: 0, bells: 0 });
  assert.ok(loud.length > 0);
  assert.ok(loud.includes('人潮'));
  const silent = describeSounds({ humidity: 0, wind: 0, crowd: 0, birds: 0, water: 0, bells: 0 });
  assert.ok(silent.length > 0);
  assert.ok(silent.includes('安静'));
  const normal = describeSounds({ humidity: 0.45, wind: 0.3, crowd: 0.2, birds: 0.8, water: 0.7, bells: 0.02 });
  assert.ok(normal.length > 0);
  assert.ok(!normal.includes('undefined'));
});

test('soundSignature returns every control with a label and a 0..1 value', () => {
  const signature = soundSignature({ humidity: 0.3, wind: 0.3, crowd: 0.3, birds: 0.3, water: 0.2, bells: 0 });
  assert.equal(signature.length, CONTROLS.length);
  for (const item of signature) {
    assert.ok(typeof item.label === 'string' && item.label.length > 0);
    assert.ok(item.value >= 0 && item.value <= 1);
  }
});

test('every city preset defines a complete, valid sound profile', () => {
  assert.ok(CITY_PRESETS.length >= 3);
  const ids = new Set();
  for (const preset of CITY_PRESETS) {
    assert.ok(!ids.has(preset.id), `重复的城市声景 id: ${preset.id}`);
    ids.add(preset.id);
    assert.ok(preset.city && preset.spot && preset.mood && preset.note);
    for (const control of CONTROLS) {
      const value = preset.sounds[control.key];
      assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, `${preset.id} 的 ${control.key} 越界`);
    }
    assert.equal(Object.keys(preset.sounds).length, CONTROL_KEYS.length, `${preset.id} 参数不完整`);
    // 每个预设都要能翻译成人话，避免空卡片
    assert.ok(describeSounds(preset.sounds).length > 0);
  }
  assert.equal(findCityPreset(CITY_PRESETS[0].id).city, CITY_PRESETS[0].city);
  assert.equal(findCityPreset('不存在的城市'), null);
});
