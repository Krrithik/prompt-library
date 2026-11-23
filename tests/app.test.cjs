const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// A small DOM substitute for exercising app state and persistence without a browser.
function loadApp(saved = '[]', failWrites = false) {
  const elements = new Map();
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
      focus() { document.activeElement = this; this.listeners.focus?.(); },
      reset() {},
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
  document.querySelector = selector => {
    if (!elements.has(selector)) elements.set(selector, element());
    return elements.get(selector);
  };
  document.querySelector('#empty-state').append(element('h3'), element('p'));
  let stored = saved;
  const context = vm.createContext({ document, localStorage: {
    getItem() { return stored; },
    setItem(key, value) { if (failWrites) throw new Error('Storage disabled'); stored = value; }
  } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../metadata.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8'), context);
  return { elements, document, stored: () => stored,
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
  const content = app.elements.get('#prompt-list').querySelectorAll('.note-content')[0];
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
