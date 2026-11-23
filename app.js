"use strict";

const STORAGE_KEY = "promptly.prompts.v1";
const form = document.querySelector("#prompt-form");
const titleInput = document.querySelector("#prompt-title");
const contentInput = document.querySelector("#prompt-content");
const modelInput = document.querySelector("#prompt-model");
const isCodeInput = document.querySelector("#prompt-is-code");
const list = document.querySelector("#prompt-list");
const emptyState = document.querySelector("#empty-state");
const message = document.querySelector("#message");
const allFilter = document.querySelector("#all-filter");
const favoritesFilter = document.querySelector("#favorites-filter");
let prompts = [];
let storageReadable = true;
let favoritesOnly = false;
const noteDrafts = new Map();

function showMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle("error", isError);
}

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  if (
    !Array.isArray(saved) ||
    !saved.every(
      (prompt) =>
        prompt &&
        typeof prompt.id === "string" &&
        typeof prompt.title === "string" &&
        typeof prompt.content === "string" &&
        (prompt.notes === undefined ||
          (Array.isArray(prompt.notes) && prompt.notes.every(
            (note) => note && typeof note.id === "string" && typeof note.content === "string",
          ))),
    )
  ) {
    throw new Error("Invalid saved prompts");
  }
  prompts = saved.map((prompt) => ({
    ...prompt,
    // Original creation dates and model names were not recorded in older saves.
    metadata: prompt.metadata === undefined
      ? trackModel("Not recorded", prompt.content)
      : validateMetadata(prompt.metadata),
    isCode: prompt.isCode === true,
    notes: prompt.notes || [],
    isFavorite: prompt.isFavorite === true,
    rating:
      Number.isInteger(prompt.rating) &&
      prompt.rating >= 1 &&
      prompt.rating <= 5
        ? prompt.rating
        : null,
  }));
} catch (error) {
  storageReadable = false;
  showMessage(
    `Saved prompts could not be read. ${error.message} Check browser storage and reload before saving.`,
    true,
  );
}

