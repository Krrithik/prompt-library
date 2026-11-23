"use strict";

const STORAGE_KEY = "promptly.prompts.v1";
const form = document.querySelector("#prompt-form");
const titleInput = document.querySelector("#prompt-title");
const contentInput = document.querySelector("#prompt-content");
const searchInput = document.querySelector("#search");
const sortInput = document.querySelector("#sort");
const list = document.querySelector("#prompt-list");
const error = document.querySelector("#form-error");
let prompts = [];
let deletedPrompt = null;
let toastTimer;

function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  if (
    !Array.isArray(saved) ||
    !saved.every(
      (p) =>
        p &&
        typeof p.id === "string" &&
        typeof p.title === "string" &&
        typeof p.content === "string" &&
        typeof p.createdAt === "number" &&
        Number.isFinite(p.createdAt),
    )
  ) {
    throw new Error("Invalid saved prompts");
  }
  prompts = saved;
} catch {
  showError(
    "Your saved library could not be read. Check that browser storage is available before saving.",
  );
}

function persist(next) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    prompts = next;
    error.hidden = true;
    render();
    return true;
  } catch {
    showError(
      "Your changes could not be saved. Browser storage may be full or disabled. Your prompt is still here.",
    );
    return false;
  }
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "#" + name);
  svg.append(use);
  return svg;
}

function toast(message, undo = false) {
  clearTimeout(toastTimer);
  document.querySelector("#toast-message").textContent = message;
  document.querySelector("#undo-delete").hidden = !undo;
  document.querySelector("#toast").hidden = false;
  toastTimer = setTimeout(
    () => {
      document.querySelector("#toast").hidden = true;
    },
    undo ? 9000 : 3500,
  );
}

function render() {
  document.querySelector("#nav-count").textContent = prompts.length;
  document.querySelector("#library-count").textContent = prompts.length;
  const query = searchInput.value.trim().toLocaleLowerCase();
  const filtered = prompts.filter((p) =>
    (p.title + "\n" + p.content).toLocaleLowerCase().includes(query),
  );
  filtered.sort((a, b) =>
    sortInput.value === "title"
      ? a.title.localeCompare(b.title)
      : sortInput.value === "oldest"
        ? a.createdAt - b.createdAt
        : b.createdAt - a.createdAt,
  );
  list.replaceChildren();
  document.querySelector("#empty-state").hidden = prompts.length !== 0;
  document.querySelector("#no-results").hidden =
    !prompts.length || filtered.length !== 0;
  for (const prompt of filtered) {
    const card = document.createElement("article");
    card.className = "prompt-card";
    const top = document.createElement("div");
    top.className = "card-top";
    const badge = document.createElement("span");
    badge.className = "card-icon";
    badge.append(icon("note"));
    const heading = document.createElement("h3");
    heading.textContent = prompt.title;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-button";
    remove.setAttribute("aria-label", `Delete ${prompt.title}`);
    remove.title = "Delete prompt";
    remove.append(icon("trash"));
    remove.addEventListener("click", () => {
      const index = prompts.findIndex((p) => p.id === prompt.id);
      if (persist(prompts.filter((p) => p.id !== prompt.id))) {
        deletedPrompt = { prompt, index };
        toast("Prompt deleted", true);
      }
    });
    top.append(badge, heading, remove);
    const content = document.createElement("p");
    content.className = "prompt-text";
    content.textContent = prompt.content;
    const footer = document.createElement("div");
    footer.className = "card-footer";
    const date = document.createElement("time");
    date.dateTime = new Date(prompt.createdAt).toISOString();
    date.textContent = new Date(prompt.createdAt).toLocaleDateString(
      undefined,
      { month: "short", day: "numeric", year: "numeric" },
    );
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "copy-button";
    copy.setAttribute("aria-label", `Copy ${prompt.title}`);
    copy.append(icon("copy"), "Copy prompt");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(prompt.content);
        toast("Prompt copied to clipboard");
      } catch {
        toast("Could not copy. Select the prompt text to copy it manually.");
      }
    });
    footer.append(date, copy);
    card.append(top, content, footer);
    list.append(card);
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = titleInput.value.trim();
  const content = contentInput.value.trim();
  if (!title || !content) {
    showError("Add a title and prompt content before saving.");
    (!title ? titleInput : contentInput).focus();
    return;
  }
  const prompt = {
    id:
      typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    title,
    content,
    createdAt: Date.now(),
  };
  if (persist([...prompts, prompt])) {
    form.reset();
    updateCount();
    searchInput.value = "";
    sortInput.value = "newest";
    render();
    toast("Prompt saved to your library");
    titleInput.focus();
  }
});

function updateCount() {
  const length = contentInput.value.length;
  document.querySelector("#character-count").textContent =
    `${length.toLocaleString()} character${length === 1 ? "" : "s"}`;
}
contentInput.addEventListener("input", updateCount);
searchInput.addEventListener("input", render);
sortInput.addEventListener("change", render);
document.querySelector("#clear-search").addEventListener("click", () => {
  searchInput.value = "";
  render();
  searchInput.focus();
});
document.querySelector("#first-prompt").addEventListener("click", () => {
  titleInput.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
    block: "center",
  });
  titleInput.focus({ preventScroll: true });
});
form.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    form.requestSubmit();
  }
});
document.querySelector("#undo-delete").addEventListener("click", () => {
  if (!deletedPrompt) return;
  const restored = [...prompts];
  restored.splice(deletedPrompt.index, 0, deletedPrompt.prompt);
  if (persist(restored)) {
    deletedPrompt = null;
    toast("Prompt restored");
  }
});
const starters = {
  writing: {
    title: "My writing assistant",
    content:
      "Act as a thoughtful writing editor. Review the text below for clarity, tone, and flow. Suggest a polished version that keeps my original voice, and briefly explain your most useful changes.\n\nText:\n[Paste your draft here]",
  },
  brainstorm: {
    title: "Explore a fresh idea",
    content:
      "Help me brainstorm 10 creative ideas for [topic or challenge]. For each idea, include a short description and one practical first step. Explore a range of approaches, from simple and achievable to bold and unexpected.\n\nContext:\n[Add your goals, audience, and constraints]",
  },
  learning: {
    title: "Make a complex topic click",
    content:
      "Act as a patient teacher and help me understand [topic]. Start with a simple explanation, use an everyday analogy, and walk through a practical example. Finish with three questions to check my understanding.\n\nMy current knowledge:\n[Share what you already know]",
  },
};
document.querySelectorAll("[data-starter]").forEach((button) =>
  button.addEventListener("click", () => {
    if (titleInput.value.trim() || contentInput.value.trim()) {
      toast(
        "Save or clear your current draft before choosing a starting point.",
      );
      return;
    }
    const starter = starters[button.dataset.starter];
    titleInput.value = starter.title;
    contentInput.value = starter.content;
    updateCount();
    contentInput.focus();
  }),
);
window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  try {
    const saved = JSON.parse(event.newValue || "[]");
    if (
      Array.isArray(saved) &&
      saved.every(
        (p) =>
          p &&
          typeof p.id === "string" &&
          typeof p.title === "string" &&
          typeof p.content === "string" &&
          Number.isFinite(p.createdAt),
      )
    ) {
      prompts = saved;
      render();
    }
  } catch {
    showError("The library changed in another tab but could not be read.");
  }
});
render();
