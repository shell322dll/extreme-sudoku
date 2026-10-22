import { SudokuGame } from './lib/game.js';
import { loadProductionPuzzles, certificationLabel, hardestStep, DIFFICULTIES } from './lib/data.js';
import { loadSave, saveGame, loadSettings, saveSettings, startedPuzzleIds, loadProfile, saveProfile, normalizeProfile, PREPARATIONS, migratePlayerData, savedGames, playerStatistics, restartSummary } from './lib/storage.js';
import { nextPuzzle } from './lib/selection.js';
import { openStrategyLibrary } from './lib/strategy-help.js';
import { THEME_LABELS, difficultyLabel, preparationLabel, errorModeLabel, tierLabel, techniqueLabel, plural, cellName, cellOf, cellShort, formatRating, formatNumber, formatDateTime } from './lib/labels.js';

const MESSAGES = Object.freeze({
  loadFailed: 'Не удалось загрузить базу Sudoku. Попробуйте обновить страницу.',
  noPuzzles: 'Сейчас нет доступных проверенных Sudoku.',
  allPlayed: 'Все доступные Sudoku этой сложности уже сыграны. Можно решить задачу ещё раз.',
  certificationNote: 'Эта задача прошла проверку уникальности, логических доказательств и альтернативных путей в текущей версии системы Extreme Sudoku.',
});
const mark = (name) => { try { performance.mark(`es:${name}`); } catch { /* optional instrumentation */ } };

const $ = (selector) => document.querySelector(selector);
const sheet = $('#sheet');
const sheetContent = $('#sheet-content');
const cells = [];
const numberButtons = [];
let puzzles = [];
let game;
let sheetReturnFocus;
let hintedCell = -1;
let storageAvailable = true;
let completionShown = false;
let appVersion = null;
let persistTimer = 0;
let reopenCompletion = false;
let settings = loadSettings();
let writer = false;
let lockPending = false;
let lockAbort;
let releaseWriter;
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const timeString = (seconds) => {
  const time = Math.max(0, Math.floor(seconds));
  const parts = [Math.floor(time / 60) % 60, time % 60];
  if (time >= 3600) parts.unshift(Math.floor(time / 3600));
  return parts.map((part) => String(part).padStart(2, '0')).join(':');
};
// The badge shows only the level name; the certified wording lives in its aria-label and in the result texts.
const levelTitle = (puzzle) => `${certificationLabel(puzzle) ? 'Сертифицированный уровень' : 'Уровень'} «${difficultyLabel(puzzle.difficulty)}»`;

function applyTheme() {
  const theme = game?.state.settings.theme || settings.theme || 'system';
  const resolved = theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
  $('meta[name="theme-color"]').content = resolved === 'dark' ? '#17221f' : '#f5f5f0';
}
applyTheme();
systemTheme.addEventListener('change', applyTheme);

function announce(message) { $('#announcement').textContent = message; }
function storageFailure() {
  storageAvailable = false;
  $('#storage-warning').hidden = false;
  $('#storage-warning').textContent = 'Не удалось сохранить прогресс. Не закрывайте вкладку и разрешите сайту хранить данные. Новые игры и перезапуск пока недоступны.';
}
function persist() {
  clearTimeout(persistTimer);
  if (!writer || !game) return false;
  storageAvailable = saveGame(game.snapshot());
  if (!storageAvailable) storageFailure();
  else $('#storage-warning').hidden = true;
  $('#save-status').textContent = storageAvailable ? 'Сохранено на устройстве' : 'Прогресс не сохраняется';
  return storageAvailable;
}
// Selection taps only move the cursor: defer the (large) save so a tap stays instant. Flushed when hidden.
function persistSoon() { clearTimeout(persistTimer); persistTimer = setTimeout(persist, 400); }

for (let rowIndex = 0; rowIndex < 9; rowIndex++) {
  const row = document.createElement('div');
  row.className = 'board-row';
  row.setAttribute('role', 'row');
  row.setAttribute('aria-rowindex', rowIndex + 1);
  for (let column = 0; column < 9; column++) {
    const index = rowIndex * 9 + column;
    const cell = document.createElement('button');
    cell.className = 'cell';
    cell.dataset.index = index;
    cell.setAttribute('role', 'gridcell');
    cell.setAttribute('aria-colindex', column + 1);
    cell.tabIndex = index === 0 ? 0 : -1;
    cell.addEventListener('click', () => {
      if (game?.state.status !== 'playing') return;
      game.select(index);
      render();
      persistSoon();
    });
    cells.push(cell);
    row.append(cell);
  }
  $('#board').append(row);
}
for (let digit = 1; digit <= 9; digit++) {
  const button = document.createElement('button');
  button.className = 'number-button';
  button.dataset.digit = digit;
  button.textContent = digit;
  button.setAttribute('aria-label', `Ввести ${digit}`);
  button.addEventListener('click', () => act(() => game.input(digit)));
  numberButtons.push(button);
  $('#number-pad').append(button);
}

