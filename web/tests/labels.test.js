import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DIFFICULTIES } from '../lib/data.js';
import { normalizeSettings } from '../lib/game.js';
import { PREPARATIONS } from '../lib/storage.js';
import { STRATEGIES } from '../lib/strategy-content.js';
import {
  DIFFICULTY_LABELS, PREPARATION_LABELS, ERROR_MODE_LABELS, THEME_LABELS, TIER_LABELS, TECHNIQUE_LABELS,
  difficultyLabel, preparationLabel, errorModeLabel, tierLabel, techniqueLabel,
  plural, cellName, cellOf, cellShort, formatRating, formatNumber, formatDateTime,
} from '../lib/labels.js';

const NBSP = String.fromCharCode(160);

test('every stored value has a Russian label, and the English keys stay exactly as they are saved', () => {
  assert.deepEqual([...DIFFICULTIES], ['Easy', 'Medium', 'Hard', 'Expert', 'Extreme', 'Ultra Extreme'], 'stored levels must not be translated');
  assert.deepEqual(Object.keys(DIFFICULTY_LABELS), [...DIFFICULTIES]);
  assert.deepEqual(DIFFICULTY_LABELS, { Easy: 'Лёгкий', Medium: 'Средний', Hard: 'Сложный', Expert: 'Эксперт', Extreme: 'Экстрим', 'Ultra Extreme': 'Ультраэкстрим' });
  assert.deepEqual(Object.keys(PREPARATION_LABELS), Object.keys(PREPARATIONS));
  assert.deepEqual(Object.values(PREPARATIONS), ['Easy', 'Medium', 'Hard', 'Expert']);
  for (const level of Object.values(PREPARATIONS)) assert.ok(difficultyLabel(level) && difficultyLabel(level) !== level, `${level} has no Russian label`);
  assert.deepEqual(ERROR_MODE_LABELS, { immediate: 'Проверка сразу', completion: 'Проверка в конце', off: 'Без проверки' });
  assert.deepEqual(THEME_LABELS, { system: 'Системная', light: 'Светлая', dark: 'Тёмная' });
  // The keys are real stored values: the game accepts each of them unchanged.
  for (const mode of Object.keys(ERROR_MODE_LABELS)) assert.equal(normalizeSettings({ errorMode: mode }).errorMode, mode);
  for (const theme of Object.keys(THEME_LABELS)) assert.equal(normalizeSettings({ theme }).theme, theme);
  assert.deepEqual(Object.keys(TIER_LABELS), ['TRIVIAL', 'BASIC', 'INTERMEDIATE', 'ADVANCED', 'EXTREME']);
  assert.equal(tierLabel('EXTREME'), 'экстремальный');
  assert.equal(preparationLabel('experienced'), 'Опытный');
  // Labels are Russian words only: Latin letters would be an untranslated leftover.
  for (const map of [DIFFICULTY_LABELS, PREPARATION_LABELS, ERROR_MODE_LABELS, THEME_LABELS, TIER_LABELS, TECHNIQUE_LABELS]) {
    for (const label of Object.values(map)) assert.match(label, /^[А-Яа-яЁё ]+$/, label);
  }
});

test('unknown or damaged values fall back to the raw text and never reach Object.prototype', () => {
  assert.equal(difficultyLabel('Impossible'), 'Impossible');
  for (const damaged of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
    assert.equal(difficultyLabel(damaged), damaged);
    assert.equal(preparationLabel(damaged), damaged);
    assert.equal(tierLabel(damaged), damaged);
    assert.equal(techniqueLabel(damaged), damaged);
    assert.equal(errorModeLabel(damaged), 'Режим проверки неизвестен');
  }
  for (const missing of [null, undefined, '', 5, {}]) {
    assert.equal(difficultyLabel(missing), null);
    assert.equal(preparationLabel(missing), null);
    assert.equal(tierLabel(missing), null);
    assert.equal(errorModeLabel(missing), 'Режим проверки неизвестен');
  }
  assert.equal(errorModeLabel('x'), 'Режим проверки неизвестен');
  assert.equal(techniqueLabel(null), null);
});

test('technique names reuse the lesson titles, triples follow the pairs and every other technique stays in English', () => {
  const titles = new Map(STRATEGIES.map(lesson => [lesson.term, lesson.title]));
  for (const term of ['Full House', 'Naked Single', 'Hidden Single', 'Naked Pair', 'Hidden Pair']) {
    assert.equal(TECHNIQUE_LABELS[term], titles.get(term), `${term} must use its lesson title word for word`);
  }
  assert.equal(TECHNIQUE_LABELS['Naked Triple'], 'Открытая тройка');
  assert.equal(TECHNIQUE_LABELS['Hidden Triple'], 'Скрытая тройка');
  assert.equal(TECHNIQUE_LABELS['Naked Triple'].replace('тройка', 'пара'), titles.get('Naked Pair'));
  assert.equal(TECHNIQUE_LABELS['Hidden Triple'].replace('тройка', 'пара'), titles.get('Hidden Pair'));
  assert.equal(techniqueLabel('Naked Single'), 'Единственный кандидат (Naked Single)');
  assert.equal(techniqueLabel('Hidden Triple'), 'Скрытая тройка (Hidden Triple)');
  for (const name of ['Locked Candidates', 'X-Wing', 'XY-Wing', 'Skyscraper', 'AIC', 'Grouped AIC']) assert.equal(techniqueLabel(name), name);
});

