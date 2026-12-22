const vendorIdInput = document.querySelector("#vendor-id");
const statusMessage = document.querySelector("#status");
const results = document.querySelector("#results");
const ruleTags = { includeKeywords: [], excludeKeywords: [] };

function renderTags(name) {
  const container = document.querySelector(
    name === "includeKeywords" ? "#include-tags" : "#exclude-tags",
  );
  const chips = container.querySelector(".chips");
  chips.replaceChildren(
    ...ruleTags[name].map((keyword, index) => {
      const chip = document.createElement("span");
      chip.className = `chip${name === "excludeKeywords" ? " exclude-chip" : ""}`;
      chip.append(document.createTextNode(keyword));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${keyword}`);
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        ruleTags[name].splice(index, 1);
        renderTags(name);
      });
      chip.append(remove);
      return chip;
    }),
  );
}

for (const [name, selector] of [
  ["includeKeywords", "#include-input"],
  ["excludeKeywords", "#exclude-input"],
]) {
  const input = document.querySelector(selector);
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== ",") return;
    event.preventDefault();
    const keyword = input.value.trim();
    if (keyword && !ruleTags[name].some((item) => item.toLowerCase() === keyword.toLowerCase())) {
      ruleTags[name].push(keyword);
      renderTags(name);
    }
    input.value = "";
  });
}

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "Request failed");
  return body;
}

async function loadPreferences() {
  const vendorId = encodeURIComponent(vendorIdInput.value.trim());
  try {
    const preferences = await request(`/api/vendors/${vendorId}/preferences`);
    ruleTags.includeKeywords = preferences.includeKeywords ?? [];
    ruleTags.excludeKeywords = preferences.excludeKeywords ?? [];
    document.querySelector("#min-budget").value = preferences.minBudget ?? "";
    document.querySelector("#max-budget").value = preferences.maxBudget ?? "";
    renderTags("includeKeywords");
    renderTags("excludeKeywords");
  } catch (error) {
    statusMessage.textContent = error.message;
  }
}

function preferencePayload() {
  return {
    includeKeywords: ruleTags.includeKeywords,
    excludeKeywords: ruleTags.excludeKeywords,
    minBudget: document.querySelector("#min-budget").value || null,
    maxBudget: document.querySelector("#max-budget").value || null,
  };
}

document.querySelector("#save-rules").addEventListener("click", async () => {
  try {
    const vendorId = encodeURIComponent(vendorIdInput.value.trim());
    await request(`/api/vendors/${vendorId}/preferences`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(preferencePayload()),
    });
    statusMessage.textContent = "Alert rules saved.";
  } catch (error) {
    statusMessage.textContent = error.message;
  }
});

document.querySelector("#preview-rules").addEventListener("click", async () => {
  try {
    const vendorId = encodeURIComponent(vendorIdInput.value.trim());
    const preview = await request(`/api/vendors/${vendorId}/preview`, { method: "POST" });
    results.replaceChildren();
    const summary = document.createElement("p");
    summary.textContent = `${preview.count} matching active bid${preview.count === 1 ? "" : "s"}`;
    results.append(summary);
    for (const solicitation of preview.solicitations) {
      const card = document.createElement("article");
      card.className = "result-card";
      const title = document.createElement("h3");
      title.textContent = solicitation.title;
      const budget = document.createElement("p");
      budget.textContent = solicitation.estimatedBudget == null
        ? "Estimated budget not provided"
        : `Estimated budget: $${Number(solicitation.estimatedBudget).toLocaleString()}`;
      card.append(title, budget);
      results.append(card);
    }
    statusMessage.textContent = "Preview updated.";
  } catch (error) {
    statusMessage.textContent = error.message;
  }
});

document.querySelector("#upload-document").addEventListener("click", async () => {
  const file = document.querySelector("#document-file").files[0];
  const status = document.querySelector("#upload-status");
  if (!file) {
    status.textContent = "Choose a PDF, DOCX, or TXT file first.";
    return;
  }
  try {
    const formData = new FormData();
    formData.append("file", file);
    const solicitationId = encodeURIComponent(
      document.querySelector("#solicitation-id").value.trim(),
    );
    const queued = await request(`/api/solicitations/${solicitationId}/documents`, {
      method: "POST",
      body: formData,
    });
    status.textContent = `Document queued for indexing (ID ${queued.documentId}).`;
  } catch (error) {
    status.textContent = error.message;
  }
});

loadPreferences();
