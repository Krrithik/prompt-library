"use strict";

// A local mathematical illustration. No model calls, network access, or storage.
(() => {
  const temperatureControl = document.querySelector("#lab-temperature");
  const topPControl = document.querySelector("#lab-top-p");
  if (!temperatureControl || !topPControl) return;

  const baseProbabilities = [0.55, 0.25, 0.15, 0.05];
  const rows = [...document.querySelectorAll("[data-candidate]")];
  const temperatureOutput = document.querySelector("#temperature-value");
  const topPOutput = document.querySelector("#top-p-value");
  const summary = document.querySelector("#sampling-summary");

  function updateProbabilities() {
    const temperature = Number(temperatureControl.value);
    const topP = Number(topPControl.value);
    // Equivalent to softmax(logits / T) when base probabilities are softmax(logits).
    const adjustedWeights = baseProbabilities.map((probability) => probability ** (1 / temperature));
    const weightSum = adjustedWeights.reduce((sum, value) => sum + value, 0);
    const probabilities = adjustedWeights.map((weight) => weight / weightSum);
    const ranked = probabilities.map((probability, index) => ({ probability, index }))
      .sort((a, b) => b.probability - a.probability);

    const retained = new Set();
    let retainedMass = 0;
    for (const candidate of ranked) {
      retained.add(candidate.index);
      retainedMass += candidate.probability;
      if (retainedMass >= topP - 1e-12) break;
    }

    rows.forEach((row) => {
      const index = Number(row.dataset.candidate);
      const probability = probabilities[index];
      const finalProbability = retained.has(index) ? probability / retainedMass : 0;
      row.querySelector("[data-temperature-value]").textContent = `${(probability * 100).toFixed(1)}%`;
      row.querySelector("[data-final-value]").textContent = `${(finalProbability * 100).toFixed(1)}%`;
      row.querySelector("[data-temperature-bar]").style.width = `${probability * 100}%`;
      row.querySelector("[data-final-bar]").style.width = `${finalProbability * 100}%`;
      row.querySelector(".candidate-state").textContent = retained.has(index) ? "Retained" : "Filtered out";
    });

    temperatureOutput.value = temperature.toFixed(2);
    topPOutput.value = topP.toFixed(2);
    summary.textContent = `Top-p keeps ${retained.size} of 4 candidates covering ${(retainedMass * 100).toFixed(1)}% of the temperature-adjusted probability mass. Final probabilities are renormalized to sum to 100%.`;
  }

  updateProbabilities();
  temperatureControl.disabled = false;
  topPControl.disabled = false;
  temperatureControl.addEventListener("input", updateProbabilities);
  topPControl.addEventListener("input", updateProbabilities);
  document.querySelector("#sampling-mode").textContent = "Adjust either slider with a pointer or the arrow keys. This demonstration always applies temperature before top-p; provider implementations may differ.";
})();
