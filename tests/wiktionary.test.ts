/**
 * Reading Wiktionary entries as text, from real pages saved once under tests/fixtures/wiktionary (API responses:
 * English Wiktionary's definition endpoint, and action=parse for the Vietnamese, French and German editions).
 * Also the reading-language helpers the look-up card uses.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { blockIsIn, candidateTitles, fromDefinitionJson, fromParsedPage, preferLanguage } from '../src/lib/wiktionary';
import { guessLanguage, langCode } from '../src/lib/dictionaries';

const DP = new new JSDOM('').window.DOMParser();
const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/wiktionary/${name}.json`, import.meta.url), 'utf8'));
const parsed = (name: string) => { const j = fixture(name); return fromParsedPage(j.parse.text, j.parse.title, DP); };
const noMarkup = (s: string) => !/[<>]/.test(s);

test('English Wiktionary: definitions grouped by language, text only, short examples kept', () => {
  const blocks = fromDefinitionJson(fixture('en-definition-maison'), DP);
  assert.deepEqual(blocks.map((b) => `${b.lang}/${b.pos}`).slice(0, 2), ['French/Noun', 'French/Adjective']);
  assert.equal(blocks[0].code, 'fr');
  assert.equal(blocks[0].senses[0].def, 'house');
  const adj = blocks[1];
  assert.equal(adj.senses[0].def, 'homemade');
  assert.equal(adj.senses[0].ex, 'une grande tarte maison');
  // "Middle French" sits under "other" and has no code.
  assert.ok(blocks.some((b) => b.lang === 'Middle French' && !b.code));
  for (const b of blocks) for (const s of b.senses) assert.ok(noMarkup(s.def) && noMarkup(s.ex ?? ''));
});

test('English Wiktionary: "plural of house" points to the base form', () => {
  const blocks = fromDefinitionJson(fixture('en-definition-houses'), DP);
  const noun = blocks.find((b) => b.lang === 'English' && b.pos === 'Noun')!;
  assert.match(noun.senses[0].def, /^plural of house$/);
  assert.equal(noun.formOf, 'house');
});

test('Vietnamese Wiktionary: English words glossed in Vietnamese, parts of speech from the headings', () => {
  const blocks = parsed('vi-house');
  assert.equal(blocks[0].lang, 'Tiếng Anh');
  assert.equal(blocks[0].pos, 'Danh từ');
  assert.equal(blocks[0].senses[0].def, 'Nhà ở, căn nhà, tòa nhà.');
  // The example under a sense is kept, its own list is not part of the definition.
  const second = blocks[0].senses[1];
  assert.equal(second.def, 'Nhà, chuồng.');
  assert.equal(second.ex, 'the house of God — nhà thờ');
  assert.deepEqual(blocks.map((b) => b.pos), ['Danh từ', 'Ngoại động từ', 'Nội động từ']);
});

test('the reading language comes first, matched by the code a heading carries or by the edition\'s name for it', () => {
  const blocks = parsed('vi-book');
  assert.equal(blocks[0].lang, 'Tiếng Anh');
  const fr = preferLanguage(blocks, 'fr', 'vi');
  assert.equal(fr[0].lang, 'Tiếng Pháp');
  assert.equal(fr[0].senses[0].def, 'Sổ cá ngựa.');
  assert.equal(preferLanguage(blocks, 'en', 'vi')[0].lang, 'Tiếng Anh');
  // By name alone: Intl's French name in Vietnamese is "Tiếng Pháp".
  assert.ok(blockIsIn({ lang: 'Tiếng Pháp', pos: '', senses: [] }, 'fr', 'vi'));
  assert.ok(blockIsIn({ lang: 'Haus', pos: '', senses: [] }, 'de', 'de') === false);
  assert.ok(blockIsIn({ lang: 'Deutsch', pos: '', senses: [] }, 'de', 'de'));
  assert.ok(blockIsIn({ lang: '漢語', pos: '', senses: [] }, 'zh', 'zh'));
});

test('French Wiktionary: senses without their quotations, qualifiers kept', () => {
  const blocks = parsed('fr-chaumiere');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].lang, 'Français');
  assert.equal(blocks[0].code, 'fr');
  assert.equal(blocks[0].pos, 'Nom commun');
  assert.equal(blocks[0].senses[0].def, 'Petite maison couverte d’un toit de chaume.');
  assert.equal(blocks[0].senses[2].def, '(Sens figuré) Tout lieu d\'habitation familiale, foyer.');
  for (const s of blocks[0].senses) assert.ok(s.def.length < 200 && !s.def.includes('—'));
});

test('German Wiktionary: the numbered "Bedeutungen" lines, each with its first example from "Beispiele"', () => {
  const blocks = parsed('de-gebaeude');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].lang, 'Deutsch');
  assert.equal(blocks[0].pos, 'Substantiv, n');
  const first = blocks[0].senses[0];
  assert.match(first.def, /^ein vom Menschen errichtetes/);
  assert.ok(!first.def.startsWith('['));
  assert.equal(first.ex, 'Jedes Haus ist ein Gebäude.');
});

test('missing pages: lower-case, capitalised and English base forms to try', () => {
  assert.deepEqual(candidateTitles('Houses'), ['houses', 'house', 'hous']);
  assert.deepEqual(candidateTitles('haus'), ['Haus', 'hau']);
  assert.deepEqual(candidateTitles('studies'), ['Studies', 'study', 'studie', 'studi']);
  assert.deepEqual(candidateTitles('Maison'), ['maison']);
});

test('book languages: codes from EPUB and Gutenberg metadata, and a guess from the text', () => {
  assert.equal(langCode('en-US'), 'en');
  assert.equal(langCode('fre'), 'fr');
  assert.equal(langCode('fr; en'), 'fr');
  assert.equal(langCode(''), undefined);
  assert.equal(langCode('English'), undefined);
  assert.equal(guessLanguage('Il était une fois une petite maison dans la forêt, et elle avait un toit de chaume. Le vent soufflait sur les champs et les enfants jouaient pour la journée avec le chien.'), 'fr');
  assert.equal(guessLanguage('It was the best of times, it was the worst of times, it was the age of wisdom, and he was at the house with his dog for the day.'), 'en');
  assert.equal(guessLanguage('Tôi đã đọc cuốn sách này ở thư viện của trường đại học.'), 'vi');
  assert.equal(guessLanguage('Он вошёл в дом и сел у окна.'), 'ru');
  assert.equal(guessLanguage('short'), undefined);
});
