# Prompt Library

A simple developer-themed prompt library in HTML, CSS, and JavaScript.

Open `index.html` in a modern browser. No installation or build step is required.

Use the header navigation to switch between **Library** and **Guide** (`guide.html`). The Guide is a static reference covering prompting techniques from zero-shot onward, with newly written examples, a topic index and a reusable template. Copy controls are available on HTTPS or localhost when the browser supports clipboard access; otherwise, examples can be selected and copied manually. The guide remains readable without JavaScript and does not access saved prompts.

After the techniques and reusable template, **Further reading: how LLMs work** covers eight foundations: prompting, training versus inference, tokens, autoregressive generation and chat applications, embeddings and attention, temperature/top-p, context windows, and reliability. Original HTML/CSS diagrams explain the key mechanisms. A local sampling playground illustrates temperature scaling and nucleus filtering with invented probabilities; it makes no model calls. Its keyboard-accessible sliders are enabled by `guide-lab.js`, while a fully explained static example remains available without JavaScript. The header distinguishes 15 prompting topics from 8 LLM foundations.

The foundation lessons include an annotated colored token breakdown, an original SVG probability tree, a three-pass generation flowchart, a labeled embedding matrix, and five calculated temperature charts. All diagram examples and numerical values are original teaching illustrations. The temperature panels isolate temperature changes with top-p disabled; the playground demonstrates both settings. Charts and text remain available without JavaScript. Wide branch and matrix diagrams scroll within their own containers on narrow screens; the flowchart and chart grid stack vertically.

The main view shows the prompt collection. Select **Add prompt** beside the page heading to open the complete creation form in an overlay. Close it with **×**, Escape, or a click outside the panel; unfinished form details stay available when reopened. A successful save clears and closes the form. Keyboard focus stays inside the overlay while it is open and returns to **Add prompt** when it closes.

- Enter a title, model name (up to 100 characters), and content, then select **Save prompt**. Select **Content is code** to apply the code token multiplier.
- Saved prompts appear as cards showing the full prompt content, preserving line breaks and wrapping long text.
- Use **Labels** when creating a prompt: search the dropdown suggestions or type a new label, then press Enter or **Add label**. You can assign multiple labels and remove a selection with its × button before saving.
- On an existing card, open **Edit labels** (or **Add labels**) to assign or remove labels. These changes save immediately. Click any displayed label to filter the library, or use **Filter by label** and select **All labels** to clear it. Label filtering combines with Favorites and keeps newest prompts first.
- Labels are stored with prompts and reused across the library. Names are trimmed, limited to 50 characters, and matched without regard to capitalization. Existing prompts start with no labels. New labels become suggestions after a prompt is saved with them; labels no longer used by any prompt disappear from suggestions.
- Select **Delete** at the bottom-right of a card to remove that prompt from the library and localStorage.
- Select the bookmark on a card to add or remove a favorite. Use **Favorites** to show only bookmarked prompts, and **All prompts** to return to the full collection.
- Select one of the five stars to rate a prompt's effectiveness. Select a different star to update your rating. With the rating focused, use arrow keys to change it.
- Favorites and ratings are saved alongside prompts in localStorage and restored after reloading. Existing saved prompts start unfavorited and unrated.
- Each card has a **Notes** section. Enter text and select **Add Note**, or use **Edit** and **Save** to update a note. **Delete** beside a note removes only that note.
- Notes are saved with their prompt and restored after reloading. Existing prompts start with no notes. Blank notes are rejected; unfinished text stays available while filtering or changing favorites and ratings during the current session.
- Cards display the model, local human-readable creation/update times, and estimated tokens with green/high, yellow/medium, or red/low confidence labels. Hover over a timestamp for its exact UTC ISO value. Cards sort by creation time, newest first, including within Favorites.
- Card details use compact label/value rows with rating stars alongside them, leaving more space for prompt content. Ratings wrap below the details when a card is too narrow to fit both comfortably.
- Favorites, ratings, and note changes update `metadata.updatedAt` on successful saves. `createdAt` stays fixed. Older prompts get model **Not recorded** and timestamps when loaded; these migration values persist on the next successful save. Their original creation dates cannot be recovered.

## Import, export, and recovery

Use **Export JSON** to download every saved prompt, regardless of active filters, as `prompt-library-export-<UTC timestamp>.json`. It includes IDs, titles, content, notes, labels, favorites, ratings, code flags, model metadata, timestamps, token estimates, and any extra saved prompt fields. Unsaved form and note drafts are not exported. Legacy saves receive missing defaults in the export without changing localStorage.

Use **Import JSON** to upload an export (up to 20 MiB) and review it before applying. Choose **Merge** to add new IDs or **Replace** to remove all existing prompts and use only the imported records, including an empty library. For each ID shared with the current library, compare the existing and imported records and choose **Keep existing**, **Use imported**, or **Keep both** (the imported copy receives a new ID). A bulk selector can apply one choice to every conflict. Duplicate IDs inside a file, including duplicate note IDs within a prompt, are rejected as ambiguous. Escape or **Cancel** closes review without changes.

