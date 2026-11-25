"use strict";

const EXPORT_VERSION = 1;
const BACKUP_KEY = "promptly.prompts.backup.v1";
const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

function validatePrompts(data, legacy = false) {
  if (!Array.isArray(data)) throw new TypeError("prompts must be an array.");
  const ids = new Set();
  return data.map((item, index) => {
    try {
      if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("must be an object.");
      for (const field of ["id", "title", "content"]) {
        if (typeof item[field] !== "string" || !item[field].trim()) throw new Error(`${field} must be a non-empty string.`);
      }
      if (ids.has(item.id)) throw new Error(`duplicate ID “${item.id}” in file/storage.`);
      ids.add(item.id);
      const prompt = { ...item };
      if (legacy) {
        if (prompt.metadata === undefined) prompt.metadata = trackModel("Not recorded", prompt.content);
        for (const [key, value] of Object.entries({ notes: [], labels: [], isFavorite: false, isCode: false, rating: null })) {
          if (prompt[key] === undefined) prompt[key] = value;
        }
      }
      validateMetadata(prompt.metadata);
      for (const field of ["isFavorite", "isCode"]) {
        if (typeof prompt[field] !== "boolean") throw new Error(`${field} must be a boolean.`);
      }
      if (prompt.rating !== null && (!Number.isInteger(prompt.rating) || prompt.rating < 1 || prompt.rating > 5)) {
        throw new Error("rating must be null or an integer from 1 to 5.");
      }
      if (!Array.isArray(prompt.labels) || prompt.labels.some(label => typeof label !== "string" || !label.trim() || label.trim().length > 50)) {
        throw new Error("labels must be an array of non-empty strings of at most 50 characters.");
      }
      if (!Array.isArray(prompt.notes)) throw new Error("notes must be an array.");
      const noteIds = new Set();
      for (const note of prompt.notes) {
        if (!note || typeof note.id !== "string" || !note.id.trim() || typeof note.content !== "string" || !note.content.trim()) {
          throw new Error("each note needs a non-empty string id and content.");
        }
        if (noteIds.has(note.id)) throw new Error(`duplicate note ID “${note.id}”.`);
        noteIds.add(note.id);
      }
      return prompt;
    } catch (error) {
      throw new Error(`Prompt ${index + 1}: ${error.message}`);
    }
  });
}

function promptStatistics(prompts) {
  const rated = prompts.filter(prompt => prompt.rating !== null);
  const models = new Map();
  for (const prompt of prompts) models.set(prompt.metadata.model, (models.get(prompt.metadata.model) || 0) + 1);
  const ranked = [...models].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return {
    totalPrompts: prompts.length,
    averageRating: rated.length ? rated.reduce((sum, prompt) => sum + prompt.rating, 0) / rated.length : null,
    mostUsedModel: ranked[0]?.[0] ?? null,
  };
}

function createExport(raw) {
  const prompts = validatePrompts(JSON.parse(raw === null ? "[]" : raw), true);
  return { version: EXPORT_VERSION, exportedAt: new Date().toISOString(), statistics: promptStatistics(prompts), prompts };
}

function parseImport(text) {
  let data;
  try { data = JSON.parse(text); } catch (error) { throw new Error(`Invalid JSON: ${error.message}`); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Export must be a JSON object.");
  if (data.version !== EXPORT_VERSION) throw new Error(`Unsupported export version ${JSON.stringify(data.version)}. Expected ${EXPORT_VERSION}.`);
  validateTimestamp(data.exportedAt, "exportedAt");
  const prompts = validatePrompts(data.prompts);
  const expected = promptStatistics(prompts);
  if (!data.statistics || Object.keys(expected).some(key => data.statistics[key] !== expected[key])) {
    throw new Error("Export statistics do not match the prompts. Check totalPrompts, averageRating, and mostUsedModel.");
  }
  return { ...data, prompts };
}

function mergePrompts(existing, incoming, choices, newId) {
  const result = [...existing];
  const positions = new Map(result.map((prompt, index) => [prompt.id, index]));
  // Reserve incoming IDs too so generated IDs cannot collide with later records.
  const reserved = new Set([...existing, ...incoming].map(prompt => prompt.id));
  for (const prompt of incoming) {
    if (!positions.has(prompt.id)) {
      positions.set(prompt.id, result.length);
      result.push(prompt);
      continue;
    }
    const choice = choices.get(prompt.id);
    if (choice === "existing") continue;
    if (choice === "imported") result[positions.get(prompt.id)] = prompt;
    else if (choice === "both") {
      let id;
      let attempts = 0;
      do {
        if (++attempts > 100) throw new Error("Could not generate a unique prompt ID. Try again.");
        id = newId();
      } while (reserved.has(id));
      reserved.add(id);
      result.push({ ...prompt, id });
    } else throw new Error(`Choose how to resolve duplicate ID “${prompt.id}”.`);
  }
  return validatePrompts(result);
}

// Back up exact storage bytes (including absent or unreadable data) before mutation.
function commitImport(storage, key, expectedRaw, next, apply = () => {}) {
  const serialized = JSON.stringify(validatePrompts(next));
  if (storage.getItem(key) !== expectedRaw) throw new Error("The library changed while reviewing. Cancel and reopen the import to review the latest data.");
  const backup = JSON.stringify({ version: 1, backedUpAt: new Date().toISOString(), raw: expectedRaw });
  try {
    storage.setItem(BACKUP_KEY, backup);
    if (storage.getItem(BACKUP_KEY) !== backup) throw new Error("Backup verification failed.");
  } catch (error) {
    throw new Error(`Backup could not be saved. Import cancelled; existing data is unchanged. ${error.message}`);
  }
  try {
    storage.setItem(key, serialized);
    if (storage.getItem(key) !== serialized) throw new Error("Saved data verification failed.");
    apply();
  } catch (error) {
    try {
      // Failed atomic setItem normally leaves storage unchanged, needing no write.
      if (storage.getItem(key) !== expectedRaw) {
        if (expectedRaw === null) storage.removeItem(key);
        else storage.setItem(key, expectedRaw);
      }
      if (storage.getItem(key) !== expectedRaw) throw new Error("Rollback verification failed.");
    } catch (rollbackError) {
      throw new Error(`Import failed: ${error.message} Automatic rollback failed: ${rollbackError.message} The pre-import backup is retained; use Download backup to recover it.`);
    }
    throw new Error(`Import failed; original data restored. ${error.message}`);
  }
}
