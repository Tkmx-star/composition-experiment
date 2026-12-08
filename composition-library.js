import { canArrangeCompositions } from "./experiment-session.js?v=16";

const storageKey = "composition-app.library";
const backupFormat = "composition-app.library.v1";

function readLibrary() {
  const stored = localStorage.getItem(storageKey);
  return stored ? JSON.parse(stored) : { compositions: [], registeredIds: [] };
}

function writeLibrary(library) {
  localStorage.setItem(storageKey, JSON.stringify(library));
}

function isCompositionSnapshot(snapshot) {
  const { width, height, diameter } = snapshot?.layout ?? {};
  if (![width, height, diameter].every((value) => Number.isSafeInteger(value) && value > 0) ||
      diameter > Math.min(width, height) || !Array.isArray(snapshot.circles)) return false;

  const ids = new Set();
  for (const circle of snapshot.circles) {
    if (typeof circle?.id !== "string" || !circle.id || ids.has(circle.id) ||
        !Number.isFinite(circle.x) || !Number.isFinite(circle.y)) return false;
    ids.add(circle.id);
  }
  return true;
}

function parseBackup(text) {
  const backup = JSON.parse(text);
  if (backup?.format !== backupFormat || !Array.isArray(backup.compositions) || !Array.isArray(backup.registeredIds)) {
    throw new Error("このアプリで書き出した構図ファイルを選んでください。");
  }
  const ids = new Set();
  for (const item of backup.compositions) {
    if (!isCompositionSnapshot(item) || typeof item.id !== "string" || !item.id || ids.has(item.id) ||
        typeof item.name !== "string" || (item.trialSource &&
          (!isCompositionSnapshot(item.trialSource) || !item.trialSource.circles.some(({ id }) => id === item.movedCircleId)))) {
      throw new Error("構図ファイルの内容を確認してください。");
    }
    ids.add(item.id);
  }
  if (!backup.registeredIds.every((id) => ids.has(id))) {
    throw new Error("構図ファイルに保存されていない構図が登録されています。");
  }
  return backup;
}

function mergeBackup(library, backup) {
  const byId = new Map(library.compositions.map((item) => [item.id, item]));
  for (const item of backup.compositions) {
    const existing = byId.get(item.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(item)) {
      throw new Error(`「${item.name}」は、このブラウザにある同じ構図の内容と異なります。`);
    }
    byId.set(item.id, item);
  }
  return {
    ...library,
    compositions: [...byId.values()],
    registeredIds: [...new Set([...library.registeredIds, ...backup.registeredIds])],
  };
}

function deleteCompositions(library, ids) {
  const remaining = library.compositions.filter(({ id }) => !ids.has(id));
  const count = library.compositions.length - remaining.length;
  if (count > 0) {
    library.compositions = remaining;
    library.registeredIds = library.registeredIds.filter((id) => !ids.has(id));
    writeLibrary(library);
  }
  return count;
}

function registeredCompositions(library) {
  const ids = new Set(library.registeredIds);
  return library.compositions.filter(({ id }) => ids.has(id));
}

export function getRegisteredCompositions() {
  return registeredCompositions(readLibrary());
}

function trialStages(library, baselineId) {
  return library.compositions.filter((item) => item.baselineId === baselineId && item.trialSource);
}

export function getPlacementTrials() {
  const library = readLibrary();
  const trials = [];
  for (const baseline of library.compositions) {
    if (baseline.kind !== "baseline") continue;
    const [stage] = trialStages(library, baseline.id);
    if (stage) trials.push({ ...baseline, movedCircleId: stage.movedCircleId });
  }
  return trials;
}

