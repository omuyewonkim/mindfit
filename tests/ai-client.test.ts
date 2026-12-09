import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { AI_COOLDOWN_MS, AI_LOCAL_DAILY_LIMIT, AI_USAGE_KEY, callAi, resetAiClientState } from '../src/ai/client.ts';

function memStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

const ON = { enabled: true, accessCode: 'code' };
const okFetch = (calls: string[]) =>
  (async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify({ data: { ok: 1 } }), { status: 200 });
  }) as unknown as typeof fetch;

describe('AI client', () => {
  beforeEach(() => resetAiClientState());

  it('disabled / no code: no fetch', async () => {
    const calls: string[] = [];
    const a = await callAi('coach', {}, { settings: { enabled: false, accessCode: 'x' }, storage: memStorage(), fetchImpl: okFetch(calls) });
    const b = await callAi('coach', {}, { settings: { enabled: true, accessCode: ' ' }, storage: memStorage(), fetchImpl: okFetch(calls) });
    assert.equal(a.ok === false && a.code, 'disabled');
    assert.equal(b.ok === false && b.code, 'no_access_code');
    assert.equal(calls.length, 0);
  });

  it('success, cache, and cooldown', async () => {
    const calls: string[] = [];
    const deps = { settings: ON, storage: memStorage(), fetchImpl: okFetch(calls), now: () => 1_000_000 };
    assert.equal((await callAi('coach', { a: 1 }, deps)).ok, true);
    assert.equal((await callAi('coach', { a: 1 }, deps)).ok, true); // cache
    assert.equal(calls.length, 1);
    const r = await callAi('coach', { a: 2 }, { ...deps, now: () => 1_000_000 + AI_COOLDOWN_MS - 1 });
    assert.equal(r.ok === false && r.code, 'cooldown');
    assert.equal(calls.length, 1);
  });

  it('local daily limit', async () => {
    const calls: string[] = [];
    const now = 1_000_000;
    const day = new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
    const storage = memStorage({ [AI_USAGE_KEY]: JSON.stringify({ date: day, count: AI_LOCAL_DAILY_LIMIT }) });
    const r = await callAi('coach', {}, { settings: ON, storage, fetchImpl: okFetch(calls), now: () => now });
    assert.equal(r.ok === false && r.code, 'daily_limit');
    assert.equal(calls.length, 0);
  });

  it('maps server errors and network failure without throwing or retrying', async () => {
    let n = 0;
    const f401 = (async () => {
      n++;
      return new Response(JSON.stringify({ error: { code: 'unauthorized' } }), { status: 401 });
    }) as unknown as typeof fetch;
    const r = await callAi('coach', {}, { settings: ON, storage: memStorage(), fetchImpl: f401 });
    assert.equal(r.ok === false && r.code, 'unauthorized');
    assert.equal(n, 1);
    resetAiClientState();
    const boom = (async () => {
      throw new TypeError('fail');
    }) as unknown as typeof fetch;
    const r2 = await callAi('coach', {}, { settings: ON, storage: memStorage(), fetchImpl: boom });
    assert.equal(r2.ok === false && r2.code, 'network');
  });
});
