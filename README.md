# Prompt Library

A simple developer-themed prompt library in HTML, CSS, and JavaScript.

Open `index.html` in a modern browser. No installation or build step is required.

The main view shows the prompt collection. Select **Add prompt** beside the page heading to open the complete creation form in an overlay. Close it with **×**, Escape, or a click outside the panel; unfinished form details stay available when reopened. A successful save clears and closes the form. Keyboard focus stays inside the overlay while it is open and returns to **Add prompt** when it closes.

- Enter a title, model name (up to 100 characters), and content, then select **Save prompt**. Select **Content is code** to apply the code token multiplier.
- Saved prompts appear as cards showing the full prompt content, preserving line breaks and wrapping long text.
- Use **Labels** when creating a prompt: search the dropdown suggestions or type a new label, then press Enter or **Add label**. You can assign multiple labels and remove a selection with its × button before saving.
- On an existing card, open **Edit labels** (or **Add labels**) to assign or remove labels. These changes save immediately. Click any displayed label to filter the library, or use **Filter by label** and select **All labels** to clear it. Label filtering combines with Favorites and keeps newest prompts first.
- Labels are stored with prompts and reused across the library. Names are trimmed, limited to 50 characters, and matched without regard to capitalization. Existing prompts start with no labels. New labels become suggestions after a prompt is saved with them; labels no longer used by any prompt disappear from suggestions.
- Select **Delete** on a card to remove it from the library and localStorage.
- Select the bookmark on a card to add or remove a favorite. Use **Favorites** to show only bookmarked prompts, and **All prompts** to return to the full collection.
- Select one of the five stars to rate a prompt's effectiveness. Select a different star to update your rating. With the rating focused, use arrow keys to change it.
- Favorites and ratings are saved alongside prompts in localStorage and restored after reloading. Existing saved prompts start unfavorited and unrated.
- Each card has a **Notes** section. Enter text and select **Add Note**, or use **Edit** and **Save** to update a note. **Delete** beside a note removes only that note.
- Notes are saved with their prompt and restored after reloading. Existing prompts start with no notes. Blank notes are rejected; unfinished text stays available while filtering or changing favorites and ratings during the current session.
- Cards display the model, local human-readable creation/update times, and estimated tokens with green/high, yellow/medium, or red/low confidence labels. Hover over a timestamp for its exact UTC ISO value. Cards sort by creation time, newest first, including within Favorites.
- Favorites, ratings, and note changes update `metadata.updatedAt` on successful saves. `createdAt` stays fixed. Older prompts get model **Not recorded** and timestamps when loaded; these migration values persist on the next successful save. Their original creation dates cannot be recovered.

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
- `styles.css` — responsive dark theme
- `app.js` — saving, rendering, deletion, favorites, ratings, and notes
- `metadata.js` — metadata validation, creation/update timestamps, and token estimates

## Checks

With Node.js installed, run `node --check app.js`, `node --check metadata.js`, and `node --test tests/app.test.cjs tests/metadata.test.cjs`.
The tests use an isolated DOM substitute and localStorage stub; they do not modify your browser's saved prompts.