Import validates the version, timestamp, full prompt structure, metadata, and statistics. Unsupported versions and malformed records produce detailed errors. It preserves imported metadata and timestamps. It also checks whether storage changed since review began and requires a fresh review if it did. Unreadable existing storage permits replacement only, with the original bytes backed up first.

Before committing, the app saves and verifies the exact previous storage value under `promptly.prompts.backup.v1`. If the backup fails (including quota errors), import stops. If writing, verification, or rendering fails, it attempts to restore the original storage and keeps the backup for recovery. **Restore backup** opens a replacement review; **Download backup** exports the previous library. If the original storage was corrupt, download preserves the raw bytes inside a recovery envelope for manual repair. Only the latest pre-import backup is retained. Restoring also backs up the current library, so it can be undone. Clearing browser storage removes both the library and this backup.

### Export format (version 1)

```json
{
  "version": 1,
  "exportedAt": "2026-11-25T08:00:00.000Z",
  "statistics": {
    "totalPrompts": 1,
    "averageRating": 4,
    "mostUsedModel": "My model"
  },
  "prompts": [{
    "id": "unique-prompt-id",
    "title": "Code review",
    "content": "Review this code.",
    "isFavorite": true,
    "rating": 4,
    "isCode": false,
    "labels": ["Development"],
    "notes": [{ "id": "unique-note-id", "content": "Check edge cases." }],
    "metadata": {
      "model": "My model",
      "createdAt": "2026-11-24T08:00:00.000Z",
      "updatedAt": "2026-11-24T09:00:00.000Z",
      "tokenEstimate": { "min": 2.25, "max": 4.25, "confidence": "high" }
    }
  }]
}
```

All shown fields are required on import. `rating` is null or an integer from 1 to 5. `averageRating` excludes unrated prompts and is null when none are rated. `mostUsedModel` counts saved prompts per model (usage events are not tracked); ties resolve alphabetically by model name and an empty library uses null. Statistics must match the complete prompts array. Prompt IDs must be unique library-wide and note IDs unique within each prompt. Timestamps use canonical UTC ISO strings; update time cannot precede creation time. Unknown extra fields are preserved for compatibility; unsupported schema versions are rejected.

## Metadata API

`metadata.js` exposes browser functions without dependencies. Load it before `app.js`.

```js
try {
  const metadata = trackModel("My model", "Explain this function");
  metadata.tokenEstimate = estimateTokens("const answer = 42;", true);
  const updated = updateTimestamps(metadata);
  console.log(updated);
} catch (error) {
  console.error(error.message);
}
```

`trackModel(modelName, content)` accepts any string model name containing non-whitespace characters, at most 100 characters long, and string content. It returns `{ model, createdAt, updatedAt, tokenEstimate: { min, max, confidence } }` with matching initial timestamps.

`estimateTokens(text, isCode = false)` uses exactly `0.75 * word_count` and `0.25 * text.length`, multiplying both by `1.3` for code. Empty text has zero words; words are separated by whitespace. Fractional values are retained. These independent formulas can produce a `min` greater than `max` for short words; they are preserved as specified. Confidence uses the character-based `max` after the code multiplier: high below 1,000, medium from 1,000 through 5,000 inclusive, low above 5,000. Estimates are heuristics, not model-specific token counts.

`updateTimestamps(metadata)` validates the full metadata object and returns a new object, preserving creation time. The update time uses the latest of the current time and the existing timestamps to avoid going backward if the clock changes. Timestamps must match `YYYY-MM-DDTHH:mm:ss.sssZ` and represent valid calendar dates; `updatedAt` must be at least `createdAt`. Invalid arguments throw descriptive errors; the app catches errors when loading or saving and protects unreadable saved data from overwrite.

Prompts are stored in the current browser. Browser storage must be enabled; clearing its data removes saved prompts.

## Files

- `index.html` — page structure
- `guide.html` — prompting reference with semantic sections and original examples
- `guide.css` — responsive guide layout and snippet styling
- `guide.js` — progressive clipboard controls and current-topic highlighting
- `guide-lab.js` — local temperature and top-p probability demonstration
- `assets/guide/` — original SVG probability and temperature diagrams
- `styles.css` — responsive dark theme
- `app.js` — saving, rendering, deletion, favorites, ratings, and notes
- `metadata.js` — metadata validation, creation/update timestamps, and token estimates
- `transfer.js` — export format, integrity validation, statistics, merge resolution, backup, and rollback

## Checks

With Node.js installed, run `node --check app.js`, `node --check metadata.js`, `node --check transfer.js`, and `node --test tests/app.test.cjs tests/metadata.test.cjs tests/transfer.test.cjs`.
The tests use an isolated DOM substitute and localStorage stub; they do not modify your browser's saved prompts.
