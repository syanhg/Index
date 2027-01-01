import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchPages, wordsOn } from '../site/pages.js';

const docs = [
  ['표지', '장 점막의 면역 기능을 돕는 글루타치온(Glutathione)과 비타민C'],
  ['글루타치온 함량', '글루타치온 대사', 'work and network'],
  [['사진에서 읽은 글루타치온']],
];
const find = (query) => searchPages(docs, query).map((d) => [d.index, ...d.pages]);

test('lists matching pages, documents with the most pages first', () => {
  assert.deepEqual(find('글루타치온'), [[1, 1, 2], [0, 2], [2, 1]]);
});

test('ignores spacing and case, needs every word on the page', () => {
  assert.deepEqual(find('면역기능'), [[0, 2]]);
  assert.deepEqual(find('GLUTATHIONE 비타민'), [[0, 2]]);
  assert.deepEqual(find('글루타치온 없음'), []);
});

test('works while typing, but not for initial consonants or one letter', () => {
  assert.deepEqual(find('글루타ㅊ'), find('글루타'));
  assert.deepEqual(find('글루타치오'), find('글루타치온'));
  assert.deepEqual(find('ㄱㄹㅌ'), []);
  assert.deepEqual(find('장'), []);
});

test('Latin words match from their start', () => {
  assert.deepEqual(find('wor'), [[1, 3]]);
  assert.deepEqual(find('ork'), []);
});

test('excerpts mark the word', () => {
  const { text, marks } = searchPages(docs, '비타민')[0].hits[0]();
  assert.deepEqual(marks.map(([a, b]) => text.slice(a, b)), ['비타민']);
});

test('gives the words as written, and none for recognised pictures', () => {
  assert.deepEqual(wordsOn(docs[0][1], '면역기능'), ['면역 기능']);
  assert.deepEqual(wordsOn(docs[2][0], '글루타치온'), []);
});
