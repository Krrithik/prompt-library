const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = vm.createContext({});
for (const file of ['metadata.js', 'transfer.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
const api = vm.runInContext('({ createExport, parseImport, mergePrompts, commitImport, BACKUP_KEY })', context);
const key = 'promptly.prompts.v1';
function record(id = 'one', rating = null, model = 'Model A') {
  return { id, title: `Prompt ${id}`, content: 'Instructions', rating, isFavorite: true, isCode: false,
    labels: ['Work'], notes: [{ id: 'note', content: 'Remember this', custom: 'preserved' }], custom: { nested: 'keep' },
    metadata: { model, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-01T00:00:00.000Z',
      tokenEstimate: { min: 1, max: 3, confidence: 'high' } } };
}
function exported(records = [record()]) { return api.createExport(JSON.stringify(records)); }
function storage(raw = '[]', hook = () => {}) {
  const map = new Map(raw === null ? [] : [[key, raw]]);
  return { map, getItem: k => map.get(k) ?? null,
    setItem(k, value) { hook(k, value, map); map.set(k, value); }, removeItem(k) { map.delete(k); } };
}

test('export round trip preserves complete metadata, notes, extras, and timestamps', () => {
  const data = exported();
  const parsed = api.parseImport(JSON.stringify(data));
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.prompts)), [record()]);
  assert.equal(data.version, 1);
  assert.ok(Number.isFinite(Date.parse(data.exportedAt)));
});

test('statistics exclude unrated prompts and resolve model ties alphabetically', () => {
  const data = exported([record('a', 5, 'Z'), record('b', null, 'A'), record('c', 2, 'A')]);
  assert.equal(data.statistics.averageRating, 3.5);
  assert.equal(data.statistics.totalPrompts, 3);
  assert.equal(data.statistics.mostUsedModel, 'A');
  assert.equal(exported([record('a', null, 'Z'), record('b', null, 'A')]).statistics.mostUsedModel, 'A');
  assert.equal(exported([]).statistics.averageRating, null);
  assert.equal(exported([]).statistics.mostUsedModel, null);
  assert.equal(api.createExport(null).prompts.length, 0);
});

test('export reads legacy records with explicit defaults without altering their source', () => {
  const raw = JSON.stringify([{ id: 'old', title: 'Old', content: 'Saved' }]);
  const data = api.createExport(raw);
  assert.equal(data.prompts[0].metadata.model, 'Not recorded');
  assert.equal(data.prompts[0].rating, null);
  assert.equal(data.prompts[0].labels.length, 0);
  assert.throws(() => api.createExport(''), /JSON/);
  assert.throws(() => api.createExport(JSON.stringify([record(), record()])), /duplicate ID/);
});

test('import rejects invalid JSON, versions, statistics, fields, timestamps and duplicate IDs', () => {
  assert.throws(() => api.parseImport('{'), /Invalid JSON/);
  assert.throws(() => api.parseImport('[]'), /JSON object/);
  const invalid = [
    d => { d.version = 2; }, d => { d.version = '1'; }, d => { delete d.exportedAt; },
    d => { d.statistics.totalPrompts = 9; }, d => { d.statistics.averageRating = 3; },
    d => { d.prompts = {}; }, d => { d.prompts.push(d.prompts[0]); },
    d => { d.prompts[0].notes.push(d.prompts[0].notes[0]); },
    d => { d.prompts[0].labels = ['']; }, d => { d.prompts[0].rating = 0; },
    d => { d.prompts[0].isFavorite = 'true'; }, d => { delete d.prompts[0].metadata; },
    d => { d.prompts[0].metadata.updatedAt = '2025-01-01T00:00:00.000Z'; },
    d => { d.prompts[0].metadata.tokenEstimate.min = -1; },
    d => { d.prompts[0].notes[0].content = ''; }, d => { d.prompts[0].id = ''; }
  ];
  for (const mutate of invalid) {
    const data = exported(); mutate(data);
    assert.throws(() => api.parseImport(JSON.stringify(data)));
  }
});

test('merge requires explicit choices and supports existing, imported, both and safe new IDs', () => {
  const existing = record(); const incoming = { ...record(), content: 'New instructions' };
  assert.throws(() => api.mergePrompts([existing], [incoming], new Map(), () => 'new'), /Choose/);
  const merge = choice => api.mergePrompts([existing], [incoming, record('two')], new Map([['one', choice]]), () => 'copy');
  assert.equal(merge('existing')[0].content, 'Instructions');
  assert.equal(merge('imported')[0].content, 'New instructions');
  assert.equal(merge('imported')[0].metadata.updatedAt, incoming.metadata.updatedAt);
  assert.equal(merge('both').length, 3);
  assert.equal(merge('both')[1].id, 'copy');
  const ids = ['two', 'one', 'unique'];
  const result = api.mergePrompts([existing], [incoming, record('two')], new Map([['one', 'both']]), () => ids.shift());
  assert.equal(result[1].id, 'unique');
  assert.equal(existing.content, 'Instructions');
});

test('commit backs up exact original bytes before replacing, including absent or corrupt storage', () => {
  for (const raw of ['  [] ', null, '{corrupt']) {
    const store = storage(raw);
    api.commitImport(store, key, raw, [record()]);
    assert.equal(JSON.parse(store.getItem(api.BACKUP_KEY)).raw, raw);
    assert.deepEqual(JSON.parse(store.getItem(key)), [record()]);
  }
});

test('backup failure and concurrent changes abort without overwriting the library', () => {
  const store = storage('[]', k => { if (k === api.BACKUP_KEY) throw new Error('Quota exceeded'); });
  assert.throws(() => api.commitImport(store, key, '[]', [record()]), /Backup could not be saved/);
  assert.equal(store.getItem(key), '[]');
  const changed = storage('[1]');
  assert.throws(() => api.commitImport(changed, key, '[]', [record()]), /library changed/);
  assert.equal(changed.getItem(api.BACKUP_KEY), null);
});

test('write errors and post-write UI failures roll back exact bytes, including absent keys', () => {
  const failed = storage('[]', k => { if (k === key) throw new Error('Write failed'); });
  assert.throws(() => api.commitImport(failed, key, '[]', [record()]), /original data restored/);
  assert.equal(failed.getItem(key), '[]');
  for (const raw of [null, ' [] ']) {
    const store = storage(raw);
    assert.throws(() => api.commitImport(store, key, raw, [record()], () => { throw new Error('Render failure'); }), /original data restored/);
    assert.equal(store.getItem(key), raw);
    assert.equal(JSON.parse(store.getItem(api.BACKUP_KEY)).raw, raw);
  }
});

test('failed rollback gives actionable recovery details and retains backup', () => {
  let writes = 0;
  const store = storage('[]', k => { if (k === key && ++writes > 1) throw new Error('Storage disabled'); });
  assert.throws(() => api.commitImport(store, key, '[]', [record()], () => { throw new Error('UI failed'); }), /Automatic rollback failed.*Download backup/);
  assert.equal(JSON.parse(store.getItem(api.BACKUP_KEY)).raw, '[]');
});