function savePrompts(next, afterSave = () => {}) {
  if (!storageReadable) return false;
  try {
    const previous = new Map(prompts.map((prompt) => [prompt.id, prompt]));
    next = next.map((prompt) => {
      const existing = previous.get(prompt.id);
      const metadata = existing && existing !== prompt
        ? updateTimestamps(prompt.metadata) : validateMetadata(prompt.metadata);
      return { ...prompt, metadata };
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    prompts = next;
    afterSave();
    render();
    return true;
  } catch (error) {
    showMessage(
      `Changes could not be saved. ${error.message} Browser storage may be full or disabled. Please try again.`,
      true,
    );
    return false;
  }
}

function render() {
  const focused = document.activeElement;
  const focusedId = focused?.dataset.promptId;
  const focusedControl = focused?.dataset.control;
  const focusedNoteId = focused?.dataset.noteId;
  const selectionStart = focused?.selectionStart;
  const selectionEnd = focused?.selectionEnd;
  list.replaceChildren();
  const visiblePrompts = prompts.filter(
    (prompt) => !favoritesOnly || prompt.isFavorite,
  ).sort((a, b) => b.metadata.createdAt.localeCompare(a.metadata.createdAt));
  emptyState.hidden = visiblePrompts.length > 0;
  emptyState.querySelector("h3").textContent = favoritesOnly
    ? "No favorites yet."
    : "Your library starts here.";
  emptyState.querySelector("p").textContent = favoritesOnly
    ? "Bookmark a prompt to keep it close. Find your prompts under All prompts."
    : "Save a prompt and it will appear here, ready for your next project.";
  allFilter.setAttribute("aria-pressed", String(!favoritesOnly));
  favoritesFilter.setAttribute("aria-pressed", String(favoritesOnly));

  for (const prompt of visiblePrompts) {
    const card = document.createElement("article");
    card.className = "prompt-card";
    card.dataset.promptId = prompt.id;
    const symbol = document.createElement("span");
    symbol.className = "card-symbol";
    symbol.textContent = ">_";
    symbol.setAttribute("aria-hidden", "true");
    const header = document.createElement("div");
    header.className = "card-header";
    const favorite = document.createElement("button");
    favorite.type = "button";
    favorite.className = "favorite-button";
    favorite.dataset.promptId = prompt.id;
    favorite.dataset.control = "favorite";
    favorite.setAttribute("aria-pressed", String(prompt.isFavorite));
    favorite.setAttribute("aria-label", `Favorite ${prompt.title}`);
    favorite.title = prompt.isFavorite
      ? "Remove from favorites"
      : "Add to favorites";
    favorite.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';
    favorite.addEventListener("click", () => {
      if (
        savePrompts(
          prompts.map((item) =>
            item.id === prompt.id
              ? { ...item, isFavorite: !item.isFavorite }
              : item,
          ),
        )
      ) {
        showMessage(
          prompt.isFavorite ? "Removed from favorites." : "Added to favorites.",
        );
      }
    });
    header.append(symbol, favorite);
    const heading = document.createElement("h3");
    heading.textContent = prompt.title;
    const preview = document.createElement("p");
    preview.className = "prompt-preview";
    const words = prompt.content.trim().split(/\s+/);
    preview.textContent =
      words.slice(0, 16).join(" ") + (words.length > 16 ? "…" : "");

    const rating = document.createElement("fieldset");
    rating.className = "rating";
    const legend = document.createElement("legend");
    legend.className = "sr-only";
    legend.textContent = `Rate effectiveness of ${prompt.title}`;
    const stars = document.createElement("div");
    stars.className = "rating-stars";
    const ratingText = document.createElement("span");
    ratingText.className = "rating-text";
    ratingText.textContent = prompt.rating
      ? `${prompt.rating} / 5`
      : "Not rated";
    function paintStars(value) {
      Array.from(stars.children).forEach((label, index) => {
        label.classList.toggle("is-filled", index < value);
      });
    }
    for (let value = 1; value <= 5; value++) {
      const label = document.createElement("label");
      label.className = "star-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = `rating-${prompt.id}`;
      input.value = String(value);
      input.checked = prompt.rating === value;
      input.dataset.promptId = prompt.id;
      input.dataset.control = `rating-${value}`;
      input.setAttribute("aria-label", `${value} out of 5 stars`);
      const star = document.createElement("span");
      star.textContent = "★";
      star.setAttribute("aria-hidden", "true");
      label.append(input, star);
      label.addEventListener("pointerenter", () => paintStars(value));
      input.addEventListener("focus", () => paintStars(value));
      input.addEventListener("blur", () => paintStars(prompt.rating || 0));
      input.addEventListener("change", () => ratePrompt(prompt.id, value));
      stars.append(label);
    }
    stars.addEventListener("pointerleave", () =>
      paintStars(prompt.rating || 0),
    );
    paintStars(prompt.rating || 0);
    rating.append(legend, stars, ratingText);

    const footer = document.createElement("div");
    footer.className = "card-footer";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-button";
    remove.dataset.promptId = prompt.id;
    remove.dataset.control = "delete";
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", `Delete ${prompt.title}`);
    remove.addEventListener("click", () => {
      const index = visiblePrompts.indexOf(prompt);
      if (savePrompts(prompts.filter((item) => item !== prompt), () => noteDrafts.delete(prompt.id))) {
        showMessage("Prompt deleted.");
        const remainingButtons = list.querySelectorAll(".delete-button");
        if (remainingButtons.length) {
          remainingButtons[
            Math.min(index, remainingButtons.length - 1)
          ].focus();
        } else {
          titleInput.focus();
        }
      }
    });
    footer.append(remove);
    card.append(header, heading, preview, renderMetadata(prompt), rating, renderNotes(prompt), footer);
    list.append(card);
  }
  if (focusedId) {
    const replacement = Array.from(
      list.querySelectorAll("[data-control]"),
    ).find(
      (element) =>
        element.dataset.promptId === focusedId &&
        element.dataset.control === focusedControl &&
        element.dataset.noteId === focusedNoteId,
    );
    (replacement || favoritesFilter).focus();
    if (replacement?.tagName === "TEXTAREA" && selectionStart != null) {
      replacement.setSelectionRange(selectionStart, selectionEnd);
    }
  }
}

function renderMetadata(prompt) {
  const metadata = prompt.metadata;
  const details = document.createElement("dl");
  details.className = "prompt-metadata";
  details.setAttribute("aria-label", `Metadata for ${prompt.title}`);
  function addRow(label, value) {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    if (typeof value === "string") description.textContent = value;
    else description.append(value);
    details.append(term, description);
  }
  addRow("Model", metadata.model);
  for (const [label, field] of [["Created", "createdAt"], ["Updated", "updatedAt"]]) {
    const time = document.createElement("time");
    time.dateTime = metadata[field];
    time.title = metadata[field];
    time.textContent = new Date(metadata[field]).toLocaleString(undefined, {
      year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit",
    });
    addRow(label, time);
  }
  const estimate = metadata.tokenEstimate;
  const tokens = document.createElement("span");
  tokens.textContent = `${estimate.min.toLocaleString(undefined, { maximumFractionDigits: 3 })}–${estimate.max.toLocaleString(undefined, { maximumFractionDigits: 3 })} tokens`;
  tokens.title = "Heuristic estimate; actual token counts vary by model.";
  const confidence = document.createElement("span");
  confidence.className = `token-confidence confidence-${estimate.confidence}`;
  confidence.textContent = `${estimate.confidence} confidence`;
  tokens.append(confidence);
  addRow("Estimate", tokens);
  return details;
}

function createId() {
  return globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getNoteDraft(promptId) {
  if (!noteDrafts.has(promptId)) {
    noteDrafts.set(promptId, { newContent: "", editingId: null, editContent: "" });
  }
  return noteDrafts.get(promptId);
}

function noteControl(tag, promptId, control, noteId) {
  const element = document.createElement(tag);
  element.dataset.promptId = promptId;
  element.dataset.control = control;
  if (noteId !== undefined) element.dataset.noteId = noteId;
  return element;
}

function renderNotes(prompt) {
  const draft = getNoteDraft(prompt.id);
  const section = document.createElement("section");
  section.className = "notes-section";
  section.setAttribute("aria-label", `Notes for ${prompt.title}`);
  const heading = document.createElement("h4");
  heading.textContent = "Notes";
  section.append(heading);
  const notes = document.createElement("ul");
  notes.className = "notes-list";
  for (const note of prompt.notes) {
    const item = document.createElement("li");
    item.dataset.promptId = prompt.id;
    item.dataset.noteId = note.id;
    if (draft.editingId === note.id) {
      item.append(noteForm(prompt, note));
    } else {
      const content = document.createElement("p");
      content.className = "note-content";
      content.textContent = note.content;
      const actions = document.createElement("div");
      actions.className = "note-actions";
      for (const action of ["edit", "delete"]) {
        const button = noteControl("button", prompt.id, `${action}-note`, note.id);
        button.type = "button";
        button.className = "note-button";
        button.textContent = action === "edit" ? "Edit" : "Delete";
        button.setAttribute("aria-label", `${button.textContent} note ${prompt.notes.indexOf(note) + 1} for ${prompt.title}`);
        actions.append(button);
      }
      item.append(content, actions);
    }
    notes.append(item);
  }
  section.append(notes, noteForm(prompt));
  return section;
}

function noteForm(prompt, note) {
  const draft = getNoteDraft(prompt.id);
  const editor = document.createElement("form");
  editor.className = "note-form";
  editor.dataset.promptId = prompt.id;
  editor.dataset.control = note ? "save-note" : "add-note";
  if (note) editor.dataset.noteId = note.id;
  const label = document.createElement("label");
  label.textContent = note ? "Edit note" : "New note";
  const textarea = noteControl("textarea", prompt.id, note ? "edit-note-content" : "new-note-content", note?.id);
  textarea.rows = 3;
  textarea.value = note ? draft.editContent : draft.newContent;
  textarea.placeholder = "Write a note…";
  label.append(textarea);
  const button = document.createElement("button");
  button.type = "submit";
  button.className = "note-button note-save";
  button.textContent = note ? "Save" : "Add Note";
  editor.append(label, button);
  return editor;
}

// Delegated listeners also handle notes created after the initial render.
list.addEventListener("input", (event) => {
  const input = event.target;
  if (!["new-note-content", "edit-note-content"].includes(input.dataset.control)) return;
  const draft = getNoteDraft(input.dataset.promptId);
  draft[input.dataset.control === "new-note-content" ? "newContent" : "editContent"] = input.value;
});

list.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || !["edit-note", "delete-note"].includes(button.dataset.control)) return;
  const prompt = prompts.find((item) => item.id === button.dataset.promptId);
  const note = prompt?.notes.find((item) => item.id === button.dataset.noteId);
  if (!note) return;
  const draft = getNoteDraft(prompt.id);
  if (button.dataset.control === "edit-note") {
    draft.editingId = note.id;
    draft.editContent = note.content;
    render();
    focusNoteControl(prompt.id, "edit-note-content", note.id);
  } else if (savePrompts(prompts.map((item) => item.id === prompt.id
    ? { ...item, notes: item.notes.filter((entry) => entry.id !== note.id) } : item))) {
    showMessage("Note deleted.");
    focusNoteControl(prompt.id, "new-note-content");
  }
});