function render() {
  const { puzzle, values, notes, selectedCell, notesMode, status, mistakes, history } = game.state;
  const selectedValue = values[selectedCell];
  const selectedRow = Math.floor(selectedCell / 9);
  const selectedColumn = selectedCell % 9;
  const checkErrors = game.state.settings.errorMode === 'immediate' || (game.state.settings.errorMode === 'completion' && values.every(Boolean));
  cells.forEach((cell, index) => {
    const value = values[index];
    const given = puzzle.puzzle[index] !== '0';
    const row = Math.floor(index / 9);
    const column = index % 9;
    const related = row === selectedRow || column === selectedColumn || (Math.floor(row / 3) === Math.floor(selectedRow / 3) && Math.floor(column / 3) === Math.floor(selectedColumn / 3));
    const wrong = checkErrors && value && value !== Number(puzzle.solution[index]);
    cell.className = ['cell', given && 'given', related && 'related', selectedValue && value === selectedValue && 'same-value', index === selectedCell && 'selected', wrong && 'error', index === hintedCell && 'hinted'].filter(Boolean).join(' ');
    cell.tabIndex = index === selectedCell ? 0 : -1;
    cell.setAttribute('aria-selected', String(index === selectedCell));
    cell.setAttribute('aria-readonly', String(given));
    const detail = value ? `${given ? 'исходная цифра' : 'цифра'} ${value}${wrong ? ', неверно' : ''}` : notes[index].length ? `заметки ${notes[index].join(', ')}` : 'пусто';
    cell.setAttribute('aria-label', `${cellName(index)}, ${detail}`);
    const content = value ? String(value) : notes[index].length ? `<span class="pencil-grid" aria-hidden="true">${Array.from({ length: 9 }, (_, n) => `<span>${notes[index].includes(n + 1) ? n + 1 : ''}</span>`).join('')}</span>` : '';
    if (cell.innerHTML !== content) cell.innerHTML = content;
  });
  $('#difficulty').textContent = difficultyLabel(puzzle.difficulty);
  $('#cert-badge').setAttribute('aria-label', `${levelTitle(puzzle)}. Открыть сведения о задаче`);
  $('#clues').textContent = `${puzzle.clues} ${plural(puzzle.clues, 'цифра', 'цифры', 'цифр')}`;
  $('#timer').textContent = timeString(game.elapsedSeconds());
  $('#mistakes').textContent = game.state.settings.errorMode === 'off' ? 'Без проверки ошибок' : `Ошибки: ${mistakes}`;
  $('#notes-button').setAttribute('aria-pressed', String(notesMode));
  $('#notes-label').textContent = notesMode ? 'Заметки вкл.' : 'Заметки';
  $('#input-mode').textContent = status === 'completed' ? 'Решено!' : notesMode ? 'Режим заметок' : 'Введите цифру';
  $('#selection-label').textContent = cellShort(selectedCell);
  $('#number-pad').classList.toggle('notes-active', notesMode);
  const paused = status === 'paused';
  $('#pause-overlay').hidden = !paused;
  $('#board').style.visibility = paused ? 'hidden' : '';
  $('#board').inert = paused;
  $('#pause-button').setAttribute('aria-label', paused ? 'Продолжить игру' : 'Поставить на паузу');
  $('#pause-button').innerHTML = paused ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7V5Z"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>';
  $('#pause-button').disabled = status === 'completed';
  $('#undo-button').disabled = status !== 'playing' || history.length === 0;
  $('#erase-button').disabled = status !== 'playing' || puzzle.puzzle[selectedCell] !== '0' || (!values[selectedCell] && notes[selectedCell].length === 0);
  $('#notes-button').disabled = status !== 'playing';
  $('#hint-button').disabled = status !== 'playing';
  numberButtons.forEach((button, n) => {
    const digit = n + 1;
    const completed = values.filter((value, i) => value === digit && value === Number(puzzle.solution[i])).length === 9;
    button.classList.toggle('complete', completed);
    button.disabled = status !== 'playing';
    button.setAttribute('aria-label', `${notesMode ? 'Переключить заметку' : 'Ввести'} ${digit}${completed ? ', все девять расставлены верно' : ''}`);
  });
  applyTheme();
}

function act(action) {
  if (!writer || !game || !action()) return;
  render();
  persist();
  if (game.state.status === 'completed' && !completionShown) {
    completionShown = true;
    announce('Задача решена!');
    showCompletion();
  }
}

function openSheet(title, content, opener, { strategy = false } = {}) {
  if (!sheet.open) {
    const active = opener || document.activeElement;
    // Safari touch activation does not necessarily focus the pressed button.
    sheetReturnFocus = active && active !== document.body && active !== document.documentElement ? active : game ? cells[game.state.selectedCell] : $('#home-button');
  }
  $('#sheet-title').textContent = title;
  sheet.classList.toggle('strategy-sheet', strategy);
  $('#close-sheet').setAttribute('aria-label', strategy ? 'Закрыть справку' : 'Закрыть окно');
  sheetContent.innerHTML = content;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  $('#close-sheet').focus({ preventScroll: true });
}
function closeSheet() { sheet.close(); }
$('#close-sheet').addEventListener('click', closeSheet);
sheet.addEventListener('close', () => {
  // A confirmed hint can immediately open the completion dialog.
  if (sheet.open) return;
  if (sheetReturnFocus?.isConnected && !sheetReturnFocus.disabled) sheetReturnFocus.focus({ preventScroll: true });
  else if (game) cells[game.state.selectedCell].focus({ preventScroll: true });
  // Details opened from the completion screen return to it when closed.
  const back = reopenCompletion;
  reopenCompletion = false;
  if (back && game?.state.status === 'completed') showCompletion();
});
sheet.addEventListener('click', (event) => {
  if (event.target !== sheet) return;
  const rect = sheet.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeSheet();
});

