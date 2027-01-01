import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareTitles, groupOf, search, fromQwerty } from '../site/hangul.js';

const docs = (...titles) => titles.map((t) => {
  const [dir, title] = t.includes('/') ? t.split('/') : ['', t];
  return { title, dir };
});
const find = (q, ...titles) => search(docs(...titles), q).hits.map((h) => h.doc.title);

test('sorts ㄱㄴㄷ, then A–Z, then numbers', () => {
  const sorted = ['2026 일정', 'Resume', '하자 보수', '까치', '나무', '가방', 'apple', '기차', '다리', '쓰기', '아침', '사과']
    .sort(compareTitles);
  assert.deepEqual(sorted, ['가방', '기차', '까치', '나무', '다리', '사과', '쓰기', '아침', '하자 보수', 'apple', 'Resume', '2026 일정']);
});

test('orders numbers by value', () => {
  assert.deepEqual(['제10장', '제2장', '제1장'].sort(compareTitles), ['제1장', '제2장', '제10장']);
});

test('groups by first letter, ignoring leading symbols', () => {
  assert.equal(groupOf('(주)한국'), 'ㅎ');
  assert.equal(groupOf('「민법」 해설'), 'ㅁ');
  assert.equal(groupOf('[2024] 계약서'), 'ㄱ');
  assert.equal(groupOf('[3]덴톤플렉스'), 'ㄷ');
  assert.equal(groupOf('[공지] (긴급) 안내'), 'ㅇ');
  assert.equal(groupOf('(가)'), 'ㄱ');
  assert.equal(groupOf('쌍둥이'), 'ㅅ');
  assert.equal(groupOf('Ábc'), 'A');
  assert.equal(groupOf('ㄱ 모음'), 'ㄱ');
  assert.equal(groupOf('民法'), '#');
  assert.equal(groupOf('---'), '#');
});

test('matches initial consonants', () => {
  assert.deepEqual(find('ㄱㅇㅅ', '근로계약서', '영수증'), ['근로계약서']);
  assert.deepEqual(find('ㄱㄹㄱㅇㅅ', '근로 계약서'), ['근로 계약서']);
  assert.deepEqual(find('ㄳ', '감사 보고서', '나무'), ['감사 보고서']);
});

test('matches while a syllable is still being typed', () => {
  for (const q of ['ㄱ', '계', '계ㅇ', '계야', '계약', '계약ㅅ', '계약서']) {
    assert.deepEqual(find(q, '계약서'), ['계약서'], q);
  }
  assert.deepEqual(find('고', '과제'), ['과제']);
  assert.deepEqual(find('갓', '가스 점검'), ['가스 점검']);
  assert.deepEqual(find('갑', '값 비교'), ['값 비교']);
  assert.deepEqual(find('값', '갑상선'), ['갑상선']);
  assert.deepEqual(find('계야서', '계약서'), []);
});

test('handles several words, folders, case and symbols', () => {
  assert.deepEqual(find('계약 2024', '2024 임대 계약서', '2023 계약서'), ['2024 임대 계약서']);
  assert.deepEqual(find('회사 계약', '회사/계약서', '개인/계약서'), ['계약서']);
  assert.deepEqual(find('RESUME', 'resume'), ['resume']);
  assert.deepEqual(find('c++ (', 'C++ (입문)'), ['C++ (입문)']);
  assert.deepEqual(find('2024-01', '회의록 2024-01'), ['회의록 2024-01']);
  for (const ch of '\\^$.*+?()[]{}|/-_#&!~<>"\'') assert.doesNotThrow(() => find(ch, '문서'), ch);
});

test('ranks matches at the start of the title first', () => {
  assert.deepEqual(find('계약', '근로계약서', '임대 계약서', '계약서'), ['계약서', '임대 계약서', '근로계약서']);
});

test('accepts decomposed (NFD) Korean from macOS', () => {
  assert.deepEqual(find('계약'.normalize('NFD'), '계약서'), ['계약서']);
});

test('recovers Korean typed on an English layout', () => {
  assert.equal(fromQwerty('rPdir'), '계약');
  assert.equal(fromQwerty('rkqtl'), '갑시');
  assert.equal(fromQwerty('rkqtdl'), '값이');
  assert.equal(fromQwerty('ghkrdls'), '확인');
  assert.equal(fromQwerty('dml'), '의');
  const r = search(docs('계약서', 'Resume'), 'rPdir');
  assert.deepEqual([r.hits[0].doc.title, r.corrected, r.query], ['계약서', true, '계약']);
  assert.equal(search(docs('계약서', 'Resume'), 'res').corrected, undefined);
});
