"use strict";

const STORAGE_KEY = "promptly.prompts.v1";
const form = document.querySelector("#prompt-form");
const titleInput = document.querySelector("#prompt-title");
const contentInput = document.querySelector("#prompt-content");
const list = document.querySelector("#prompt-list");
const emptyState = document.querySelector("#empty-state");
const message = document.querySelector("#message");
let prompts = [];
let storageReadable = true;

function showMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle("error", isError);
}

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  if (!Array.isArray(saved) || !saved.every(prompt =>
    prompt && typeof prompt.id === "string" &&
    typeof prompt.title === "string" && typeof prompt.content === "string"
  )) {
    throw new Error("Invalid saved prompts");
  }
  prompts = saved;
} catch {
  storageReadable = false;
  showMessage("Saved prompts could not be read. Check your browser storage settings and reload before saving.", true);
}

function savePrompts(next) {
  if (!storageReadable) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    prompts = next;
    render();
    return true;
  } catch {
    showMessage("Changes could not be saved. Browser storage may be full or disabled. Please try again.", true);
    return false;
  }
}

function render() {
  list.replaceChildren();
  emptyState.hidden = prompts.length > 0;

  for (const prompt of prompts) {
    const card = document.createElement("article");
    card.className = "prompt-card";
    const symbol = document.createElement("span");
    symbol.className = "card-symbol";
    symbol.textContent = ">_";
    symbol.setAttribute("aria-hidden", "true");
    const heading = document.createElement("h3");
    heading.textContent = prompt.title;
    const preview = document.createElement("p");
    preview.className = "prompt-preview";
    const words = prompt.content.trim().split(/\s+/);
    preview.textContent = words.slice(0, 16).join(" ") + (words.length > 16 ? "…" : "");

    const footer = document.createElement("div");
    footer.className = "card-footer";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-button";
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", `Delete ${prompt.title}`);
    remove.addEventListener("click", () => {
      const index = prompts.indexOf(prompt);
      if (savePrompts(prompts.filter(item => item !== prompt))) {
        showMessage("Prompt deleted.");
        const remainingButtons = list.querySelectorAll("button");
        if (remainingButtons.length) {
          remainingButtons[Math.min(index, remainingButtons.length - 1)].focus();
        } else {
          titleInput.focus();
        }
      }
    });
    footer.append(remove);
    card.append(symbol, heading, preview, footer);
    list.append(card);
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  const title = titleInput.value.trim();
  const content = contentInput.value.trim();
  if (!title || !content) {
    showMessage("Enter a title and prompt content before saving.", true);
    (!title ? titleInput : contentInput).focus();
    return;
  }
  const prompt = {
    id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    title,
    content
  };
  if (savePrompts([prompt, ...prompts])) {
    form.reset();
    showMessage("Prompt saved.");
    titleInput.focus();
  }
});

render();