list.addEventListener("submit", (event) => {
  const editor = event.target;
  if (!["add-note", "save-note"].includes(editor.dataset.control)) return;
  event.preventDefault();
  const textarea = editor.querySelector("textarea");
  const content = textarea.value.trim();
  if (!content) {
    showMessage("Enter a note before saving.", true);
    textarea.focus();
    return;
  }
  const promptId = editor.dataset.promptId;
  const prompt = prompts.find((item) => item.id === promptId);
  if (!prompt) return;
  const editing = editor.dataset.control === "save-note";
  const notes = editing
    ? prompt.notes.map((note) => note.id === editor.dataset.noteId ? { ...note, content } : note)
    : [...prompt.notes, { id: createId(), content }];
  if (savePrompts(prompts.map((item) => item.id === promptId ? { ...item, notes } : item), () => {
    const draft = getNoteDraft(promptId);
    if (editing) {
      draft.editingId = null;
      draft.editContent = "";
    } else {
      draft.newContent = "";
    }
  })) {
    showMessage(editing ? "Note saved." : "Note added.");
    focusNoteControl(promptId, editing ? "edit-note" : "new-note-content", editing ? editor.dataset.noteId : undefined);
  }
});

function focusNoteControl(promptId, control, noteId) {
  Array.from(list.querySelectorAll("[data-control]")).find((element) =>
    element.dataset.promptId === promptId && element.dataset.control === control &&
    element.dataset.noteId === noteId)?.focus();
}

