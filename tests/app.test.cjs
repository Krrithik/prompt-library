const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// A small DOM substitute for exercising app state and persistence without a browser.
function loadApp(saved = '[]', failWrites = false) {
  const elements = new Map();
  const downloads = [];
  const revoked = [];
  const document = { activeElement: null };
  function element(tag = 'div') {
    const classes = new Set();
    return {
      tag, children: [], dataset: {}, attributes: {}, listeners: {}, value: '',
      classList: { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); },
        contains(name) { return classes.has(name); } },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      setAttribute(name, value) { this.attributes[name] = value; },
      addEventListener(name, listener) { this.listeners[name] = listener; },
      click() { if (this.tag === 'a') downloads.push(this); this.listeners.click?.(); },
      remove() {},
      focus() { document.activeElement = this; this.listeners.focus?.(); },
      reset() {},
      showModal() { this.open = true; },
      close() { if (this.open) { this.open = false; this.listeners.close?.(); } },
      closest(selector) { return this.tag === selector ? this : null; },
      querySelector(selector) { return this.querySelectorAll(selector)[0]; },
      querySelectorAll(selector) {
        return this.children.flatMap(child => [child, ...child.querySelectorAll('*')])
          .filter(child => selector === '*' || (selector === '[data-control]' ? child.dataset.control :
            selector.startsWith('.') ? child.className === selector.slice(1) : child.tag === selector));
      }
    };
  }
  document.createElement = element;
  document.body = element('body');
  document.querySelector = selector => {
    if (!elements.has(selector)) elements.set(selector, element());
    return elements.get(selector);
  };
  document.querySelector('#empty-state').append(element('h3'), element('p'));
  const storage = new Map([['promptly.prompts.v1', saved]]);
  let downloadedBlob;
  const context = vm.createContext({ document, Blob,
    URL: { createObjectURL(blob) { downloadedBlob = blob; return 'blob:test'; }, revokeObjectURL(url) { revoked.push(url); } },
    setTimeout(callback) { callback(); }, localStorage: {
    getItem(key) { return storage.get(key) ?? null; },
    setItem(key, value) { if (failWrites) throw new Error('Storage disabled'); storage.set(key, value); },
    removeItem(key) { storage.delete(key); }
  } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../metadata.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../transfer.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8'), context);
  return { elements, document, downloads, revoked, downloadedBlob: () => downloadedBlob,
    stored: () => storage.get('promptly.prompts.v1'),
    run: source => vm.runInContext(source, context),
    controls: () => elements.get('#prompt-list').querySelectorAll('[data-control]') };
}

const legacy = JSON.stringify([{ id: 'old', title: 'Existing prompt', content: 'Keep this content.' }]);

test('legacy prompts load intact with unfavorited and unrated defaults', () => {
  const app = loadApp(legacy);
  assert.equal(app.run('prompts[0].isFavorite'), false);
  assert.equal(app.run('prompts[0].rating'), null);
  assert.equal(app.run('prompts[0].content'), 'Keep this content.');
  assert.equal(app.stored(), legacy);
});

test('favorite toggles, filtering, focus fallback, and reload persistence', () => {
  const app = loadApp(legacy);
  app.elements.get('#favorites-filter').listeners.click();
  assert.equal(app.elements.get('#prompt-list').children.length, 0);
  assert.equal(app.elements.get('#empty-state').hidden, false);
  app.elements.get('#all-filter').listeners.click();
  const favorite = app.controls().find(control => control.dataset.control === 'favorite');
  favorite.focus();
  favorite.listeners.click();
  assert.equal(JSON.parse(app.stored())[0].isFavorite, true);
  assert.equal(app.document.activeElement.dataset.control, 'favorite');
  const reloaded = loadApp(app.stored());
  assert.equal(reloaded.run('prompts[0].isFavorite'), true);
  app.elements.get('#favorites-filter').listeners.click();
  assert.equal(app.elements.get('#prompt-list').children.length, 1);
  const removeFavorite = app.controls().find(control => control.dataset.control === 'favorite');
  removeFavorite.focus();
  removeFavorite.listeners.click();
  assert.equal(app.elements.get('#prompt-list').children.length, 0);
  assert.equal(app.document.activeElement, app.elements.get('#favorites-filter'));
});

test('ratings update, persist, restore selection, and reject invalid values', () => {
  const app = loadApp(legacy);
  const fourth = app.controls().find(control => control.dataset.control === 'rating-4');
  fourth.focus();
  fourth.listeners.change();
  assert.equal(JSON.parse(app.stored())[0].rating, 4);
  assert.equal(app.document.activeElement.dataset.control, 'rating-4');
  const reloaded = loadApp(app.stored());
  assert.equal(reloaded.controls().find(control => control.dataset.control === 'rating-4').checked, true);
  app.run('ratePrompt("old", 2)');
  assert.equal(JSON.parse(app.stored())[0].rating, 2);
  for (const invalid of ['0', '6', '2.5', 'null', '"4"']) app.run(`ratePrompt("old", ${invalid})`);
  app.run('ratePrompt("missing", 5)');
  assert.equal(JSON.parse(app.stored())[0].rating, 2);
});

test('failed writes preserve saved state and reset a changed rating control', () => {
  const app = loadApp(legacy, true);
  const fourth = app.controls().find(control => control.dataset.control === 'rating-4');
  fourth.checked = true;
  fourth.listeners.change();
  assert.equal(app.run('prompts[0].rating'), null);
  assert.equal(app.controls().some(control => control.checked), false);
  app.controls().find(control => control.dataset.control === 'favorite').listeners.click();
  assert.equal(app.run('prompts[0].isFavorite'), false);
  assert.equal(app.stored(), legacy);
  assert.equal(app.elements.get('#message').classList.contains('error'), true);
});

test('corrupt storage stays protected and malformed preference values are normalized', () => {
  const corrupt = loadApp('{bad json');
  assert.equal(corrupt.run('savePrompts([])'), false);
  assert.equal(corrupt.stored(), '{bad json');
  const malformed = loadApp(JSON.stringify([{ id: 'x', title: 'Title', content: 'Content',
    rating: 9, isFavorite: 'true' }]));
  assert.equal(malformed.run('prompts[0].rating'), null);
  assert.equal(malformed.run('prompts[0].isFavorite'), false);
});

function noteEditor(app, promptId, control, noteId) {
  return app.controls().find(element => element.dataset.promptId === promptId &&
    element.dataset.control === control && element.dataset.noteId === noteId);
}

function submitNote(app, promptId, text, noteId) {
  const editor = noteEditor(app, promptId, noteId ? 'save-note' : 'add-note', noteId);
  editor.querySelector('textarea').value = text;
  app.elements.get('#prompt-list').listeners.input({ target: editor.querySelector('textarea') });
  app.elements.get('#prompt-list').listeners.submit({ target: editor, preventDefault() {} });
}

test('notes add, edit, delete, and reload independently without changing prompt fields', () => {
  const app = loadApp(JSON.stringify([
    { id: 'one', title: 'First', content: 'Original', isFavorite: true, rating: 4, custom: 'keep' },
    { id: 'two', title: 'Second', content: 'Other' },
  ]));
  assert.equal(app.run('prompts[0].notes.length'), 0);
  submitNote(app, 'one', '  <b>Plain text</b>\nSecond line  ');
  submitNote(app, 'two', 'Separate note');
  const noteId = JSON.parse(app.stored())[0].notes[0].id;
  assert.equal(JSON.parse(app.stored())[0].notes[0].content, '<b>Plain text</b>\nSecond line');
  const content = app.elements.get('#prompt-list').children.find(card => card.dataset.promptId === 'one').querySelector('.note-content');
  assert.equal(content.textContent, '<b>Plain text</b>\nSecond line');
  app.elements.get('#prompt-list').listeners.click({ target: noteEditor(app, 'one', 'edit-note', noteId) });
  assert.equal(app.document.activeElement.value, '<b>Plain text</b>\nSecond line');
  submitNote(app, 'one', 'Updated note', noteId);
  const reloaded = loadApp(app.stored());
  assert.equal(reloaded.run('prompts[0].notes[0].content'), 'Updated note');
  assert.equal(reloaded.run('prompts[0].custom'), 'keep');
  assert.equal(reloaded.run('prompts[0].rating'), 4);
  assert.equal(reloaded.run('prompts[0].isFavorite'), true);
  reloaded.elements.get('#prompt-list').listeners.click({ target: noteEditor(reloaded, 'one', 'delete-note', noteId) });
  const saved = JSON.parse(reloaded.stored());
  assert.equal(saved[0].notes.length, 0);
  assert.equal(saved[1].notes[0].content, 'Separate note');
});

test('blank notes are rejected and drafts survive unrelated renders', () => {
  const app = loadApp(legacy);
  submitNote(app, 'old', ' \n ');
  assert.equal(app.stored(), legacy);
  assert.equal(app.elements.get('#message').classList.contains('error'), true);
  const input = noteEditor(app, 'old', 'new-note-content');
  input.value = 'Unfinished';
  app.elements.get('#prompt-list').listeners.input({ target: input });
  app.run('ratePrompt("old", 3)');
  assert.equal(noteEditor(app, 'old', 'new-note-content').value, 'Unfinished');
  assert.equal(JSON.parse(app.stored())[0].notes.length, 0);
  app.elements.get('#favorites-filter').listeners.click();
  app.elements.get('#all-filter').listeners.click();
  assert.equal(noteEditor(app, 'old', 'new-note-content').value, 'Unfinished');
});

test('failed note writes preserve saved notes and keep the editor text', () => {
  const saved = JSON.stringify([{ id: 'one', title: 'First', content: 'Prompt',
    notes: [{ id: 'n1', content: 'Saved note' }] }]);
  const app = loadApp(saved, true);
  submitNote(app, 'one', 'New draft');
  assert.equal(app.stored(), saved);
  assert.equal(noteEditor(app, 'one', 'new-note-content').value, 'New draft');
  app.elements.get('#prompt-list').listeners.click({ target: noteEditor(app, 'one', 'edit-note', 'n1') });
  submitNote(app, 'one', 'Edited draft', 'n1');
  assert.equal(app.run('prompts[0].notes[0].content'), 'Saved note');
  assert.equal(noteEditor(app, 'one', 'edit-note-content', 'n1').value, 'Edited draft');
  assert.equal(app.stored(), saved);
});

test('malformed stored notes cannot be overwritten accidentally', () => {
  const saved = JSON.stringify([{ id: 'one', title: 'First', content: 'Prompt', notes: 'invalid' }]);
  const app = loadApp(saved);
  assert.equal(app.run('savePrompts([])'), false);
  assert.equal(app.stored(), saved);
});

test('new prompts attach model, code estimates, and persistent timestamps', () => {
  const app = loadApp();
  app.elements.get('#prompt-title').value = 'Review';
  app.elements.get('#prompt-content').value = 'const answer = 42;';
  app.elements.get('#prompt-model').value = 'Custom model';
  app.elements.get('#prompt-is-code').checked = true;
  app.elements.get('#prompt-form').listeners.submit({ preventDefault() {} });
  const saved = JSON.parse(app.stored())[0];
  assert.equal(saved.metadata.model, 'Custom model');
  assert.ok(Math.abs(saved.metadata.tokenEstimate.min - 3.9) < 1e-12);
  assert.ok(Math.abs(saved.metadata.tokenEstimate.max - 5.85) < 1e-12);
  assert.equal(saved.metadata.createdAt, saved.metadata.updatedAt);
  assert.equal(loadApp(app.stored()).run('prompts[0].metadata.model'), 'Custom model');
  const card = app.elements.get('#prompt-list').children[0];
  assert.equal(card.querySelectorAll('time').length, 2);
  assert.equal(card.querySelector('.token-confidence confidence-high').textContent, 'high confidence');
});

test('blank models show a descriptive error without saving', () => {
  const app = loadApp();
  app.elements.get('#prompt-title').value = 'Review';
  app.elements.get('#prompt-content').value = 'Content';
  app.elements.get('#prompt-model').value = '  ';
  app.elements.get('#prompt-form').listeners.submit({ preventDefault() {} });
  assert.equal(app.stored(), '[]');
  assert.match(app.elements.get('#message').textContent, /Model name must be a non-empty string/);
});

test('cards sort by creation date while edits update only updatedAt', () => {
  const metadata = date => ({ model: 'Model', createdAt: date, updatedAt: date,
    tokenEstimate: { min: 0.75, max: 1, confidence: 'high' } });
  const app = loadApp(JSON.stringify([
    { id: 'older', title: 'Older', content: 'Test', metadata: metadata('2020-01-01T00:00:00.000Z') },
    { id: 'newer', title: 'Newer', content: 'Test', metadata: metadata('2021-01-01T00:00:00.000Z') },
  ]));
  assert.equal(app.elements.get('#prompt-list').children[0].dataset.promptId, 'newer');
  app.run('ratePrompt("older", 3)');
  const saved = JSON.parse(app.stored());
  assert.equal(saved[0].metadata.createdAt, '2020-01-01T00:00:00.000Z');
  assert.ok(saved[0].metadata.updatedAt > saved[0].metadata.createdAt);
  assert.equal(saved[1].metadata.updatedAt, '2021-01-01T00:00:00.000Z');
  assert.equal(app.elements.get('#prompt-list').children[0].dataset.promptId, 'newer');
});

test('invalid stored metadata stays protected from overwrite', () => {
  const saved = JSON.stringify([{ id: 'bad', title: 'Bad', content: 'Test', metadata: {} }]);
  const app = loadApp(saved);
  assert.equal(app.run('savePrompts([])'), false);
  assert.equal(app.stored(), saved);
});

function addDraftLabel(app, text, key = 'Enter') {
  const picker = app.elements.get('#new-prompt-labels');
  const input = picker.querySelector('input');
  input.value = text;
  input.listeners.keydown({ key, preventDefault() {} });
}

test('label picker creates, deduplicates, removes, and persists new prompt labels', () => {
  const app = loadApp(legacy);
  assert.equal(app.run('prompts[0].labels.length'), 0);
  addDraftLabel(app, '  Writing  ');
  addDraftLabel(app, 'writing');
  assert.equal(app.run('draftLabels.length'), 1);
  assert.match(app.elements.get('#message').textContent, /already assigned/);
  addDraftLabel(app, 'Code');
  const remove = app.elements.get('#new-prompt-labels').querySelectorAll('.label-chip')[1];
  remove.listeners.click();
  assert.equal(app.run('draftLabels.join()'), 'Writing');
  app.elements.get('#prompt-title').value = 'Labeled prompt';
  app.elements.get('#prompt-content').value = 'Full content';
  app.elements.get('#prompt-model').value = 'Model';
  app.elements.get('#prompt-form').listeners.submit({ preventDefault() {} });
  const saved = JSON.parse(app.stored());
  assert.deepEqual(saved[0].labels, ['Writing']);
  assert.equal(app.run('draftLabels.length'), 0);
  const reloaded = loadApp(app.stored());
  assert.equal(reloaded.run('knownLabels().join()'), 'Writing');
  assert.equal(reloaded.elements.get('#label-suggestions').children[0].value, 'Writing');
});

test('label filters combine with favorites, card shortcuts, and creation ordering', () => {
  const app = loadApp(JSON.stringify([
    { id: 'one', title: 'One', content: 'First', labels: ['Writing'], isFavorite: true },
    { id: 'two', title: 'Two', content: 'Second', labels: ['writing', 'Code'] },
    { id: 'three', title: 'Three', content: 'Third' },
  ]));
  const filter = app.elements.get('#label-filter');
  assert.equal(filter.children.length, 3); // All labels, Code, Writing.
  filter.value = 'writing';
  filter.listeners.change();
  assert.equal(app.elements.get('#prompt-list').children.length, 2);
  app.elements.get('#favorites-filter').listeners.click();
  assert.equal(app.elements.get('#prompt-list').children.length, 1);
  assert.equal(app.elements.get('#prompt-list').children[0].dataset.promptId, 'one');
  filter.value = 'code';
  filter.listeners.change();
  assert.equal(app.elements.get('#prompt-list').children.length, 0);
  assert.match(app.elements.get('#empty-state').querySelector('p').textContent, /No favorites/);
  app.elements.get('#all-filter').listeners.click();
  assert.equal(app.elements.get('#prompt-list').children[0].dataset.promptId, 'two');
  filter.value = '';
  filter.listeners.change();
  assert.equal(app.elements.get('#prompt-list').children.length, 3);
  app.elements.get('#prompt-list').querySelector('.label-chip').listeners.click();
  assert.notEqual(app.run('activeLabel'), '');
  assert.equal(app.document.activeElement, filter);
});

test('existing card labels can be edited and removed with persistence and timestamps', () => {
  const app = loadApp(legacy);
  const card = app.elements.get('#prompt-list').children[0];
  const input = card.querySelector('input');
  input.value = '<b>Writing</b>';
  input.listeners.keydown({ key: 'Enter', preventDefault() {} });
  assert.deepEqual(JSON.parse(app.stored())[0].labels, ['<b>Writing</b>']);
  assert.equal(app.elements.get('#prompt-list').children[0].querySelector('details').open, true);
  const reloaded = loadApp(app.stored());
  const chips = reloaded.elements.get('#prompt-list').querySelectorAll('.label-chip');
  assert.equal(chips[0].textContent, '<b>Writing</b>');
  chips[1].listeners.click(); // Remove in the editor, rather than filter shortcut.
  assert.deepEqual(JSON.parse(reloaded.stored())[0].labels, []);
  assert.equal(reloaded.run('knownLabels().length'), 0);
});

test('failed label writes preserve drafts and saved data; invalid labels protect storage', () => {
  const app = loadApp(legacy, true);
  const input = app.elements.get('#prompt-list').children[0].querySelector('input');
  input.value = 'Unsaved';
  input.listeners.keydown({ key: 'Enter', preventDefault() {} });
  assert.equal(app.stored(), legacy);
  assert.equal(input.value, 'Unsaved');
  assert.equal(app.run('prompts[0].labels.length'), 0);
  for (const text of ['  ', 'x'.repeat(51)]) addDraftLabel(app, text);
  assert.equal(app.run('draftLabels.length'), 0);
  for (const labels of ['invalid', [null], ['']]) {
    const saved = JSON.stringify([{ id: 'bad', title: 'Bad', content: 'Test', labels }]);
    const invalid = loadApp(saved);
    assert.equal(invalid.run('savePrompts([])'), false);
    assert.equal(invalid.stored(), saved);
  }
});

test('creation overlay opens, preserves a dismissed draft, and closes after saving', () => {
  const app = loadApp();
  const add = app.elements.get('#add-prompt');
  const dialog = app.elements.get('#prompt-dialog');
  const title = app.elements.get('#prompt-title');
  assert.ok(!dialog.open);
  add.listeners.click();
  assert.equal(dialog.open, true);
  assert.equal(app.document.activeElement, title);
  title.value = 'Draft prompt';
  addDraftLabel(app, 'Writing');
  app.elements.get('#close-prompt').listeners.click();
  assert.equal(dialog.open, false);
  assert.equal(app.document.activeElement, add);
  add.listeners.click();
  assert.equal(title.value, 'Draft prompt');
  assert.equal(app.run('draftLabels.join()'), 'Writing');
  app.elements.get('#prompt-content').value = 'Complete prompt';
  app.elements.get('#prompt-model').value = 'My model';
  app.elements.get('#prompt-form').listeners.submit({ preventDefault() {} });
  assert.equal(dialog.open, false);
  assert.equal(app.document.activeElement, add);
  assert.deepEqual(JSON.parse(app.stored())[0].labels, ['Writing']);
  assert.equal(app.elements.get('#message').textContent, 'Prompt saved.');
});

test('creation overlay stays open with its inputs and a visible error on failed save', () => {
  const app = loadApp('[]', true);
  app.elements.get('#add-prompt').listeners.click();
  app.elements.get('#prompt-title').value = 'Unsaved prompt';
  app.elements.get('#prompt-content').value = 'Keep this content';
  app.elements.get('#prompt-model').value = 'My model';
  addDraftLabel(app, 'Draft');
  app.elements.get('#prompt-form').listeners.submit({ preventDefault() {} });
  assert.equal(app.elements.get('#prompt-dialog').open, true);
  assert.equal(app.elements.get('#prompt-content').value, 'Keep this content');
  assert.equal(app.run('draftLabels.join()'), 'Draft');
  assert.equal(app.elements.get('#dialog-message').classList.contains('error'), true);
  assert.match(app.elements.get('#dialog-message').textContent, /could not be saved/);
  assert.equal(app.stored(), '[]');
});

test('import file validation opens review, requires conflict choices, merges, and restores backup', async () => {
  const app = loadApp(legacy);
  const file = app.elements.get('#import-file');
  const data = app.run('JSON.stringify(createExport(localStorage.getItem(STORAGE_KEY)))');
  const changed = JSON.parse(data);
  changed.prompts[0].content = 'Imported instructions';
  file.files = [{ name: 'library.json', size: 500, text: async () => JSON.stringify(changed) }];
  await file.listeners.change();
  const dialog = app.elements.get('#import-dialog');
  assert.equal(dialog.open, true);
  assert.equal(app.elements.get('#import-mode').value, 'merge');
  app.elements.get('#confirm-import').listeners.click();
  assert.equal(app.stored(), legacy);
  assert.match(app.elements.get('#import-message').textContent, /Choose how/);
  app.run('pendingImport.choices.set("old", "both")');
  app.elements.get('#confirm-import').listeners.click();
  assert.equal(dialog.open, false);
  assert.equal(JSON.parse(app.stored()).length, 2);
  assert.equal(JSON.parse(app.stored())[1].content, 'Imported instructions');
  assert.equal(app.run('JSON.parse(localStorage.getItem(BACKUP_KEY)).raw'), legacy);
  app.elements.get('#restore-backup').listeners.click();
  assert.equal(app.elements.get('#import-mode').value, 'replace');
  app.elements.get('#confirm-import').listeners.click();
  assert.equal(JSON.parse(app.stored()).length, 1);
  assert.equal(JSON.parse(app.stored())[0].content, 'Keep this content.');
});

test('replace can recover corrupt storage; cancelling an empty import preserves data', () => {
  const app = loadApp('{corrupt');
  app.run('reviewImport(createExport("[]"), "Empty export")');
  assert.equal(app.elements.get('#import-mode').disabled, true);
  app.elements.get('#cancel-import').listeners.click();
  assert.equal(app.stored(), '{corrupt');
  app.run('reviewImport(createExport("[]"), "Empty export")');
  app.elements.get('#confirm-import').listeners.click();
  assert.equal(app.stored(), '[]');
  assert.equal(app.run('storageReadable'), true);
  assert.equal(app.run('JSON.parse(localStorage.getItem(BACKUP_KEY)).raw'), '{corrupt');
});

test('import reports backup failures in its dialog and leaves existing state intact', () => {
  const app = loadApp(legacy, true);
  app.run('reviewImport(createExport("[]"), "Empty export")');
  app.elements.get('#import-mode').value = 'replace';
  app.elements.get('#confirm-import').listeners.click();
  assert.equal(app.stored(), legacy);
  assert.equal(app.run('prompts.length'), 1);
  assert.equal(app.elements.get('#import-dialog').open, true);
  assert.match(app.elements.get('#import-message').textContent, /Backup could not be saved/);
});

test('invalid, oversized, and unreadable uploaded files never change data', async () => {
  const app = loadApp(legacy);
  const file = app.elements.get('#import-file');
  for (const entry of [
    { name: 'bad.json', size: 1, text: async () => '{' },
    { name: 'large.json', size: 21 * 1024 * 1024, text: async () => '[]' },
    { name: 'unreadable.json', size: 1, text: async () => { throw new Error('Read failed'); } },
  ]) {
    file.files = [entry];
    await file.listeners.change();
    assert.equal(app.stored(), legacy);
    assert.match(app.elements.get('#message').textContent, /Existing data is unchanged/);
    assert.ok(!app.elements.get('#import-dialog').open);
  }
});

test('export downloads a timestamped JSON blob from storage and releases its object URL', async () => {
  const app = loadApp(legacy);
  app.elements.get('#export-prompts').listeners.click();
  assert.equal(app.downloads.length, 1);
  assert.match(app.downloads[0].download, /^prompt-library-export-.*\.json$/);
  assert.equal(app.downloads[0].href, 'blob:test');
  assert.equal(app.downloadedBlob().type, 'application/json');
  const data = JSON.parse(await app.downloadedBlob().text());
  assert.equal(data.prompts[0].id, 'old');
  assert.equal(data.statistics.totalPrompts, 1);
  assert.deepEqual(app.revoked, ['blob:test']);
  assert.equal(app.stored(), legacy);
  const corrupt = loadApp('{bad');
  corrupt.elements.get('#export-prompts').listeners.click();
  assert.equal(corrupt.downloads.length, 0);
  assert.match(corrupt.elements.get('#message').textContent, /Export failed/);
});
