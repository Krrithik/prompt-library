"use strict";

const copyStatus = document.querySelector("#copy-status");

// Content stays readable without JavaScript. Add controls only when they work.
if (navigator.clipboard && window.isSecureContext) {
  document.querySelectorAll(".snippet").forEach((snippet) => {
    const code = snippet.querySelector("code");
    const caption = snippet.querySelector("figcaption");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy-prompt";
    button.textContent = "Copy";
    button.setAttribute("aria-label", `Copy ${caption.textContent.trim()}`);
    caption.append(button);
    button.addEventListener("click", async () => {
      button.disabled = true;
      copyStatus.textContent = "";
      try {
        await navigator.clipboard.writeText(code.textContent);
        button.textContent = "Copied";
        copyStatus.textContent = "Copied to clipboard.";
      } catch {
        copyStatus.textContent = "Could not copy. Select the example text and copy it manually.";
      } finally {
        button.disabled = false;
        window.setTimeout(() => { button.textContent = "Copy"; }, 2000);
      }
    });
  });
}

const topicLinks = [...document.querySelectorAll('.guide-toc a[href^="#"]')];
function markCurrentTopic(id) {
  topicLinks.forEach((link) => {
    if (link.hash === `#${id}`) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (visible.length) markCurrentTopic(visible[0].target.id);
  }, { rootMargin: "-5% 0px -65% 0px", threshold: 0 });
  document.querySelectorAll(".guide-section").forEach((section) => observer.observe(section));
}
topicLinks.forEach((link) => link.addEventListener("click", () => markCurrentTopic(link.hash.slice(1))));
if (window.location.hash) markCurrentTopic(window.location.hash.slice(1));