export function setupCompositionLibrary({ getComposition, openComposition, editComposition, previewComposition, onSaved }) {
  const saveForms = document.querySelectorAll("#save-composition, #save-horizontal");
  const registerForm = document.querySelector("#register-compositions");
  const registerButton = registerForm.querySelector('button[type="submit"]');
  const unregisterSelected = document.querySelector("#unregister-selected");
  const deleteSelected = document.querySelector("#delete-selected-compositions");
  const exportLibrary = document.querySelector("#export-compositions");
  const importLibrary = document.querySelector("#import-compositions");
  const importFile = document.querySelector("#import-compositions-file");
  const savedList = document.querySelector("#saved-compositions");
  const selectAll = document.querySelector("#select-all-compositions");
  const trialOrderWarning = document.querySelector("#trial-order-warning");
  const emptyMessage = document.querySelector("#library-empty");
  const status = document.querySelector("#library-status");
  const openBaseline = document.querySelector("#open-baseline");
  let registered = new Set();

  function selectedIds() {
    return new FormData(registerForm).getAll("composition");
  }

  function syncSelection() {
    const count = savedList.querySelectorAll('input[name="composition"]').length;
    const selected = selectedIds();
    const checked = selected.length;
    selectAll.disabled = count === 0;
    selectAll.checked = count > 0 && checked === count;
    selectAll.indeterminate = checked > 0 && checked < count;
    unregisterSelected.disabled = !selected.some((id) => registered.has(id));
    deleteSelected.disabled = checked === 0;
  }

  function renderLibrary(library, selection = library.registeredIds) {
    const selected = new Set(selection);
    registered = new Set(library.registeredIds);
    const expanded = new Set(Array.from(savedList.querySelectorAll("details[open]"), (group) => group.dataset.baselineId));
    const baselines = new Set(library.compositions.filter(({ kind }) => kind === "baseline").map(({ id }) => id));
    const variantsByBaseline = new Map();
    const rows = new Map();
    savedList.replaceChildren();

    for (const composition of library.compositions) {
      const { id, name, kind, baselineId, baselineName } = composition;
      if (kind === "variant" && baselines.has(baselineId)) {
        const variants = variantsByBaseline.get(baselineId) ?? [];
        variants.push(id);
        variantsByBaseline.set(baselineId, variants);
      }
      const row = document.createElement("div");
      row.className = "saved-composition-row";
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      const text = document.createElement("span");
      checkbox.type = "checkbox";
      checkbox.name = "composition";
      checkbox.value = id;
      checkbox.checked = selected.has(id);
      text.textContent = registered.has(id) ? `${name}（登録済み）` : name;
      if (kind === "baseline") text.textContent += "［基準構図］";
      if (kind === "variant") {
        const movement = composition.trialSource ? `右 ${composition.offsetX}px` : "横移動";
        text.textContent += `［${baselineName}の${movement}］`;
      }
      label.append(checkbox, text);

      const actions = document.createElement("div");
      actions.className = "saved-composition-actions";
      if (kind === "baseline") {
        const openButton = document.createElement("button");
        openButton.type = "button";
        openButton.textContent = "開く";
        openButton.setAttribute("aria-label", `基準構図「${name}」を開く`);
        openButton.addEventListener("click", () => openComposition(composition, trialStages(library, id)));

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.textContent = "編集";
        editButton.setAttribute("aria-label", `基準構図「${name}」を編集`);
        editButton.addEventListener("click", () => editComposition(composition));
        actions.append(openButton, editButton);
      } else if (kind === "variant") {
        const previewButton = document.createElement("button");
        previewButton.type = "button";
        previewButton.textContent = "表示";
        previewButton.setAttribute("aria-label", `構図「${name}」を表示`);
        previewButton.addEventListener("click", () => previewComposition(composition));
        actions.append(previewButton);
      }

      if (registered.has(id)) {
        const unregisterButton = document.createElement("button");
        unregisterButton.type = "button";
        unregisterButton.textContent = "登録解除";
        unregisterButton.setAttribute("aria-label", `「${name}」の登録を解除`);
        unregisterButton.addEventListener("click", () => {
          try {
            const currentLibrary = readLibrary();
            const selection = selectedIds().filter((selectedId) => selectedId !== id);
            currentLibrary.registeredIds = currentLibrary.registeredIds.filter((registeredId) => registeredId !== id);
            writeLibrary(currentLibrary);
            renderLibrary(currentLibrary, selection);
            const inputs = Array.from(savedList.querySelectorAll('input[name="composition"]'));
            (inputs.find((input) => input.value === id) ?? registerButton).focus();
            status.textContent = `「${name}」の登録を解除しました。`;
          } catch {
            status.textContent = "登録を解除できませんでした。";
          }
        });
        actions.append(unregisterButton);
      }

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.textContent = "削除";
      deleteButton.setAttribute("aria-label", `「${name}」を削除`);
      deleteButton.addEventListener("click", () => {
        if (!window.confirm(`保存した構図「${name}」を削除しますか？`)) return;

        try {
          const selection = selectedIds();
          const currentLibrary = readLibrary();
          const rowIndex = visibleRows().indexOf(row);
          deleteCompositions(currentLibrary, new Set([id]));
          renderLibrary(currentLibrary, selection);
          const remainingRows = visibleRows();
          const focusRow = remainingRows[rowIndex] ?? remainingRows.at(-1);
          (focusRow?.querySelector("button") ?? openBaseline).focus();
          status.textContent = `「${name}」を削除しました。`;
        } catch {
          status.textContent = "構図を削除できませんでした。";
        }
      });
      actions.append(deleteButton);
      row.append(label, actions);
      rows.set(id, row);
    }

    for (const { id, name, kind, baselineId } of library.compositions) {
      if (kind === "variant" && baselines.has(baselineId)) continue;

      const row = rows.get(id);
      const variants = variantsByBaseline.get(id);
      if (!variants?.length) {
        savedList.append(row);
        continue;
      }

      const group = document.createElement("div");
      group.className = "saved-composition-group";
      const details = document.createElement("details");
      details.dataset.baselineId = id;
      details.open = expanded.has(id);
      const summary = document.createElement("summary");
      summary.textContent = `移動後の構図 ${variants.length}件`;
      summary.setAttribute("aria-label", `${name}の移動後の構図 ${variants.length}件`);
      details.append(summary, ...variants.map((variantId) => rows.get(variantId)));
      group.append(row, details);
      savedList.append(group);
    }
    emptyMessage.hidden = library.compositions.length > 0;
    registerButton.disabled = library.compositions.length === 0;
    exportLibrary.disabled = library.compositions.length === 0;
    syncSelection();
    trialOrderWarning.hidden = canArrangeCompositions(registeredCompositions(library));
  }

  selectAll.addEventListener("change", () => {
    for (const checkbox of savedList.querySelectorAll('input[name="composition"]')) {
      checkbox.checked = selectAll.checked;
    }
    syncSelection();
  });

  savedList.addEventListener("change", syncSelection);

  exportLibrary.addEventListener("click", () => {
    try {
      const library = readLibrary();
      const backup = {
        format: backupFormat,
        compositions: library.compositions,
        registeredIds: registeredCompositions(library).map(({ id }) => id),
      };
      const file = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "composition-app-stimuli.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = `${backup.compositions.length}件の構図を書き出しました。`;
    } catch {
      status.textContent = "構図を書き出せませんでした。";
    }
  });

  importLibrary.addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", async () => {
    const [file] = importFile.files;
    importFile.value = "";
    if (!file) return;

    importLibrary.disabled = true;
    try {
      const backup = parseBackup(await file.text());
      const library = mergeBackup(readLibrary(), backup);
      writeLibrary(library);
      renderLibrary(library);
      status.textContent = `${backup.compositions.length}件の構図を読み込みました。実験に登録済みの構図は${registeredCompositions(library).length}件です。`;
    } catch (error) {
      status.textContent = error instanceof SyntaxError ? "このアプリで書き出した構図ファイルを選んでください。" : error.message || "構図を読み込めませんでした。";
    } finally {
      importLibrary.disabled = false;
    }
  });

  deleteSelected.addEventListener("click", () => {
    try {
      const selection = new Set(selectedIds());
      const targets = readLibrary().compositions.filter(({ id }) => selection.has(id));
      if (targets.length === 0) return;

      const names = targets.slice(0, 5).map(({ name }) => `「${name}」`).join("、");
      const extra = targets.length > 5 ? ` ほか${targets.length - 5}件` : "";
      if (!window.confirm(`選んだ構図${targets.length}件を削除しますか？\n${names}${extra}\n\n削除すると元に戻せません。`)) return;

      const library = readLibrary();
      const removedCount = deleteCompositions(library, new Set(targets.map(({ id }) => id)));
      renderLibrary(library, []);
      (selectAll.disabled ? openBaseline : selectAll).focus();
      status.textContent = removedCount > 0
        ? `${removedCount}件の構図を削除しました。`
        : "選んだ構図はすでに削除されています。";
    } catch {
      status.textContent = "構図を削除できませんでした。";
    }
  });

  unregisterSelected.addEventListener("click", () => {
    try {
      const library = readLibrary();
      const selected = new Set(selectedIds());
      const remaining = library.registeredIds.filter((id) => !selected.has(id));
      const removedCount = library.registeredIds.length - remaining.length;
      if (removedCount > 0) {
        library.registeredIds = remaining;
        writeLibrary(library);
      }
      renderLibrary(library, []);
      selectAll.focus();
      status.textContent = removedCount > 0
        ? `${removedCount}件の構図の登録を解除しました。`
        : "選んだ構図はすでに登録解除されています。";
    } catch {
      status.textContent = "登録を解除できませんでした。";
    }
  });

  function visibleRows() {
    return Array.from(savedList.querySelectorAll(".saved-composition-row"))
      .filter((row) => !row.closest("details:not([open])"));
  }

  try {
    renderLibrary(readLibrary());
  } catch {
    status.textContent = "保存した構図を読み込めませんでした。";
  }

  for (const saveForm of saveForms) {
    const nameInput = saveForm.elements.namedItem("name");
    nameInput.addEventListener("input", () => nameInput.setCustomValidity(""));
    saveForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = nameInput.value.trim();
      if (!name) {
        nameInput.setCustomValidity("構図名を入力してください。");
        nameInput.reportValidity();
        return;
      }

      const composition = getComposition(saveForm);
      if (!composition) return;

      try {
        const library = readLibrary();
        const { id, ...details } = composition;
        if (details.trialSource) {
          const base = library.compositions.find((item) => item.id === details.baselineId && item.kind === "baseline");
          if (!base) {
            status.textContent = "元の基準構図が見つかりません。";
            return;
          }
          const stages = trialStages(library, base.id);
          const first = stages[0];
          const source = first?.trialSource ?? { layout: base.layout, circles: base.circles };
          if ((first && first.movedCircleId !== details.movedCircleId) ||
              JSON.stringify(source) !== JSON.stringify(details.trialSource) ||
              stages.some(({ offsetX }) => offsetX === details.offsetX)) {
            status.textContent = "段階または基準構図が更新されています。一覧から開き直してください。";
            return;
          }
        }
        let saved;
        if (id) {
          const index = library.compositions.findIndex((item) => item.id === id && item.kind === "baseline");
          if (index === -1) {
            status.textContent = "編集する基準構図が見つかりません。";
            return;
          }
          saved = { ...library.compositions[index], ...details, name };
          library.compositions[index] = saved;
        } else {
          saved = { id: crypto.randomUUID(), name, ...details };
          library.compositions.push(saved);
        }
        writeLibrary(library);
        renderLibrary(library, selectedIds());
        if (id) {
          nameInput.value = name;
        } else {
          saveForm.reset();
        }
        onSaved(saved);
        status.textContent = id ? `「${name}」を上書き保存しました。` : `「${name}」を保存しました。`;
      } catch {
        status.textContent = "構図を保存できませんでした。";
      }
    });
  }

  registerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const library = readLibrary();
      const selected = new Set(selectedIds());
      library.registeredIds = library.compositions
        .filter(({ id }) => selected.has(id))
        .map(({ id }) => id);
      writeLibrary(library);
      renderLibrary(library);
      status.textContent = `${library.registeredIds.length}件の構図を実験に登録しました。`;
    } catch {
      status.textContent = "構図を登録できませんでした。";
    }
  });
}

