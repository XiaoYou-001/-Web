import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { loginUser, logout, registerUser } from '../../../src/services/authService.js';
import {
  captureSoundprint, readSoundprints, removeSoundprint, groupByCity,
  emptySoundprints, soundprintKey, MAX_PRINTS
} from '../../../src/domains/soundscape/soundprintService.js';
import { normalizeSounds } from '../../../src/domains/soundscape/soundscape.js';

let storage, ownerA;
const originalStorage = globalThis.localStorage;

const profile = { humidity: 0.4, wind: 0.3, crowd: 0.6, birds: 0.2, water: 0.5, bells: 0.1 };

beforeEach(() => {
  storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) };
  ownerA = registerUser('13800138000', 'test-pass').user.id;
  loginUser('13800138000', 'test-pass');
});
afterEach(() => { globalThis.localStorage = originalStorage; });

test('soundprints are saved, restored and described for the signed-in account', () => {
  const saved = captureSoundprint({ city: '杭州', spot: '西湖苏堤', mood: '清晨', sounds: profile });
  assert.equal(saved.city, '杭州');
  assert.equal(saved.spot, '西湖苏堤');
  assert.ok(saved.id);
  assert.ok(saved.description.length > 0);
  assert.deepEqual(saved.sounds, normalizeSounds(profile));

  const restored = readSoundprints();
  assert.equal(restored.prints.length, 1);
  assert.equal(restored.prints[0].id, saved.id);
  // 独立存储键，不与 travel_data 混用
  assert.ok(soundprintKey(ownerA).startsWith('soundprint:v1:'));
  assert.ok(storage.has(soundprintKey(ownerA)));
});

test('soundprints require a session and never leak across accounts', () => {
  captureSoundprint({ city: '北京', sounds: profile });
  assert.equal(readSoundprints().prints.length, 1);

  logout();
  assert.deepEqual(readSoundprints(), emptySoundprints());
  assert.throws(() => captureSoundprint({ city: '北京', sounds: profile }), /请先登录/);

  registerUser('13900139000', 'test-pass');
  loginUser('13900139000', 'test-pass');
  assert.deepEqual(readSoundprints().prints, [], '另一个账号不应看到他人足迹');

  loginUser('13800138000', 'test-pass');
  assert.equal(readSoundprints().prints.length, 1, '切回原账号后足迹恢复');
});

test('capturing rejects invalid input and clamps out-of-range parameters', () => {
  assert.throws(() => captureSoundprint({ city: '   ', sounds: profile }), /城市名称/);
  assert.throws(() => captureSoundprint(null), /城市名称/);
  const saved = captureSoundprint({ city: '拉萨', sounds: { humidity: 9, wind: -4, crowd: 0.5, birds: 0.5, water: 0.5, bells: 0.5 } });
  assert.equal(saved.sounds.humidity, 1);
  assert.equal(saved.sounds.wind, 0);
  assert.equal(saved.sounds.crowd, 0.5);
});

test('removing a soundprint deletes only that entry and reports missing ids', () => {
  const first = captureSoundprint({ city: '北京', sounds: profile });
  captureSoundprint({ city: '桂林', sounds: profile });
  assert.equal(removeSoundprint(first.id), true);
  assert.equal(readSoundprints().prints.length, 1);
  assert.equal(readSoundprints().prints[0].city, '桂林');
  assert.throws(() => removeSoundprint(first.id), /已不存在/);
});

test('stored soundprints are capped and keep the newest entries first', () => {
  captureSoundprint({ city: '旧城市', sounds: profile });
  for (let i = 0; i < MAX_PRINTS + 5; i++) captureSoundprint({ city: `城市${i}`, sounds: profile });
  const prints = readSoundprints().prints;
  assert.equal(prints.length, MAX_PRINTS);
  assert.equal(prints[0].city, `城市${MAX_PRINTS + 4}`);
  assert.ok(!prints.some(print => print.city === '旧城市'), '超出上限的旧记录应被淘汰');
});

test('corrupted storage is reported without being overwritten', () => {
  storage.set(soundprintKey(ownerA), '{ 不是 JSON');
  assert.throws(() => readSoundprints(), /无法读取/);
  assert.equal(storage.get(soundprintKey(ownerA)), '{ 不是 JSON', '原始记录必须保留');

  storage.set(soundprintKey(ownerA), JSON.stringify({ version: 2, ownerId: ownerA, prints: [] }));
  assert.throws(() => readSoundprints(), /格式异常/);
});

test('quota failures surface as a save error instead of a false success', () => {
  globalThis.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.throws(() => captureSoundprint({ city: '厦门', sounds: profile }), /保存声音足迹失败/);
});

test('groupByCity aggregates visits and keeps the latest date first', () => {
  captureSoundprint({ city: '杭州', spot: '苏堤', sounds: profile });
  captureSoundprint({ city: '北京', spot: '胡同', sounds: profile });
  captureSoundprint({ city: '杭州', spot: '灵隐', sounds: profile });
  const groups = groupByCity(readSoundprints().prints);
  assert.equal(groups.length, 2);
  const hangzhou = groups.find(group => group.city === '杭州');
  assert.equal(hangzhou.count, 2);
  assert.deepEqual(hangzhou.spots.sort(), ['灵隐', '苏堤'].sort());
  assert.deepEqual(groupByCity([]), []);
  assert.deepEqual(groupByCity(null), []);
});