function showMenu(event) {
  openSheet('Меню', `<div class="menu-list"><button data-menu="home">Мои игры и профиль</button><button data-menu="new">Новая игра <span aria-hidden="true">↗</span></button><button data-menu="stats">Статистика и история</button>${game ? `${game.state.status !== 'completed' ? '<button data-menu="restart">Начать задачу заново</button>' : ''}<button data-menu="settings">Настройки</button><button data-menu="details">О задаче</button>` : ''}<button data-menu="strategies" lang="ru">Помощь: способы решения</button><button data-menu="help" lang="ru">Управление и клавиатура</button></div>`, event?.currentTarget);
  sheetContent.querySelectorAll('[data-menu]').forEach((button) => button.addEventListener('click', () => ({ home: showHome, new: showNewGame, stats: showStatistics, restart: showRestart, settings: showSettings, details: showDetails, help: showHelp, strategies: showStrategies })[button.dataset.menu]()));
}

const pickPuzzle = (difficulty = null) => nextPuzzle(puzzles, { currentId: game?.state.puzzle.id ?? null, started: startedPuzzleIds(), difficulty });

function startGame(puzzle, { fresh = false, restartedAttempt = null } = {}) {
  if (!writer || !loadProfile()) return false;
  if (game) { game.pause(); if (!persist()) return false; }
  const candidate = new SudokuGame(puzzle, { saved: fresh ? null : loadSave(puzzle.id), settings: loadSettings() });
  if (restartedAttempt) candidate.state.restartedAttempt = restartSummary(restartedAttempt);
  if (!fresh && !loadSave(puzzle.id)) return false;
  if (document.hidden) candidate.pause();
  if (!saveGame(candidate.snapshot())) {
    storageFailure();
    // A committed board is authoritative even if its secondary history write failed.
    // Its embedded restart summary lets the next save/migration repair the history.
    if (loadSave(puzzle.id)?.attemptId !== candidate.state.attemptId) return false;
    candidate.pause();
  }
  game = candidate;
  hintedCell = -1;
  completionShown = game.state.status === 'completed';
  $('#home').hidden = true;
  $('#game').hidden = false;
  $('#home-button').hidden = false;
  render();
  closeSheet();
  if (completionShown) showCompletion();
  return true;
}

function showNewGame(event) {
  if (!writer || !loadProfile()) return;
  if (game) { game.pause(); render(); persist(); }
  const seen = new Set(startedPuzzleIds());
  const remaining = puzzles.filter(puzzle => !seen.has(puzzle.id));
  const offered = DIFFICULTIES.filter((difficulty) => puzzles.some((puzzle) => puzzle.difficulty === difficulty));
  const counts = Object.fromEntries(DIFFICULTIES.map((difficulty) => [difficulty, remaining.filter((puzzle) => puzzle.difficulty === difficulty).length]));
  const recommended = PREPARATIONS[loadProfile().preparation];
  let chosen = offered.includes(recommended) ? recommended : offered[0];
  openSheet('Новая игра', `<p>Для вашей подготовки рекомендуем уровень <strong>«${escapeHTML(difficultyLabel(recommended))}»</strong>. Можно выбрать любой доступный уровень.</p><p class="small-print">Здесь только задачи, которые вы ещё не начинали. Незавершённые партии остаются сохранёнными.</p><div class="difficulty-list">${offered.map((difficulty) => `<button class="difficulty-choice" data-difficulty="${escapeHTML(difficulty)}" aria-pressed="${difficulty === chosen}"><strong>${escapeHTML(difficultyLabel(difficulty))}</strong><span>${counts[difficulty]} ${plural(counts[difficulty], 'новая', 'новые', 'новых')}</span></button>`).join('')}</div><p id="exhausted-message" role="status"></p><div class="dialog-actions"><button id="continue-games" class="secondary">Мои игры</button><button id="start-game" class="primary">Начать игру</button></div>`, event?.currentTarget);
  const refresh = () => {
    $('#start-game').disabled = !counts[chosen];
    $('#exhausted-message').textContent = counts[chosen] ? '' : 'На этом уровне пока нет новых задач. Выберите другой уровень или продолжите незавершённую партию.';
  };
  refresh();
  $('#continue-games').addEventListener('click', showHome);
  sheetContent.querySelectorAll('[data-difficulty]').forEach((button) => button.addEventListener('click', () => {
    chosen = button.dataset.difficulty;
    sheetContent.querySelectorAll('[data-difficulty]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    refresh();
  }));
  $('#start-game').addEventListener('click', () => {
    const choice = pickPuzzle(chosen);
    if (!choice) return;
    if (startGame(choice.puzzle, { fresh: true })) {
      cells[game.state.selectedCell].focus({ preventScroll: true });
      announce(`Новая задача, уровень «${difficultyLabel(choice.puzzle.difficulty)}». Исходных цифр: ${choice.puzzle.clues}.`);
    }
  });
}

function showRestart() {
  if (!writer || !game || game.state.status === 'completed') return;
  game.pause(); render(); persist();
  openSheet('Начать заново?', '<p>Текущая незавершённая попытка сохранится в истории. Новая попытка этой задачи начнётся с пустыми клетками, без заметок и с нулевым временем. Задача по-прежнему будет считаться начатой и не появится среди новых.</p><div class="dialog-actions"><button id="cancel-restart" class="secondary">Играть дальше</button><button id="confirm-restart" class="primary">Начать заново</button></div>');
  $('#cancel-restart').addEventListener('click', closeSheet);
  $('#confirm-restart').addEventListener('click', () => {
    if (!writer || !persist()) { storageFailure(); return; }
    if (startGame(game.state.puzzle, { fresh: true, restartedAttempt: game.snapshot() })) announce('Начата новая попытка.');
  });
}

function profileForm(profile = null) {
  return `<form id="profile-form" class="profile-form"><label for="player-name">Ваше имя</label><input id="player-name" name="name" autocomplete="nickname" maxlength="64" required value="${escapeHTML(profile?.name ?? '')}" aria-describedby="profile-note"><label for="player-preparation">Уровень подготовки</label><select id="player-preparation" name="preparation" required><option value="">Выберите уровень</option>${Object.keys(PREPARATIONS).map((value) => `<option value="${value}" ${profile?.preparation === value ? 'selected' : ''}>${preparationLabel(value)} · уровень «${difficultyLabel(PREPARATIONS[value])}»</option>`).join('')}</select><p id="profile-note" class="small-print">Имя — от 1 до 32 символов. Подготовка определяет рекомендуемый стартовый уровень; все доступные уровни остаются открытыми.</p><p class="small-print">Один профиль, который хранится только в этом браузере. При очистке данных сайта профиль, партии и результаты удалятся. Аккаунтов и синхронизации между устройствами нет.</p><p id="profile-error" role="alert"></p><button id="save-profile" class="primary" type="submit">${profile ? 'Сохранить профиль' : 'Сохранить и выбрать задачу'}</button></form>`;
}

function bindProfileForm() {
  $('#profile-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!writer) return;
    const profile = normalizeProfile({ name: $('#player-name').value, preparation: $('#player-preparation').value });
    if (!profile) { $('#profile-error').textContent = 'Введите имя от 1 до 32 символов и выберите уровень подготовки.'; return; }
    if (!saveProfile(profile)) { $('#profile-error').textContent = 'Не удалось сохранить профиль. Разрешите сайту хранить данные и попробуйте снова.'; return; }
    showHome();
  });
}

