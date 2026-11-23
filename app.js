"use strict";

const STORAGE_KEY = "promptly.prompts.v1";
const form = document.querySelector("#prompt-form");
const titleInput = document.querySelector("#prompt-title");
const contentInput = document.querySelector("#prompt-content");
const list = document.querySelector("#prompt-list");
const emptyState = document.querySelector("#empty-state");
const message = document.querySelector("#message");
const allFilter = document.querySelector("#all-filter");
const favoritesFilter = document.querySelector("#favorites-filter");
let prompts = [];
let storageReadable = true;
let favoritesOnly = false;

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
        typeof prompt.content === "string",
    )
  ) {
    throw new Error("Invalid saved prompts");
  }
  prompts = saved.map((prompt) => ({
    ...prompt,
    isFavorite: prompt.isFavorite === true,
    rating:
      Number.isInteger(prompt.rating) &&
      prompt.rating >= 1 &&
      prompt.rating <= 5
        ? prompt.rating
        : null,
  }));
} catch {
  storageReadable = false;
  showMessage(
    "Saved prompts could not be read. Check your browser storage settings and reload before saving.",
    true,
  );
}

function savePrompts(next) {
  if (!storageReadable) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    prompts = next;
    render();
    return true;
  } catch {
    showMessage(
      "Changes could not be saved. Browser storage may be full or disabled. Please try again.",
      true,
    );
    return false;
  }
}

function render() {
  const focused = document.activeElement;
  const focusedId = focused?.dataset.promptId;
  const focusedControl = focused?.dataset.control;
  list.replaceChildren();
  const visiblePrompts = prompts.filter(
    (prompt) => !favoritesOnly || prompt.isFavorite,
  );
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
      if (savePrompts(prompts.filter((item) => item !== prompt))) {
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
    card.append(header, heading, preview, rating, footer);
    list.append(card);
  }
  if (focusedId) {
    const replacement = Array.from(
      list.querySelectorAll("[data-control]"),
    ).find(
      (element) =>
        element.dataset.promptId === focusedId &&
        element.dataset.control === focusedControl,
    );
    (replacement || favoritesFilter).focus();
  }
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
  const prompt = {
    id:
      globalThis.crypto?.randomUUID?.() ||
      `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    title,
    content,
    isFavorite: false,
    rating: null,
  };
  if (savePrompts([prompt, ...prompts])) {
    form.reset();
    showMessage("Prompt saved.");
    titleInput.focus();
  }
});

render();
