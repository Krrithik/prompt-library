# Promptly

A responsive prompt library built with plain HTML, CSS, and JavaScript. No installation or build step is required.

Open `index.html` in a modern browser to get started. For a stable local development origin, run `python -m http.server 8000` in this directory and open `http://localhost:8000`.

## Features

- Save a title and prompt content to localStorage.
- Search titles and content, and sort by date or title.
- Copy a prompt, delete it, or undo the most recent deletion while the notification is visible.
- Start a draft from writing, brainstorming, and learning templates.
- Save with Ctrl+Enter or Command+Enter inside the editor.
- Responsive layout, keyboard navigation, and storage error handling.

Prompts belong to the browser and origin where they were saved. Clearing browser site data removes them. Clipboard access generally requires localhost or HTTPS. Google Fonts are optional; system fonts are used when offline.

## Files

- `index.html`: page structure and icons
- `styles.css`: layout, responsive styles, and visual design
- `app.js`: prompt management and localStorage persistence

JavaScript syntax and the save, reload, search, delete, undo, input validation, safe text rendering, and failed-save flows were checked with Node.js. Browser visual verification was unavailable in the development session.