function showProfile() {
  if (game) { game.pause(); render(); persist(); }
  openSheet('Ваш профиль', profileForm(loadProfile()));
  bindProfileForm();
  $('#player-name').focus();
}

function showHome() {
  if (!writer) return;
  reopenCompletion = false;
  if (game) { game.pause(); render(); persist(); }
  closeSheet();
  $('#game').hidden = true;
  $('#load-state').hidden = true;
  $('#home').hidden = false;
  $('#home-button').hidden = true;
  const profile = loadProfile();
  $('#menu-button').disabled = !profile;
  if (!profile) {
    $('#home').innerHTML = `<span class="eyebrow">МЕСТО ДЛЯ РАЗДУМИЙ</span><h2>Добро пожаловать в Extreme Sudoku</h2><p>Перед первой задачей создайте локальный профиль игрока.</p><button id="home-strategy-help" class="secondary home-study-button" lang="ru" aria-haspopup="dialog">Помощь: как решать судоку</button>${profileForm()}`;
    bindProfileForm();
    $('#home-strategy-help').addEventListener('click', showStrategies);
    return;
  }
  const saves = savedGames().filter(saved => saved.status !== 'completed');
  const stats = playerStatistics();
  $('#home').innerHTML = `<div class="home-heading"><div><span class="eyebrow">ВАШ УГОЛОК СУДОКУ</span><h2>Здравствуйте, ${escapeHTML(profile.name)}</h2></div><button id="edit-profile" class="secondary">Изменить профиль</button></div><p class="small-print">Подготовка: ${escapeHTML(preparationLabel(profile.preparation))} · рекомендуем уровень «${escapeHTML(difficultyLabel(PREPARATIONS[profile.preparation]))}». Ваш прогресс хранится в этом браузере.</p><div class="home-actions"><button id="home-new" class="primary">Новая игра</button><button id="home-stats" class="secondary">Статистика · решено: ${stats.solved}</button></div><h3>Незавершённые партии</h3><p class="small-print">После открытия сохранённая партия остаётся на паузе, пока вы не нажмёте «Продолжить игру».</p><div class="saved-list">${saves.length ? saves.map(saved => {
    const puzzle = puzzles.find(item => item.id === saved.puzzleId);
    return `<div class="saved-card"><div><strong>${escapeHTML(difficultyLabel(puzzle?.difficulty ?? saved.difficulty) ?? 'Задача недоступна')}</strong><p>${escapeHTML(saved.puzzleId)}</p><span class="small-print">${timeString((saved.elapsedMs ?? 0) / 1000)}${saved.timingMode !== 'active-v1' ? ' · включая время старого учёта' : ' · активное время'}</span></div><button class="secondary" data-continue="${escapeHTML(saved.puzzleId)}" ${puzzle ? '' : 'disabled'}>${puzzle ? 'Открыть' : 'Недоступна'}</button></div>`;
  }).join('') : '<p>Незавершённых партий нет. Выберите новую задачу, когда будете готовы.</p>'}</div>`;
  $('#edit-profile').addEventListener('click', showProfile);
  $('#home-new').addEventListener('click', showNewGame);
  $('#home-stats').addEventListener('click', showStatistics);
  const help = document.createElement('button');
  help.id = 'home-strategy-help';
  help.className = 'secondary';
  help.lang = 'ru';
  help.setAttribute('aria-haspopup', 'dialog');
  help.textContent = 'Помощь: как решать судоку';
  help.addEventListener('click', showStrategies);
  $('#home .home-actions').append(help);
  $('#home').querySelectorAll('[data-continue]').forEach(button => button.addEventListener('click', () => {
    const puzzle = puzzles.find(item => item.id === button.dataset.continue);
    if (puzzle) startGame(puzzle);
  }));
}

