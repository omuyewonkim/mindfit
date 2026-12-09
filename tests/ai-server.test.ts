import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { guardRequest, resetGuardState, ACCESS_CODE_HEADER } from '../api/_lib/guard.ts';
import { callOpenAi } from '../api/_lib/openai.ts';
import { createAiHandler } from '../api/_lib/handler.ts';
import { coachSpec, interpretSpec, parseTasksSpec } from '../api/_lib/specs.ts';
import { allowedNumbersOf, validateCoach, validateInterpret, validateParseTasks } from '../api/_lib/validate.ts';
import type { CoachRequest } from '../src/types/ai.ts';

const SECRET_KEY = 'sk-test-SECRET-should-never-leak';
const ENV = { AI_ACCESS_CODE: 'code-1234', OPENAI_API_KEY: SECRET_KEY, OPENAI_MODEL: 'test-model' };

function req(body: unknown, headers: Record<string, string> = {}, method = 'POST'): Request {
  return new Request('https://app.test/api/ai/coach', {
    method,
    headers: { origin: 'https://app.test', [ACCESS_CODE_HEADER]: ENV.AI_ACCESS_CODE, 'x-forwarded-for': '1.1.1.1', ...headers },
    body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => resetGuardState());

test('가드: 접근 코드가 서버에 없으면 모든 요청을 거부한다(fail closed)', async () => {
  const r = await guardRequest(req({}), { maxBodyChars: 100 }, { OPENAI_API_KEY: SECRET_KEY });
  assert.deepEqual(r, { ok: false, code: 'not_configured' });
});

test('가드: 접근 코드가 없거나 틀리면 거부하고, 반복 실패는 차단한다', async () => {
  const wrong = await guardRequest(req({}, { [ACCESS_CODE_HEADER]: 'nope' }), { maxBodyChars: 100 }, ENV);
  assert.equal(wrong.ok === false && wrong.code, 'unauthorized');
  const none = await guardRequest(req({}, { [ACCESS_CODE_HEADER]: '' }), { maxBodyChars: 100 }, ENV);
  assert.equal(none.ok === false && none.code, 'unauthorized');
  for (let i = 0; i < 4; i += 1) await guardRequest(req({}, { [ACCESS_CODE_HEADER]: 'x' }), { maxBodyChars: 100 }, ENV);
  // 올바른 코드여도 실패가 누적된 IP는 잠시 차단된다
  const blocked = await guardRequest(req({}), { maxBodyChars: 100 }, ENV);
  assert.equal(blocked.ok === false && blocked.code, 'rate_limited');
});

test('가드: 올바른 접근 코드·같은 출처·유효 JSON이면 통과한다', async () => {
  const r = await guardRequest(req({ a: 1 }), { maxBodyChars: 100 }, ENV);
  assert.deepEqual(r, { ok: true, body: { a: 1 } });
});

test('가드: POST 이외, 다른 출처, Origin 없음, 잘못된 JSON, 너무 큰 본문을 거부한다', async () => {
  const get = await guardRequest(req({}, {}, 'GET'), { maxBodyChars: 100 }, ENV);
  assert.equal(get.ok === false && get.code, 'bad_request');
  const other = await guardRequest(req({}, { origin: 'https://evil.test' }), { maxBodyChars: 100 }, ENV);
  assert.equal(other.ok === false && other.code, 'forbidden_origin');
  const noOrigin = new Request('https://app.test/api/ai/coach', { method: 'POST', headers: { [ACCESS_CODE_HEADER]: 'code-1234' }, body: '{}' });
  const no = await guardRequest(noOrigin, { maxBodyChars: 100 }, ENV);
  assert.equal(no.ok === false && no.code, 'forbidden_origin');
  const bad = await guardRequest(req('{not json'), { maxBodyChars: 100 }, ENV);
  assert.equal(bad.ok === false && bad.code, 'bad_request');
  const big = await guardRequest(req({ t: 'x'.repeat(500) }), { maxBodyChars: 100 }, ENV);
  assert.equal(big.ok === false && big.code, 'too_large');
});

test('가드: IP별 분당·전체 일일 호출 제한이 동작한다', async () => {
  const env = { ...ENV, AI_PER_IP_PER_MINUTE: '2', AI_DAILY_LIMIT: '100' };
  assert.equal((await guardRequest(req({}), { maxBodyChars: 100 }, env)).ok, true);
  assert.equal((await guardRequest(req({}), { maxBodyChars: 100 }, env)).ok, true);
  const third = await guardRequest(req({}), { maxBodyChars: 100 }, env);
  assert.equal(third.ok === false && third.code, 'rate_limited');
  resetGuardState();
  const g = { ...ENV, AI_DAILY_LIMIT: '1' };
  assert.equal((await guardRequest(req({}, { 'x-forwarded-for': '2.2.2.2' }), { maxBodyChars: 100 }, g)).ok, true);
  const over = await guardRequest(req({}, { 'x-forwarded-for': '3.3.3.3' }), { maxBodyChars: 100 }, g);
  assert.equal(over.ok === false && over.code, 'rate_limited');
});

const call = { system: 's', user: 'u', schemaName: 'x', schema: { type: 'object' }, maxOutputTokens: 100 };
const fakeFetch = (status: number, body: unknown): typeof fetch => (async () =>
  new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const completion = (content: string) => ({ choices: [{ message: { content } }] });

test('OpenAI 호출: 성공, 키 만료(401/403), 한도(429), 서버 오류, 형식 오류를 구분하고 재시도하지 않는다', async () => {
  assert.deepEqual(await callOpenAi(call, ENV, fakeFetch(200, completion('{"a":1}'))), { ok: true, json: { a: 1 } });
  assert.deepEqual(await callOpenAi(call, ENV, fakeFetch(401, {})), { ok: false, code: 'key_invalid' });
  assert.deepEqual(await callOpenAi(call, ENV, fakeFetch(403, {})), { ok: false, code: 'key_invalid' });
  assert.deepEqual(await callOpenAi(call, ENV, fakeFetch(429, {})), { ok: false, code: 'rate_limited' });
  assert.deepEqual(await callOpenAi(call, ENV, fakeFetch(500, {})), { ok: false, code: 'upstream_error' });
  assert.deepEqual(await callOpenAi(call, ENV, fakeFetch(200, completion('not json'))), { ok: false, code: 'invalid_response' });
  assert.deepEqual(await callOpenAi(call, ENV, fakeFetch(200, { choices: [] })), { ok: false, code: 'invalid_response' });
  let calls = 0;
  const counting = (async () => { calls += 1; return new Response('{}', { status: 500 }); }) as unknown as typeof fetch;
  await callOpenAi(call, ENV, counting);
  assert.equal(calls, 1);
  const net = (async () => { throw new Error('boom'); }) as unknown as typeof fetch;
  assert.deepEqual(await callOpenAi(call, ENV, net), { ok: false, code: 'upstream_error' });
});

test('OpenAI 호출: 키나 모델이 없으면 호출하지 않고, 요청 본문에 비밀값이 섞이지 않는다', async () => {
  let called = false;
  const spy = (async () => { called = true; return new Response('{}'); }) as unknown as typeof fetch;
  assert.deepEqual(await callOpenAi(call, { OPENAI_MODEL: 'm' }, spy), { ok: false, code: 'not_configured' });
  assert.deepEqual(await callOpenAi(call, { OPENAI_API_KEY: 'k' }, spy), { ok: false, code: 'not_configured' });
  assert.equal(called, false);
  let sentBody = '';
  let sentAuth = '';
  const capture = (async (_url: unknown, init: RequestInit) => {
    sentBody = String(init.body);
    sentAuth = String((init.headers as Record<string, string>).authorization);
    return new Response(JSON.stringify(completion('{}')), { status: 200 });
  }) as unknown as typeof fetch;
  await callOpenAi(call, ENV, capture);
  assert.ok(!sentBody.includes(SECRET_KEY));
  assert.equal(sentAuth, `Bearer ${SECRET_KEY}`);
  assert.match(sentBody, /"max_completion_tokens":100/);
  assert.match(sentBody, /"model":"test-model"/);
});

test('A 검증: 카테고리·날짜·시간 값을 보정하고 중복·과다 항목을 정리한다', () => {
  const raw = {
    tasks: [
      { title: ' 보고서 작성 ', category: '이상한값', dueDate: '2026-06-20', estimatedMinutes: 9999, importance: 'high', requiredFocus: 'weird' },
      { title: '보고서 작성', category: '회사', dueDate: null, estimatedMinutes: null, importance: null, requiredFocus: null },
      { title: '', category: '회사' },
      { title: '메일', category: '회사', dueDate: '2026-02-31', estimatedMinutes: -5, importance: 'low', requiredFocus: 'low' },
      { title: '먼 미래', dueDate: '2099-01-01' },
    ],
    state: { energy: 'high', availableMinutes: 90.4 },
  };
  const r = validateParseTasks(raw, '2026-06-15');
  assert.ok(r.ok);
  const [first, second, third] = r.data.tasks;
  assert.equal(r.data.tasks.length, 3);
  assert.equal(first.title, '보고서 작성');
  assert.equal(first.category, '미분류');
  assert.equal(first.estimatedMinutes, 600);
  assert.equal(first.requiredFocus, null);
  assert.equal(second.dueDate, null); // 존재하지 않는 날짜
  assert.equal(second.estimatedMinutes, 1);
  assert.equal(third.dueDate, null); // 비정상적으로 먼 날짜
  assert.deepEqual(r.data.state, { energy: 'high', availableMinutes: 90 });
  assert.equal(validateParseTasks({ nope: 1 }, '2026-06-15').ok, false);
  const many = { tasks: Array.from({ length: 40 }, (_, i) => ({ title: `할 일 ${i}`, category: '개인' })), state: {} };
  const capped = validateParseTasks(many, '2026-06-15');
  assert.ok(capped.ok && capped.data.tasks.length === 15);
});

const coachReq: CoachRequest = {
  state: { energy: 'low', availableMinutes: 20 },
  tasks: [
    { alias: 'T1', title: '보고서', category: '회사', dueInDays: 0, importance: 'high', estimatedMinutes: 60, estimateConfirmed: true, requiredFocus: 'high', status: 'todo', stepsDone: 0, stepsTotal: 3 },
    { alias: 'T2', title: '청소', category: '개인', dueInDays: null, importance: 'low', estimatedMinutes: 10, estimateConfirmed: false, requiredFocus: 'low', status: 'todo', stepsDone: 0, stepsTotal: 2 },
  ],
  algorithm: { primaryAlias: 'T1', reason: 'r', recommendedMinutes: 15, partial: true },
  pattern: null,
};

test('B 검증: 요청에 없는 별칭은 거부하고, 시간은 가용시간 이내로 보정한다', () => {
  const good = {
    headline: ' 시작해요 ', doNow: { alias: 'T1', reason: '급해요', firstAction: '파일 열기', minutes: 90 },
    canDefer: [{ alias: 'T2', reason: '미뤄도 돼요' }, { alias: 'T1', reason: '자기 자신' }, { alias: 'T9', reason: '없는 과제' }],
    strategies: ['a', 'b', 'c', 'd'], splitSteps: [{ alias: 'T1', steps: ['1', '2', '3', '4', '5', '6'] }, { alias: 'T7', steps: ['x'] }],
  };
  const r = validateCoach(good, coachReq);
  assert.ok(r.ok);
  assert.equal(r.data.doNow.minutes, 20);
  assert.equal(r.data.canDefer.length, 1);
  assert.equal(r.data.strategies.length, 3);
  assert.equal(r.data.splitSteps.length, 1);
  assert.equal(r.data.splitSteps[0].steps.length, 5);
  assert.equal(validateCoach({ ...good, doNow: { ...good.doNow, alias: 'T9' } }, coachReq).ok, false);
  assert.equal(validateCoach({ ...good, doNow: { ...good.doNow, firstAction: '' } }, coachReq).ok, false);
});

test('C 검증: 요청에 없던 숫자가 하나라도 있으면 응답 전체를 거부한다', () => {
  const payload = { period: '최근 30일', stats: { sessions: 20, morning: { total: 10, completed: 8 } }, ruleInsights: [] };
  const allowed = allowedNumbersOf(payload);
  const ok = validateInterpret({ summary: '최근 30일 동안 오전 10건 중 8건이 완료로 기록됐어요.', findings: [], strategies: ['오전에 배치해 보세요.'] }, allowed);
  assert.ok(ok.ok);
  const fabricated = validateInterpret({ summary: '오전 완료율은 80%예요.', findings: [], strategies: ['시도해 보세요.'] }, allowed);
  assert.deepEqual(fabricated, { ok: false, code: 'unverified_numbers' });
  const inFinding = validateInterpret({ summary: '요약', findings: ['세션은 21건이에요.'], strategies: ['제안'] }, allowed);
  assert.deepEqual(inFinding, { ok: false, code: 'unverified_numbers' });
  assert.equal(validateInterpret({ summary: '', findings: [], strategies: [] }, allowed).ok, false);
});

test('핸들러: 모의 모드는 OpenAI 없이 응답하되 접근 코드는 여전히 필요하고, 운영 환경에서는 무시된다', async () => {
  const env = { AI_ACCESS_CODE: 'code-1234', AI_MOCK: '1' };
  const handler = createAiHandler(parseTasksSpec, env);
  const body = { text: '내일까지 보고서 쓰기', today: '2026-06-15', weekday: '월' };
  const ok = await handler(req(body));
  assert.equal(ok.status, 200);
  const json = (await ok.json()) as { data: { tasks: { title: string }[] } };
  assert.match(json.data.tasks[0].title, /모의 응답/);
  const denied = await handler(req(body, { [ACCESS_CODE_HEADER]: 'wrong' }));
  assert.equal(denied.status, 401);
  resetGuardState();
  const prod = createAiHandler(parseTasksSpec, { ...env, VERCEL_ENV: 'production' });
  const res = await prod(req(body));
  assert.equal(res.status, 503); // 키가 없으므로 모의 응답이 아니라 not_configured
});

test('핸들러: 입력 형식 오류는 OpenAI 호출 전에 거부된다', async () => {
  const handler = createAiHandler(parseTasksSpec, { AI_ACCESS_CODE: 'code-1234', AI_MOCK: '1' });
  assert.equal((await handler(req({ text: '', today: '2026-06-15', weekday: '월' }))).status, 400);
  resetGuardState();
  assert.equal((await handler(req({ text: 'x'.repeat(2001), today: '2026-06-15', weekday: '월' }))).status, 400);
  resetGuardState();
  assert.equal((await handler(req({ text: 'x'.repeat(3000), today: '2026-06-15', weekday: '월' }))).status, 413);
  resetGuardState();
  const coach = createAiHandler(coachSpec, { AI_ACCESS_CODE: 'code-1234', AI_MOCK: '1' });
  assert.equal((await coach(req({ state: { energy: 'x', availableMinutes: 5 }, tasks: [], algorithm: {} }))).status, 400);
  resetGuardState();
  const interpret = createAiHandler(interpretSpec, { AI_ACCESS_CODE: 'code-1234', AI_MOCK: '1' });
  assert.equal((await interpret(req({ period: '최근 7일', stats: { a: 1 }, ruleInsights: ['x'] }))).status, 200);
});

test('핸들러: 실제 호출 경로의 오류(키 만료 등)는 비밀값 없이 표준 오류로 변환된다', async () => {
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = fakeFetch(401, { error: { message: `bad key ${SECRET_KEY}` } });
    const handler = createAiHandler(parseTasksSpec, ENV);
    const res = await handler(req({ text: '할 일', today: '2026-06-15', weekday: '월' }));
    const text = await res.text();
    assert.equal(res.status, 502);
    assert.match(text, /key_invalid/);
    assert.ok(!text.includes(SECRET_KEY));
  } finally {
    globalThis.fetch = realFetch;
  }
});

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.git')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

test('보안: 프론트엔드(src)에는 API Key·OPENAI_* 참조와 VITE_ 접두 비밀 변수가 없고, 비밀 패턴이 저장소에 없다', () => {
  for (const file of walk('src')) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!/OPENAI_API_KEY|OPENAI_MODEL|AI_ACCESS_CODE/.test(text), `${file}에서 서버 전용 변수 참조`);
    assert.ok(!/VITE_[A-Z_]*(KEY|SECRET|TOKEN|CODE)/.test(text), `${file}에서 VITE_ 비밀 변수`);
  }
  for (const file of [...walk('src'), ...walk('api'), ...walk('tests'), '.env.example', 'vercel.json']) {
    const text = readFileSync(file, 'utf8');
    const m = text.match(/sk-(?!test-SECRET)[A-Za-z0-9_-]{20,}/);
    assert.equal(m, null, `${file}에 API Key 형태의 문자열`);
  }
  const example = readFileSync('.env.example', 'utf8');
  assert.ok(/^OPENAI_API_KEY=$/m.test(example) && /^AI_ACCESS_CODE=$/m.test(example));
  assert.ok(!/^VITE_/m.test(example));
});
