const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../metadata.js'), 'utf8'), context);
const { trackModel, estimateTokens, updateTimestamps } = context;

test('trackModel accepts arbitrary model names and creates canonical ISO timestamps', () => {
  for (const model of ['My custom model', '模型', 'x'.repeat(100)]) {
    const metadata = trackModel(model, 'Hello world');
    assert.equal(metadata.model, model);
    assert.equal(new Date(metadata.createdAt).toISOString(), metadata.createdAt);
    assert.equal(metadata.updatedAt, metadata.createdAt);
    assert.equal(metadata.tokenEstimate.min, 1.5);
    assert.equal(metadata.tokenEstimate.max, 2.75);
  }
  for (const model of ['', ' \n ', null, 42, {}, 'x'.repeat(101)]) {
    assert.throws(() => trackModel(model, 'text'), /Model name/);
  }
  assert.throws(() => trackModel('Model', null), /text must be a string/);
});

test('estimates follow exact fractional formulas, whitespace, and code multipliers', () => {
  assert.equal(estimateTokens('').min, 0);
  assert.equal(estimateTokens('').max, 0);
  assert.equal(estimateTokens(' \t\n ').min, 0);
  assert.equal(estimateTokens(' \t\n ').max, 1);
  assert.equal(estimateTokens('one\ttwo\nthree').min, 2.25);
  const plain = estimateTokens('const x = 1;');
  const code = estimateTokens('const x = 1;', true);
  assert.equal(code.min, plain.min * 1.3);
  assert.equal(code.max, plain.max * 1.3);
  // Preserve the requested formulas even when very short words invert the bounds.
  assert.equal(estimateTokens('a b').min, 1.5);
  assert.equal(estimateTokens('a b').max, 0.75);
  for (const invalid of [null, 1, {}, []]) assert.throws(() => estimateTokens(invalid), /string/);
  for (const invalid of ['true', 1, null]) assert.throws(() => estimateTokens('text', invalid), /boolean/);
});

test('confidence includes 1000 and 5000 in medium and accounts for code', () => {
  for (const [characters, expected] of [[3999, 'high'], [4000, 'medium'],
    [20000, 'medium'], [20001, 'low']]) {
    assert.equal(estimateTokens('x'.repeat(characters)).confidence, expected);
  }
  assert.equal(estimateTokens('x'.repeat(3500), true).confidence, 'medium');
});

test('timestamp updates validate metadata, preserve creation, and avoid mutations', () => {
  const metadata = trackModel('Model', 'text');
  metadata.createdAt = metadata.updatedAt = '2020-01-01T00:00:00.000Z';
  const updated = updateTimestamps(metadata);
  assert.ok(updated.updatedAt > metadata.updatedAt);
  assert.equal(updated.createdAt, metadata.createdAt);
  assert.equal(metadata.updatedAt, '2020-01-01T00:00:00.000Z');
  assert.notEqual(updated.tokenEstimate, metadata.tokenEstimate);
  const future = { ...metadata, createdAt: '2099-01-01T00:00:00.000Z', updatedAt: '2099-02-01T00:00:00.000Z' };
  assert.equal(updateTimestamps(future).updatedAt, future.updatedAt);
  for (const date of ['2020-02-30T00:00:00.000Z', '2020-01-01', '2020-01-01T00:00:00Z',
    '2020-01-01T00:00:00.000+00:00', 'invalid', null]) {
    for (const field of ['createdAt', 'updatedAt']) {
      assert.throws(() => updateTimestamps({ ...metadata, [field]: date }), /ISO 8601/);
    }
  }
  assert.throws(() => updateTimestamps({ ...metadata, updatedAt: '2019-01-01T00:00:00.000Z' }), /greater than or equal/);
  for (const invalid of [null, [], {}, { ...metadata, tokenEstimate: { min: NaN, max: 2, confidence: 'high' } }]) {
    assert.throws(() => updateTimestamps(invalid));
  }
});