function ratePrompt(promptId, rating) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return;
  if (!prompts.some((prompt) => prompt.id === promptId)) return;
  if (
    savePrompts(
      prompts.map((prompt) =>
        prompt.id === promptId ? { ...prompt, rating } : prompt,
      ),
    )
  ) {
    showMessage(`Rating saved: ${rating} out of 5 stars.`);
  } else {
    render();
  }
}

allFilter.addEventListener("click", () => {
  favoritesOnly = false;
  render();
});
favoritesFilter.addEventListener("click", () => {
  favoritesOnly = true;
  render();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = titleInput.value.trim();
  const content = contentInput.value.trim();
  if (!title || !content) {
    showMessage("Enter a title and prompt content before saving.", true);
    (!title ? titleInput : contentInput).focus();
    return;
  }
  try {
    const metadata = trackModel(modelInput.value, content);
    metadata.tokenEstimate = estimateTokens(content, isCodeInput.checked);
    const prompt = {
      id: createId(),
      title,
      content,
      isFavorite: false,
      rating: null,
      notes: [],
      metadata,
      isCode: isCodeInput.checked,
    };
    if (savePrompts([prompt, ...prompts])) {
      form.reset();
      showMessage("Prompt saved.");
      titleInput.focus();
    }
  } catch (error) {
    showMessage(error.message, true);
  }
});

render();
