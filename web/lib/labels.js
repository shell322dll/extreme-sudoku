/**
 * Russian display labels for stored and dataset values. Pure: no DOM, game, storage or data access.
 * Display only: keys and stored values stay English everywhere else; never persist, compare or parse these strings.
 */
// Own keys only: a damaged stored value such as "constructor" must not reach Object.prototype.
const pick = (map, key) => typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : null;
const raw = value => typeof value === 'string' && value ? value : null;

export const DIFFICULTY_LABELS = Object.freeze({ Easy: 'Лёгкий', Medium: 'Средний', Hard: 'Сложный', Expert: 'Эксперт', Extreme: 'Экстрим', 'Ultra Extreme': 'Ультраэкстрим' });
export const PREPARATION_LABELS = Object.freeze({ beginner: 'Новичок', amateur: 'Любитель', experienced: 'Опытный', expert: 'Эксперт' });
export const ERROR_MODE_LABELS = Object.freeze({ immediate: 'Проверка сразу', completion: 'Проверка в конце', off: 'Без проверки' });
export const THEME_LABELS = Object.freeze({ system: 'Системная', light: 'Светлая', dark: 'Тёмная' });
export const TIER_LABELS = Object.freeze({ TRIVIAL: 'простейший', BASIC: 'базовый', INTERMEDIATE: 'средний', ADVANCED: 'продвинутый', EXTREME: 'экстремальный' });
// Same words as the lesson titles in strategy-content.js (triples follow the pairs); every other technique keeps its English name.
export const TECHNIQUE_LABELS = Object.freeze({
  'Full House': 'Последняя пустая клетка',
  'Naked Single': 'Единственный кандидат',
  'Hidden Single': 'Единственное место для цифры',
  'Naked Pair': 'Открытая пара',
  'Hidden Pair': 'Скрытая пара',
  'Naked Triple': 'Открытая тройка',
  'Hidden Triple': 'Скрытая тройка',
});

// Unknown or damaged values fall back to the raw string, so nothing is hidden or broken.
export const difficultyLabel = value => pick(DIFFICULTY_LABELS, value) ?? raw(value);
export const preparationLabel = value => pick(PREPARATION_LABELS, value) ?? raw(value);
export const errorModeLabel = value => pick(ERROR_MODE_LABELS, value) ?? 'Режим проверки неизвестен';
export const tierLabel = value => pick(TIER_LABELS, value) ?? raw(value);
/** «Русское (English)» for the techniques that have a lesson, the English name alone for the rest. */
export const techniqueLabel = name => {
  const label = pick(TECHNIQUE_LABELS, name);
  return label ? `${label} (${name})` : name;
};

/** Russian plural form for a whole number: 1 цифра, 2–4 цифры, 5–20 цифр, 21 цифра, 111 цифр. */
export function plural(count, one, few, many) {
  const n = Math.abs(Math.trunc(count)) % 100, last = n % 10;
  if (n >= 11 && n <= 14) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

const rowNumber = index => Math.floor(index / 9) + 1;
const columnNumber = index => index % 9 + 1;
/** A cell on its own (screen readers): «Строка 5, столбец 4». */
export const cellName = index => `Строка ${rowNumber(index)}, столбец ${columnNumber(index)}`;
/** A cell inside a sentence, as in the lessons: «в клетке строки 5, столбца 4». */
export const cellOf = index => `строки ${rowNumber(index)}, столбца ${columnNumber(index)}`;
/** Compact on-screen label; non-breaking spaces keep each abbreviation with its number. */
export const cellShort = index => `стр.\u00a0${rowNumber(index)} · стб.\u00a0${columnNumber(index)}`;

/** Two decimals for fractions, none for whole numbers (as before), with a decimal comma. */
export const formatRating = value => value.toFixed(value % 1 ? 2 : 0).replace('.', ',');
export const formatNumber = value => String(value).replace('.', ',');
export const formatDateTime = ms => new Date(ms).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
