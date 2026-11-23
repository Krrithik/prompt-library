"use strict";

/** @typedef {{min: number, max: number, confidence: 'high'|'medium'|'low'}} TokenEstimate */
/** @typedef {{model: string, createdAt: string, updatedAt: string, tokenEstimate: TokenEstimate}} MetadataObject */

function validateModel(modelName) {
  if (typeof modelName !== "string" || !modelName.trim()) {
    throw new TypeError("Model name must be a non-empty string.");
  }
  if (modelName.length > 100) {
    throw new RangeError("Model name must be at most 100 characters.");
  }
}

function validateTimestamp(value, field) {
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new TypeError(`${field} must be a valid ISO 8601 string (YYYY-MM-DDTHH:mm:ss.sssZ).`);
  }
}

/** Estimate prompt tokens using the specified word and character heuristics. */
function estimateTokens(text, isCode = false) {
  if (typeof text !== "string") throw new TypeError("Token estimate text must be a string.");
  if (typeof isCode !== "boolean") throw new TypeError("isCode must be a boolean.");
  const wordCount = text.trim() ? text.trim().split(/\s+/u).length : 0;
  const multiplier = isCode ? 1.3 : 1;
  const min = 0.75 * wordCount * multiplier;
  const max = 0.25 * text.length * multiplier;
  // Use the character-based estimate for confidence, including the code multiplier.
  return { min, max, confidence: max < 1000 ? "high" : max <= 5000 ? "medium" : "low" };
}

/** @returns {MetadataObject} */
function trackModel(modelName, content) {
  validateModel(modelName);
  const tokenEstimate = estimateTokens(content, false);
  const timestamp = new Date().toISOString();
  return { model: modelName, createdAt: timestamp, updatedAt: timestamp, tokenEstimate };
}

function validateMetadata(metadata) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    throw new TypeError("Metadata must be an object.");
  }
  validateModel(metadata.model);
  validateTimestamp(metadata.createdAt, "createdAt");
  validateTimestamp(metadata.updatedAt, "updatedAt");
  if (metadata.updatedAt < metadata.createdAt) {
    throw new RangeError("updatedAt must be greater than or equal to createdAt.");
  }
  const estimate = metadata.tokenEstimate;
  if (!estimate || typeof estimate !== "object" ||
      !Number.isFinite(estimate.min) || estimate.min < 0 ||
      !Number.isFinite(estimate.max) || estimate.max < 0 ||
      !["high", "medium", "low"].includes(estimate.confidence)) {
    throw new TypeError("tokenEstimate must contain finite, non-negative min and max numbers and high, medium, or low confidence.");
  }
  return metadata;
}

/** Return new metadata without mutating the original, even if the clock moves back. */
function updateTimestamps(metadata) {
  validateMetadata(metadata);
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(metadata.createdAt),
    Date.parse(metadata.updatedAt))).toISOString();
  return { ...metadata, updatedAt, tokenEstimate: { ...metadata.tokenEstimate } };
}