function showStatistics() {
  if (game) { game.pause(); render(); persist(); }
  const stats = playerStatistics();
  const history = [...stats.history].sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const date = value => Number.isFinite(value) ? formatDateTime(value) : 'Дата неизвестна';
  const resultTime = value => Number.isFinite(value) ? timeString(value / 1000) : 'время неизвестно';
  const recordRows = Object.values(stats.records).map(result => `<tr><td>${escapeHTML(difficultyLabel(result.difficulty) ?? 'Уровень неизвестен')}<small>${result.hintsUsed === 0 ? 'Без подсказок' : 'С подсказками'} · ${errorModeLabel(result.errorModesUsed[0])} · ${result.autoNotesUsed ? 'с автоудалением заметок' : 'без автоудаления заметок'}</small></td><td>${resultTime(result.elapsedMs)}</td></tr>`).join('');
  const levels = DIFFICULTIES.map(difficulty => {
    const completed = history.filter(result => result.status === 'completed' && result.difficulty === difficulty);
    if (!completed.length) return '';
    const active = completed.filter(result => result.timingMode === 'active-v1' && Number.isFinite(result.elapsedMs));
    return `<tr><td>${escapeHTML(difficultyLabel(difficulty))}</td><td>${completed.length}</td><td>${active.length ? resultTime(active.reduce((sum, result) => sum + result.elapsedMs, 0) / active.length) : '—'}</td></tr>`;
  }).join('');
  openSheet('Статистика и история', `<div class="result-stats"><div><strong>${stats.solved}</strong><span>Решено разных задач</span></div><div><strong>${stats.noReveal}</strong><span>Решено без подсказок</span></div><div><strong>${stats.inProgress}</strong><span>Не завершено</span></div></div><p class="small-print">Записано завершений: ${stats.completed}. ${stats.legacyUnknown ? `Старых решённых задач без подробного результата: ${stats.legacyUnknown}. ` : ''}Подсказка остаётся в счётчике даже после отмены хода.</p>${levels ? `<h3>По уровням сложности</h3><table class="history-table"><thead><tr><th>Уровень</th><th>Решено</th><th>Среднее активное время</th></tr></thead><tbody>${levels}</tbody></table>` : ''}<h3>Личные рекорды времени</h3><p class="small-print">Учитывается только активное время. Рекорды разделены по подсказкам, режиму проверки ошибок и автоудалению заметок. Партии со сменой режима проверки и со старым учётом времени не учитываются. Среднее время выше учитывает партии с любыми подсказками и настройками.</p>${recordRows ? `<table class="history-table"><thead><tr><th>Условия игры</th><th>Лучшее время</th></tr></thead><tbody>${recordRows}</tbody></table>` : '<p>Пока нет сопоставимых рекордов активного времени.</p>'}<h3>История попыток</h3><div class="history-list">${history.length ? history.map(result => `<article class="history-card"><strong>${escapeHTML(difficultyLabel(result.difficulty) ?? 'Уровень неизвестен')} · ${result.status === 'completed' ? 'Решено' : 'Начато заново'}</strong><p>${escapeHTML(result.puzzleId)}</p><p>${escapeHTML(date(result.completedAt))} · ${resultTime(result.elapsedMs)}${result.timingMode !== 'active-v1' ? ' (старый или смешанный учёт времени)' : ' (активное время)'}</p><p class="small-print">Подсказки: ${result.hintsUsed ?? 'неизвестно'} · Счётчик ошибок: ${result.mistakes ?? 'неизвестно'}<br>${result.errorModesUsed.length ? result.errorModesUsed.map(errorModeLabel).join(' → ') : 'Прежние режимы проверки неизвестны'} · Автоудаление заметок: ${result.autoNotesUsed == null ? 'неизвестно' : result.autoNotesUsed ? 'включалось' : 'выключено'}</p></article>`).join('') : '<p>Здесь появятся ваши завершённые попытки.</p>'}</div><p class="small-print">Счётчик ошибок зависит от режима проверки. Ноль при выключенной проверке не означает решения без ошибок. Все результаты хранятся только в этом браузере.</p>`);
}

