import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioTriggerEngine } from '../src/lib/audioTrigger.ts';
import { series, DRILLS } from '../src/data/drills.ts';

test('Tüm modlar özel uzunlukta geçerli adımlar üretiyor', () => {
  for (const drill of DRILLS) {
    for (const count of [1, 8, 11, 999, 0]) {
      const list = series(drill, count);
      assert.equal(list.length, count || 10);
      list.forEach((s, i) => {
        assert.equal(s.stepIndex, i);
        assert.ok(drill.targets.some((t) => t.id === s.targetId));
        if (s.action === 'hold') assert.ok(s.parMs > 0);
      });
    }
  }
});

test('Mikrofon açılışı, sürekli ses, yankı ve ikinci bağımsız giriş', async (t) => {
  let now = 0,
    run,
    sample = 0,
    events = 0,
    closed = false;
  const node = {
    connect() {},
    frequency: { setValueAtTime() {} },
    gain: { setValueAtTime() {} },
    getFloatTimeDomainData(data) {
      data.fill(0);
      data[0] = sample;
    },
  };
  class AudioContext {
    createMediaStreamSource() {
      return node;
    }
    createBiquadFilter() {
      return node;
    }
    createGain() {
      return node;
    }
    createAnalyser() {
      return node;
    }
    async close() {}
  }
  const values = {
    window: { AudioContext },
    requestAnimationFrame: (fn) => {
      run = fn;
      return 1;
    },
    cancelAnimationFrame: () => {},
    performance: { now: () => now },
    navigator: {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [
            {
              stop: () => {
                closed = true;
              },
            },
          ],
        }),
      },
    },
  };
  for (const [k, v] of Object.entries(values)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
    t.after(() => (prev ? Object.defineProperty(globalThis, k, prev) : delete globalThis[k]));
  }
  const engine = new AudioTriggerEngine({ preset: 'dry_fire', threshold: 0.085, cooldownMs: 350 });
  await engine.start(() => events++);
  function frames(level, count) {
    sample = level;
    for (let i = 0; i < count; i++) {
      now += 16;
      run();
    }
  }
  frames(0.25, 40);
  assert.equal(events, 0);
  frames(0.001, 20);
  frames(0.3, 60);
  assert.equal(events, 1);
  frames(0.002, 2);
  frames(0.2, 30);
  assert.equal(events, 1);
  frames(0.002, 10);
  frames(0.3, 1);
  assert.equal(events, 2);
  frames(0.001, 8);
  frames(0.3, 2);
  assert.equal(events, 2);
  engine.stop();
  assert.equal(closed, true);
});

import { distanceMix } from '../src/lib/sound.ts';
test('Uzak Hat mesafeleri ve ses gecikmesi', () => {
  const d = DRILLS.find((d) => d.id === 'multi_depth');
  const metres = d.targets.map((t) => -t.z).sort((a, b) => a - b);
  assert.deepEqual(metres, [25, 40, 50, 60, 75]);
  assert.equal(new Set(series(d, 10).map((s) => s.targetId)).size, 5);
  for (const [i, m] of metres.entries()) {
    const mix = distanceMix(m);
    assert.equal(mix.delay, m / 343);
    if (!i) continue;
    const near = distanceMix(metres[i - 1]);
    assert.ok(near.delay < mix.delay && near.gain > mix.gain && near.cutoff > mix.cutoff);
  }
});

import { trailRate, setting } from '../src/lib/settings.ts';
test('Akış ayarı 3, 4, 5 km/sa sırasını korur, geçersiz seviyeler reddedilir', () => {
  for (const flow of [50, 100, 150]) {
    assert.ok(trailRate(3, flow) < trailRate(4, flow));
    assert.ok(trailRate(4, flow) < trailRate(5, flow));
  }
  assert.ok(trailRate(5, 100) > 5 / 3.2);
  assert.ok(setting(200, 0, 200) && setting(0, 0, 200));
  for (const value of ['5', NaN, Infinity, 201, -1]) assert.ok(!setting(value, 0, 200));
});
test('Ormanda komut görünmez, A hedefi B hedefinden daha seyrek çıkar ve Çift Ritim çiftleri korur', () => {
  const forestSteps = series(
    DRILLS.find((d) => d.id === 'forest'),
    400,
  );
  let holdCount = 0;
  for (const step of forestSteps) {
    assert.equal(step.cueText, '');
    assert.ok(step.variant >= 0 && step.variant <= 3);
    if (step.action === 'hold') {
      holdCount++;
      assert.match(step.label, /^Hedef A/);
    } else {
      assert.match(step.label, /^Hedef B/);
    }
  }
  const holdRatio = holdCount / forestSteps.length;
  assert.ok(holdRatio > 0.08 && holdRatio < 0.35, `Beklenmeyen A oranı: ${holdRatio}`);
  const steps = series(
    DRILLS.find((d) => d.id === 'cadence'),
    99,
  );
  for (let i = 0; i < steps.length; i += 3) {
    assert.equal(steps[i].targetId, steps[i + 1].targetId);
    assert.notEqual(steps[i].targetId, steps[i + 2].targetId);
  }
});

import { STEEL_SOUNDS, FOREST_SOUNDS } from '../src/lib/sound.ts';
import { verifyAdminCredentials } from '../src/lib/admin.ts';
import { verifyWelcomePassword } from '../src/lib/access.ts';

test('Yönetici doğrulaması ve gerçek ses profilleri geçerli', async () => {
  assert.equal(await verifyAdminCredentials('nazenin', 'nazenin2026'), true);
  assert.equal(await verifyAdminCredentials('Ömer', 'Emirbaki2013'), false);
  assert.equal(await verifyAdminCredentials('nazenin', 'yanlis'), false);
  assert.ok(STEEL_SOUNDS.length >= 4);
  assert.ok(FOREST_SOUNDS.length >= 4);
  assert.equal(new Set(STEEL_SOUNDS.map((s) => s.id)).size, STEEL_SOUNDS.length);
  assert.equal(new Set(FOREST_SOUNDS.map((s) => s.id)).size, FOREST_SOUNDS.length);
});

test('Karşılama ekranı şifre doğrulaması Türkçe karakter duyarlıdır', () => {
  assert.equal(verifyWelcomePassword('KADİRNAZENİNASLI60'), true);
  assert.equal(verifyWelcomePassword('  KADİRNAZENİNASLI60  '), true);
  assert.equal(verifyWelcomePassword('KADIRNAZENINASLI60'), false);
  assert.equal(verifyWelcomePassword('kadirnazeninasli60'), false);
  assert.equal(verifyWelcomePassword('KADİRNAZENİNASLI61'), false);
  assert.equal(verifyWelcomePassword(''), false);
});
