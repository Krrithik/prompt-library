# Prompt Library

A simple developer-themed prompt library in HTML, CSS, and JavaScript.

Open `index.html` in a modern browser. No installation or build step is required.

- Enter a title and content, then select **Save prompt**.
- Saved prompts appear as cards with a 16-word preview.
- Select **Delete** on a card to remove it from the library and localStorage.
- Select the bookmark on a card to add or remove a favorite. Use **Favorites** to show only bookmarked prompts, and **All prompts** to return to the full collection.
- Select one of the five stars to rate a prompt's effectiveness. Select a different star to update your rating. With the rating focused, use arrow keys to change it.
- Favorites and ratings are saved alongside prompts in localStorage and restored after reloading. Existing saved prompts start unfavorited and unrated.
- Each card has a **Notes** section. Enter text and select **Add Note**, or use **Edit** and **Save** to update a note. **Delete** beside a note removes only that note.
- Notes are saved with their prompt and restored after reloading. Existing prompts start with no notes. Blank notes are rejected; unfinished text stays available while filtering or changing favorites and ratings during the current session.

Prompts are stored in the current browser. Browser storage must be enabled; clearing its data removes saved prompts.

## Files

- `index.html` — page structure
- `styles.css` — responsive dark theme
- `app.js` — saving, rendering, deletion, favorites, ratings, and notes

## Checks

With Node.js installed, run `node --check app.js` and `node --test tests/app.test.cjs`.
The tests use an isolated DOM substitute and localStorage stub; they do not modify your browser's saved prompts.