function updateSettings(patch) {
  if (!writer) return;
  game.updateSettings(patch);
  if (!saveSettings(game.state.settings)) storageAvailable = false;
  render(); persist();
}
function showSettings() {
  const current = game.state.settings;
  openSheet('Устраивайтесь поудобнее', `<fieldset class="setting-group"><legend>Тема</legend><div class="segmented">${Object.entries(THEME_LABELS).map(([theme, label]) => `<button data-theme-choice="${theme}" aria-pressed="${current.theme === theme}">${label}</button>`).join('')}</div></fieldset><fieldset class="setting-group"><legend>Проверка ошибок</legend><div class="segmented">${[['immediate', 'Сразу'], ['completion', 'В конце'], ['off', 'Выкл.']].map(([mode, label]) => `<button data-error-mode="${mode}" aria-pressed="${current.errorMode === mode}">${label}</button>`).join('')}</div><p class="small-print">Правильное решение засчитывается в любом режиме.</p></fieldset><div class="setting-toggle"><div><strong>Автоудаление заметок</strong><p class="small-print">При вводе цифры такие же заметки убираются из её строки, столбца и квадрата.</p></div><button id="auto-notes" role="switch" aria-label="Автоудаление заметок" aria-checked="${current.autoRemoveNotes}">${current.autoRemoveNotes ? 'Вкл.' : 'Выкл.'}</button></div>`);
  sheetContent.querySelectorAll('[data-theme-choice]').forEach((button) => button.addEventListener('click', () => {
    updateSettings({ theme: button.dataset.themeChoice });
    sheetContent.querySelectorAll('[data-theme-choice]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
  }));
  sheetContent.querySelectorAll('[data-error-mode]').forEach((button) => button.addEventListener('click', () => {
    updateSettings({ errorMode: button.dataset.errorMode });
    sheetContent.querySelectorAll('[data-error-mode]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
  }));
  $('#auto-notes').addEventListener('click', (event) => {
    updateSettings({ autoRemoveNotes: !game.state.settings.autoRemoveNotes });
    event.currentTarget.setAttribute('aria-checked', String(game.state.settings.autoRemoveNotes));
    event.currentTarget.textContent = game.state.settings.autoRemoveNotes ? 'Вкл.' : 'Выкл.';
  });
}

function showDetails(event) {
  const puzzle = game.state.puzzle;
  const certification = isRecord(puzzle.certification) ? puzzle.certification : {};
  const verification = isRecord(puzzle.verification) ? puzzle.verification : {};
  const certified = Boolean(certificationLabel(puzzle));
  const numeric = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  const text = (value) => typeof value === 'string' && value ? value : null;
  const hardest = hardestStep(certification);
  const rating = numeric(puzzle.rating);
  const rows = [
    ['ID задачи', puzzle.id],
    ['Сложность', difficultyLabel(puzzle.difficulty)],
    ['Сертификация', certified ? `Уровень «${difficultyLabel(puzzle.difficulty)}» подтверждён` : null],
    ['Проверка', verification.status === 'VERIFIED' ? 'Логическое решение проверено' : null],
    ['Исходные цифры', puzzle.clues],
    ['Рейтинг (по шкале проекта)', rating === null ? null : formatRating(rating)],
    ['Требуемый уровень приёмов', tierLabel(text(certification.requiredTier))],
    ['Самый сложный шаг сертифицированного решения', hardest ? `${techniqueLabel(hardest.technique)}, рейтинг ${formatNumber(hardest.rating)}` : null],
    ['Самый сложный приём проверенного решения', certified ? null : techniqueLabel(text(puzzle.hardestTechnique))],
    ['Шагов в решении', certified ? null : numeric(puzzle.solutionSteps)],
    ['Подтверждённые узкие места', numeric(certification.genuineBottlenecks)],
    ['Версия сертификации', text(certification.version)],
    ['Версия приложения', appVersion],
  ].filter(([, value]) => value != null);
  const techniques = Object.entries(isRecord(puzzle.techniques) ? puzzle.techniques : {}).filter(([, count]) => Number.isInteger(count) && count > 0);
  const techniquesHTML = techniques.length ? `<h3>Приёмы ${certified ? 'сертифицированного' : 'проверенного'} решения</h3><ul class="techniques">${techniques.map(([name, count]) => `<li>${escapeHTML(techniqueLabel(name))} <span class="small-print">× ${escapeHTML(count)}</span></li>`).join('')}</ul>` : '';
  const note = `${certified ? `<p lang="ru" class="certification-note">${MESSAGES.certificationNote}</p>` : '<p>Задача прошла проверку: решение единственное, находится логически и воспроизводится детерминированно.</p>'}<p class="small-print">Рейтинг указан по внутренней шкале проекта Extreme Sudoku.</p>`;
  openSheet('О задаче', `${note}<dl class="details">${rows.map(([key, value]) => `<div><dt>${escapeHTML(key)}</dt><dd>${escapeHTML(value)}</dd></div>`).join('')}</dl>${techniquesHTML}`, event?.currentTarget);
}

function showHint(event) {
  let index = game.state.selectedCell;
  const canReveal = (i) => game.state.puzzle.puzzle[i] === '0' && game.state.values[i] !== Number(game.state.puzzle.solution[i]);
  if (!canReveal(index)) index = game.state.values.findIndex((_, i) => canReveal(i));
  if (index < 0) return;
  openSheet('Нужна подсказка?', `<p>Открыть правильную цифру в клетке <strong>${cellOf(index)}</strong>?</p><p class="small-print">Это простое открытие цифры, а не объяснение логического приёма. Засчитывается как одна подсказка; ход можно отменить, но подсказка останется в счётчике.</p><div class="dialog-actions"><button id="cancel-hint" class="secondary">Ещё подумаю</button><button id="confirm-hint" class="primary">Открыть</button></div>`, event?.currentTarget);
  $('#cancel-hint').addEventListener('click', closeSheet);
  $('#confirm-hint').addEventListener('click', () => {
    closeSheet();
    game.select(index);
    hintedCell = index;
    act(() => game.reveal(index));
    if (game.state.status !== 'completed') announce(`Клетка ${cellOf(index)}: открыта цифра ${game.state.values[index]}. Использована одна подсказка.`);
  });
}

function showCompletion() {
  const { puzzle, mistakes, hintsUsed } = game.state;
  openSheet('Решено!', `<div class="result-mark" aria-hidden="true">✓</div><p class="result-summary"><strong>${escapeHTML(levelTitle(puzzle))}</strong><br>${puzzle.clues} ${plural(puzzle.clues, 'исходная цифра', 'исходные цифры', 'исходных цифр')}</p><div class="result-stats"><div><strong>${timeString(game.elapsedSeconds())}</strong><span>${game.state.timingMode === 'active-v1' ? 'Активное время' : 'Старый учёт времени'}</span></div><div><strong>${mistakes}</strong><span>Счётчик ошибок</span></div><div><strong>${game.state.hintsKnown ? hintsUsed : '?'}</strong><span>Подсказки</span></div></div><p class="small-print">${game.state.errorModesUsed.length ? game.state.errorModesUsed.map(errorModeLabel).join(' → ') : 'Прежние режимы проверки неизвестны'}. Счётчик ошибок зависит от режима проверки.</p><div class="dialog-actions"><button id="result-details" class="secondary">О задаче</button><button id="result-new" class="primary">Новая игра</button></div><div class="dialog-actions"><button id="result-stats" class="secondary">Статистика</button><button id="result-home" class="secondary">Мои игры</button></div>`);
  $('#result-new').addEventListener('click', showNewGame);
  $('#result-details').addEventListener('click', (event) => { reopenCompletion = true; showDetails(event); });
  $('#result-stats').addEventListener('click', showStatistics);
  $('#result-home').addEventListener('click', showHome);
}

function pauseForHelp() {
  if (!writer) return false;
  if (game) { game.pause(); render(); persist(); }
  return true;
}

function showStrategies(event) {
  if (!pauseForHelp()) return;
  openStrategyLibrary({
    root: sheetContent,
    show: (title, html) => openSheet(title, html, event?.currentTarget, { strategy: true }),
    onKeyboard: back => showHelp(undefined, back),
  });
}

function showHelp(event, back = null) {
  if (!pauseForHelp()) return;
  openSheet('Управление и клавиатура', `<div lang="ru">${back ? '<button id="strategy-controls-back" class="secondary">← К списку способов</button>' : '<button id="controls-strategies" class="secondary">Помощь: способы решения</button>'}<p>Выберите клетку и нажмите цифру на панели. Исходные цифры выделены жирным, введённые вами — зелёным. Кнопка «Заметки» включает запись кандидатов.</p><p>«Помощь» открывает учебные примеры без штрафа. «Открыть цифру» показывает ответ в одной клетке текущей партии и увеличивает счётчик подсказок.</p><dl class="details"><div><dt>Ввести цифру</dt><dd>1–9</dd></div><div><dt>Перейти к соседней клетке</dt><dd>Стрелки на клавиатуре</dd></div><div><dt>Включить или выключить заметки</dt><dd>N (в русской раскладке — Т)</dd></div><div><dt>Стереть</dt><dd>Delete / Backspace / 0</dd></div><div><dt>Отменить ход</dt><dd>Ctrl / ⌘ + Z (в русской — Я)</dd></div><div><dt>Закрыть окно</dt><dd>Escape</dd></div></dl><p class="small-print">Буквенные сочетания работают и в русской раскладке. Прогресс сохраняется в этом браузере. Пока вы читаете, открытая партия на паузе. Чтобы вернуться к решению, закройте окно и нажмите «Продолжить игру».</p></div>`, event?.currentTarget, { strategy: true });
  if (back) $('#strategy-controls-back').addEventListener('click', back);
  else $('#controls-strategies').addEventListener('click', showStrategies);
}

$('#menu-button').addEventListener('click', showMenu);
$('#strategy-help-button').addEventListener('click', showStrategies);
$('#home-button').addEventListener('click', showHome);
$('#desktop-new').addEventListener('click', showNewGame);
$('#cert-badge').addEventListener('click', showDetails);
$('#notes-button').addEventListener('click', () => { act(() => game.toggleNotes()); announce(game.state.notesMode ? 'Заметки включены' : 'Заметки выключены'); });
$('#undo-button').addEventListener('click', () => { act(() => game.undo()); announce('Последний ход отменён.'); });
$('#erase-button').addEventListener('click', () => act(() => game.erase()));
$('#hint-button').addEventListener('click', showHint);
$('#pause-button').addEventListener('click', () => act(() => game.state.status === 'paused' ? game.resume() : game.pause()));
$('#resume-button').addEventListener('click', () => { act(() => game.resume()); cells[game.state.selectedCell].focus({ preventScroll: true }); });
document.addEventListener('keydown', (event) => {
  if (!writer || !game || sheet.open || game.state.status !== 'playing' || event.altKey || event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  const key = event.key.toLowerCase();
  // Only a letter of a non-Latin script (Russian layout: N types 'т', Z types 'я') falls back to the physical key.
  // Latin layouts match the typed character alone: Dvorak's ';' on Z and BÉPO's '’' on N are not shortcuts.
  const letter = (latin, code) => key === latin || (/^\p{L}$/u.test(key) && !/^\p{Script=Latin}$/u.test(key) && event.code === code);
  if ((event.ctrlKey || event.metaKey) && letter('z', 'KeyZ') && !event.shiftKey) { event.preventDefault(); act(() => game.undo()); return; }
  if (event.ctrlKey || event.metaKey) return;
  if (/^[1-9]$/.test(key)) { event.preventDefault(); act(() => game.input(Number(key))); }
  else if (['backspace', 'delete', '0'].includes(key)) { event.preventDefault(); act(() => game.erase()); }
  else if (letter('n', 'KeyN')) { event.preventDefault(); act(() => game.toggleNotes()); }
  else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    event.preventDefault();
    const index = game.state.selectedCell;
    let row = Math.floor(index / 9), column = index % 9;
    if (key === 'arrowup') row = Math.max(0, row - 1);
    if (key === 'arrowdown') row = Math.min(8, row + 1);
    if (key === 'arrowleft') column = Math.max(0, column - 1);
    if (key === 'arrowright') column = Math.min(8, column + 1);
    game.select(row * 9 + column);
    render(); persist();
    cells[game.state.selectedCell].focus({ preventScroll: true });
  }
});

function showLoadMessage(message, { retry = false } = {}) {
  $('#game').hidden = true;
  $('#home').hidden = true;
  $('#home-button').hidden = true;
  $('#menu-button').disabled = true;
  $('#load-state').hidden = false;
  $('#load-state').innerHTML = `<p lang="ru" class="load-message">${message}</p>${retry ? '<button id="retry-loading" class="primary" lang="ru">Попробовать снова</button>' : ''}`;
  if (retry) $('#retry-loading').addEventListener('click', start);
}

const puzzleDatabaseUrl = () => new URL($('meta[name="puzzle-database"]').content, document.baseURI);

async function loadAppVersion() {
  // web/package.json is the single source of the version; failing to read it only hides the label.
  try {
    const response = await fetch(new URL('./package.json', import.meta.url));
    const version = response.ok ? (await response.json()).version : null;
    if (typeof version === 'string') appVersion = version;
  } catch { /* cosmetic */ }
}

async function start() {
  if (!writer) return;
  $('#load-state').hidden = false;
  $('#load-state').innerHTML = '<span class="loading-dot"></span><p lang="ru">Загрузка…</p>';
  try {
    mark('json-start');
    [puzzles] = await Promise.all([loadProductionPuzzles(puzzleDatabaseUrl()), loadAppVersion()]);
    if (!writer) return;
    mark('json-end');
    if (!puzzles.length) {
      showLoadMessage(MESSAGES.noPuzzles);
      return;
    }
    settings = loadSettings();
    game = undefined;
    if (!migratePlayerData(puzzles)) {
      showLoadMessage('Не удалось сохранить данные. Разрешите хранилище для сайта и повторите попытку. Старые сохранения не удалены.', { retry: true });
      return;
    }
    storageAvailable = true;
    $('#storage-warning').hidden = true;
    showHome();
    mark('first-render');
  } catch (error) {
    console.error('Puzzle database loading failed:', error);
    showLoadMessage(MESSAGES.loadFailed, { retry: true });
  }
}

const updateTimer = () => { if (game) $('#timer').textContent = timeString(game.elapsedSeconds()); };
// Time comes from timestamps (see SudokuGame), so these ticks only repaint; throttled timers cannot skew it.
setInterval(updateTimer, 1000);
setInterval(persist, 10000);
function pauseForLeave() {
  if (!writer || !game) return;
  game.pause(); render(); persist();
}
function onVisibility() { if (document.hidden) pauseForLeave(); updateTimer(); }
document.addEventListener('visibilitychange', onVisibility);
window.addEventListener('pagehide', () => {
  pauseForLeave();
  writer = false;
  lockAbort?.abort();
  releaseWriter?.();
});
window.addEventListener('pageshow', event => { if (event.persisted) acquireWriter(); updateTimer(); });
// Long press on the board must not open the iOS callout / context menu.
$('#board').addEventListener('contextmenu', (event) => event.preventDefault());
async function acquireWriter() {
  if (writer || lockPending) return;
  if (!navigator.locks?.request) {
    showLoadMessage('Для безопасного сохранения нужен современный браузер с Web Locks и защищённое соединение HTTPS. Обновите браузер или откройте HTTPS-адрес сайта.');
    return;
  }
  lockPending = true;
  lockAbort = new AbortController();
  showLoadMessage('Ожидание доступа к профилю. Если игра открыта в другой вкладке, закройте её. Эта вкладка пока ничего не сохраняет.');
  try {
    await navigator.locks.request('extreme-sudoku.player.v1', { signal: lockAbort.signal }, async () => {
      lockPending = false;
      writer = true;
      const held = new Promise(resolve => { releaseWriter = resolve; });
      await start(); // Re-read all saved data only after acquiring ownership.
      await held;
      releaseWriter = undefined;
    });
  } catch (error) {
    if (error.name !== 'AbortError') showLoadMessage('Не удалось получить безопасный доступ к профилю. Закройте другие вкладки игры и обновите страницу.');
  } finally {
    lockPending = false;
  }
}
acquireWriter();