test('plural picks the Russian form for every count class', () => {
  const form = count => plural(count, 'one', 'few', 'many');
  for (const count of [1, 21, 31, 101, 121]) assert.equal(form(count), 'one', String(count));
  for (const count of [2, 3, 4, 22, 24, 102, 122]) assert.equal(form(count), 'few', String(count));
  for (const count of [0, 5, 9, 10, 11, 12, 13, 14, 15, 20, 25, 100, 111, 112, 113, 114, 211]) assert.equal(form(count), 'many', String(count));
  assert.equal(form(-1), 'one');
  assert.equal(form(2.9), 'few');
  assert.equal(form(Number.NaN), 'many');
  const clues = count => `${count} ${plural(count, 'цифра', 'цифры', 'цифр')}`;
  assert.deepEqual([22, 25, 31, 11].map(clues), ['22 цифры', '25 цифр', '31 цифра', '11 цифр']);
  const given = count => `${count} ${plural(count, 'исходная цифра', 'исходные цифры', 'исходных цифр')}`;
  assert.deepEqual([22, 25, 21].map(given), ['22 исходные цифры', '25 исходных цифр', '21 исходная цифра']);
  const fresh = count => `${count} ${plural(count, 'новая', 'новые', 'новых')}`;
  assert.deepEqual([1, 2, 8, 0].map(fresh), ['1 новая', '2 новые', '8 новых', '0 новых']);
});

test('cells are named by row and column the way the lessons do', () => {
  assert.equal(cellName(0), 'Строка 1, столбец 1');
  assert.equal(cellName(40), 'Строка 5, столбец 5');
  assert.equal(cellName(80), 'Строка 9, столбец 9');
  assert.equal(cellOf(13), 'строки 2, столбца 5');
  assert.equal(cellOf(80), 'строки 9, столбца 9');
  assert.equal(cellShort(0), `стр.${NBSP}1 · стб.${NBSP}1`);
  assert.equal(cellShort(80), `стр.${NBSP}9 · стб.${NBSP}9`);
  assert.equal(cellShort(80).split(NBSP).length, 3, 'only the abbreviations are glued to their numbers');
});

test('ratings and numbers use a decimal comma with the previous precision', () => {
  assert.equal(formatRating(9.486416), '9,49');
  assert.equal(formatRating(1.5), '1,50');
  assert.equal(formatRating(30), '30');
  assert.equal(formatRating(35.0), '35');
  assert.equal(formatRating(0), '0');
  assert.equal(formatNumber(3.2), '3,2');
  assert.equal(formatNumber(30), '30');
  assert.equal(formatNumber(12.25), '12,25');
});

const russianDates = Intl.DateTimeFormat.supportedLocalesOf('ru-RU').length > 0;
test('dates are formatted in Russian without depending on the exact ICU wording', { skip: !russianDates && 'this Node build has no ru-RU locale data' }, () => {
  const text = formatDateTime(Date.UTC(2026, 9, 21, 12, 30));
  assert.match(text, /2026/);
  assert.match(text, /\d{1,2}:\d{2}/);
  assert.match(text, /\p{Script=Cyrillic}/u, 'the month must be written in Russian');
});

test('the label module stays free of game, storage and DOM access', async () => {
  const code = await readFile(new URL('../lib/labels.js', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /^\s*import\b/m, 'labels.js must not import anything');
  assert.doesNotMatch(code, /(?:localStorage|saveGame|loadSave|SudokuGame|document\.|window\.|fetch\()/);
});

test('the localized page keeps its wiring: lang, selectors and the removed certification prefix', async () => {
  const [html, script] = await Promise.all(['../index.html', '../app.js'].map(file => readFile(new URL(file, import.meta.url), 'utf8')));
  assert.match(html, /<html lang="ru">/);
  assert.match(html, /<h1 lang="en">/, 'the brand name keeps its English pronunciation');
  assert.doesNotMatch(html, /cert-prefix/);
  assert.doesNotMatch(script, /cert-prefix/, 'the script must not select an element the page no longer has');
  assert.doesNotMatch(script, /\.lang = strategy/, 'the dialog language follows the document');
  // Ids come from the static page or from the templates and assignments inside the script.
  const defined = new Set([...html.matchAll(/\bid="([\w-]+)"/g), ...script.matchAll(/\bid="([\w-]+)"/g), ...script.matchAll(/\.id = '([\w-]+)'/g)].map(match => match[1]));
  const selected = [...script.matchAll(/\$\('#([\w-]+)'\)/g)].map(match => match[1]);
  assert.ok(selected.length > 40, 'the selector scan found nothing to check');
  for (const id of selected) assert.ok(defined.has(id), `app.js selects #${id}, but no markup defines it`);
});
