import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPassage, enginesFor, firstGuess, googleTranslateUrl, hasWords, sourceLanguage, textKey, toLanguage, translate, TranslateError } from '../src/lib/translate';

type G = { Translator?: unknown };
const g = globalThis as G;

test('a PDF passage is joined before it is translated', () => {
  assert.equal(cleanPassage('support for applica-\ntions  that\nscale'), 'support for applications that scale');
  assert.equal(cleanPassage('both pre- and post-commit'), 'both pre- and post-commit');
});

test('browser languages map to the ones offered', () => {
  assert.equal(toLanguage('vi-VN'), 'vi');
  assert.equal(toLanguage('zh-TW'), 'zh-Hant');
  assert.equal(toLanguage('zh-CN'), 'zh');
  assert.equal(toLanguage('nb-NO'), 'no');
  assert.equal(toLanguage('xx'), undefined);
  assert.equal(firstGuess(['en-GB', 'vi']), 'vi');
  assert.equal(firstGuess(['en-US']), '');
});

test('what is worth translating, and what language it is in', () => {
  assert.ok(hasWords('Spanner is scalable.'));
  assert.ok(hasWords('数据库'));
  assert.ok(!hasWords('12.5 + 3 = 15.5 [4]'));
  assert.ok(!hasWords('https://example.com/a'));
  assert.equal(sourceLanguage('leader', 'en-US'), 'en');
  assert.equal(sourceLanguage('Le système est réparti dans le monde et les données sont dans des centres qui ne sont pas proches.', 'en'), 'fr');
  assert.notEqual(textKey('ab'), textKey('ba'));
});

test('the browser translates on the device, once per passage', async () => {
  let calls = 0;
  g.Translator = {
    availability: async (o: { targetLanguage: string }) => (o.targetLanguage === 'ca' ? 'unavailable' : 'available'),
    create: async () => ({ translate: async (t: string) => { calls++; return `vi:${t}`; } }),
  };
  const req = { text: 'A leader\nlease.', from: 'en', to: 'vi', engine: 'auto' as const };
  assert.deepEqual(await translate(req), { text: 'vi:A leader lease.', from: 'en', by: 'device' });
  await translate(req);
  assert.equal(calls, 1);
  assert.equal((await enginesFor('en', 'ca')).device, 'unavailable');
  const why = (to: string) => translate({ ...req, to }).then(() => 'none', (e: TranslateError) => e.problem);
  assert.equal(await why('ca'), 'no-engine');
  assert.equal(await why('en'), 'same');
  assert.equal(await why(''), 'no-language');
});

test('a language that still has to be downloaded asks for a tap, then works', async () => {
  let allowed = false;
  g.Translator = {
    availability: async () => 'downloadable',
    create: async () => { if (!allowed) throw new DOMException('needs a gesture', 'NotAllowedError'); return { translate: async () => 'oui' }; },
  };
  const req = { text: 'yes indeed', from: 'en', to: 'fr', engine: 'device' as const };
  await assert.rejects(translate(req), (e: TranslateError) => e.problem === 'needs-tap');
  allowed = true;
  assert.equal((await translate(req)).text, 'oui');
  delete g.Translator;
});

test('Claude gets the passage, its sentence and the title, and streams the answer', async () => {
  const bag = new Map([['grove.papers.anthropicKey', 'test-key']]);
  const had = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => bag.get(k) ?? null, setItem: () => undefined, removeItem: () => undefined } });
  let body: { system: string; messages: { content: string }[] } | null = null;
  const events = [
    { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'người ' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'dẫn đầu' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 3 } },
    { type: 'message_stop' },
  ];
  globalThis.fetch = (async (_: unknown, init: RequestInit) => {
    body = JSON.parse(String(init.body));
    return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
  }) as typeof fetch;
  try {
    const seen: string[] = [];
    const r = await translate({ text: 'leader', from: 'en', to: 'vi', engine: 'auto', title: 'Paxos', context: 'The leader holds a lease.', onText: (t) => seen.push(t) });
    assert.deepEqual(r, { text: 'người dẫn đầu', from: 'en', by: 'claude' });
    assert.deepEqual(seen, ['người ', 'người dẫn đầu']);
    assert.match(body!.system, /from English into Vietnamese/);
    assert.match(body!.messages[0].content, /<source>Paxos<\/source>\n<context>The leader holds a lease\.<\/context>\n<passage>leader<\/passage>/);
  } finally {
    globalThis.fetch = had;
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test('the Google Translate link uses its language codes', () => {
  assert.match(googleTranslateUrl('hello there', 'zh-Hant'), /tl=zh-TW.*text=hello\+there/);
});
