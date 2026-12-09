import { circleColor, createComposition, createHorizontalAdjustment, createPlacementAdjustment, maxHorizontalStep } from "./composition.js?v=10";
import { getPlacementTrials, getRegisteredCompositions, setupCompositionLibrary } from "./composition-library.js?v=20";
import { createExperimentSession, randomizeCompositions, randomizeRatingBlocks } from "./experiment-session.js?v=18";
import { loadInvitation, measureDisplay, openCloudExperiment, previousParticipantCode, sessionClock, surveyPayload } from "./experiment-client.js?v=1";

const canvas = document.querySelector("#canvas");
const panels = canvas.closest(".panels");
const canvasTitle = document.querySelector("#canvas-title");
const context = canvas.getContext("2d");
const deleteSelectedCircleButton = document.querySelector("#delete-selected-circle");
const deleteRightCirclesButton = document.querySelector("#delete-right-circles");
const centerGuide = document.querySelector("#center-guide");
const sizeLabel = document.querySelector("#canvas-size");
const circleCount = document.querySelector("#circle-count");
const previewDistance = document.querySelector("#preview-distance");
const layoutSettings = document.querySelector("#layout-settings");
const sizeError = document.querySelector("#size-error");
const coordinates = document.querySelector("#coordinates");
const positionForm = document.querySelector("#position-form");
const positionFields = positionForm.querySelector("fieldset");
const { circle: circleSelect, x: positionX, y: positionY } = positionForm.elements;
const horizontalPanel = document.querySelector("#horizontal-panel");
const horizontalForm = document.querySelector("#horizontal-form");
const horizontalFields = horizontalForm.querySelector("fieldset");
const { circle: horizontalCircle, offset: horizontalOffset, distanceStep: horizontalStep } = horizontalForm.elements;
horizontalStep.max = maxHorizontalStep;
const horizontalInfo = document.querySelector("#horizontal-info");
const horizontalCheckTable = document.querySelector("#horizontal-check-table");
const horizontalChecks = document.querySelector("#horizontal-checks");
const resetHorizontal = document.querySelector("#reset-horizontal");
const saveHorizontalForm = document.querySelector("#save-horizontal");
const saveHorizontalButton = saveHorizontalForm.querySelector('button[type="submit"]');
const addCircleButton = document.querySelector("#add-circle");
const workspace = document.querySelector(".workspace");
const screenTitle = document.querySelector("#screen-title");
const instructions = document.querySelector("#instructions");
const experimentEntries = document.querySelector("#experiment-entries");
const preparationActions = document.querySelector(".preparation-actions");
const backToMenu = document.querySelector("#back-to-menu");
const openBaseline = document.querySelector("#open-baseline");
const baselineSaveForm = document.querySelector("#save-composition");
const baselineNameInput = baselineSaveForm.elements.namedItem("name");
const saveBaselineButton = baselineSaveForm.querySelector('button[type="submit"]');
const resetSetup = document.querySelector("#reset-setup");
const libraryPanel = document.querySelector("#library-panel");
const libraryTitle = document.querySelector("#library-title");
const startFullExperiment = document.querySelector("#start-full-experiment");
const startExperiment = document.querySelector("#start-experiment");
const startPlacementTask = document.querySelector("#start-placement-task");
const previewPostSurvey = document.querySelector("#preview-post-survey");
const postSurveyForm = document.querySelector("#post-survey");
const criteriaChangeDetails = document.querySelector("#criteria-change-details");
const experimentSaveError = document.querySelector("#experiment-save-error");
const experimentEndpoint = document.querySelector('meta[name="composition-experiment-endpoint"]').content;
const participantStart = document.querySelector("#participant-start");
const participantStartForm = document.querySelector("#participant-start-form");
const participantIdInput = document.querySelector("#participant-id");
const participantStartError = document.querySelector("#participant-start-error");
const taskInstructions = document.querySelector("#task-instructions");
const ratingInstructionsCopy = document.querySelector("#rating-instructions-copy");
const placementInstructionsCopy = document.querySelector("#placement-instructions-copy");
const ratingStimulusCount = document.querySelector("#rating-stimulus-count");
const beginTask = document.querySelector("#begin-task");
const placementPanel = document.querySelector("#placement-panel");
const showPlacementTarget = document.querySelector("#show-placement-target");
const resetPlacement = document.querySelector("#reset-placement");
const confirmPlacement = document.querySelector("#confirm-placement");
const ratingPanel = document.querySelector("#rating-panel");
const ratingForm = document.querySelector("#rating-form");
const submitRating = document.querySelector("#submit-rating");
const ratingBreakPanel = document.querySelector("#rating-break");
const ratingBreakTitle = document.querySelector("#rating-break-title");
const ratingBreakMessage = document.querySelector("#rating-break-message");
const resumeRating = document.querySelector("#resume-rating");
const ratingBreakCheckpoints = new Set([5, 10, 15]);
const ratingBreakDuration = 20_000;
const taskBreakDuration = 30_000;
const fullExperimentRatingCount = 20;
const placementTrialCount = 5;
const placementDragGain = 0.75;
const entryReturnStages = new Set(["library", "participant-start", "task-instructions", "post-survey", "complete"]);
const screens = {
  menu: { title: "構図エディター", instructions: "" },
  library: {
    title: "実験準備",
    instructions: "",
  },
  baseline: {
    title: "基準構図の作成",
    instructions: "円の配置を決め、名前を付けて基準構図を保存してください。",
  },
  horizontal: {
    title: "基準構図の横移動",
    instructions: "1段階の移動距離を設定し、右半分の円を1個選んで4段階を確認してください。最初の段階を保存すると移動対象が固定されます。",
  },
  "variant-preview": {
    title: "保存した構図の表示",
    instructions: "",
  },
  "participant-start": {
    title: "実験実施",
    instructions: "",
  },
  "participant-placement": {
    title: "配置操作課題",
    instructions: "",
  },
  "task-instructions": {
    title: "構図評価課題の説明",
    instructions: "",
  },
  participant: {
    title: "構図の評価",
    instructions: "",
  },
  "rating-break": {
    title: "休憩",
    instructions: "",
  },
  "post-survey": {
    title: "実験後アンケート",
    instructions: "",
  },
  complete: {
    title: "回答完了",
    instructions: "これで実験は終了です。",
  },
};
const shapeViews = new Map();
let baselineDraft = createComposition();
let baselineDraftName = "";
let editingBaseline = null;
let composition = baselineDraft;
let horizontalBaseline;
let horizontalSource;
let savedOffsets = new Set();
let circlePath;
let drag = null;
let positionGuideCircleId = null;
let selectedCanvasCircleId = null;
let participantEntry = "rating";
let participantSession;
let postSurveySession = null;
let showPlacementCue = false;
let ratingBreakEndsAt = 0;
let ratingBreakTimer;
let invitation;
let invitationError = false;
let isInvitedParticipant = false;
let cloud;
let finishingCloud = false;
const resumeInviteKey = "composition-app.resume-invite";

function showScreen(stage, screen = screens[stage]) {
  experimentSaveError.hidden = true;
  workspace.dataset.stage = stage;
  if (!isEditorStage() && selectedCanvasCircleId !== null) {
    selectCanvasCircle(null);
    render();
  }
  screenTitle.textContent = screen.title;
  instructions.textContent = screen.instructions;
  instructions.hidden = !screen.instructions;
  experimentEntries.hidden = stage !== "menu";
  const isBaseline = stage === "baseline";
  const isLibrary = stage === "library";
  const isHorizontal = stage === "horizontal";
  const isTaskIntroduction = stage === "task-instructions";
  const isLaterTask = isTaskIntroduction && participantSession.currentTask !== participantSession.tasks[0];
  const isPostSurvey = stage === "post-survey";
  const returnsToMenu = entryReturnStages.has(stage) && !isLaterTask && !(isPostSurvey && postSurveySession);
  preparationActions.hidden = isInvitedParticipant ||
    (!isBaseline && !isHorizontal && stage !== "variant-preview" && !returnsToMenu);
  openBaseline.hidden = !isLibrary;
  backToMenu.textContent = returnsToMenu ? "入口に戻る" : "実験準備に戻る";
  libraryPanel.hidden = !isLibrary && !isBaseline && !isHorizontal;
  libraryTitle.textContent = isHorizontal ? "移動後の構図の保存" : "保存した構図";
  if (isBaseline) libraryTitle.textContent = "基準構図の保存";
  horizontalPanel.hidden = !isHorizontal;
  previewDistance.hidden = true;
  canvasTitle.textContent = "キャンバス";
  participantStart.hidden = stage !== "participant-start";
  taskInstructions.hidden = !isTaskIntroduction;
  postSurveyForm.hidden = !isPostSurvey;
  placementPanel.hidden = stage !== "participant-placement";
  ratingPanel.hidden = stage !== "participant";
  const isRatingBreak = stage === "rating-break";
  ratingBreakPanel.hidden = !isRatingBreak;
  (isRatingBreak ? ratingBreakTitle : screenTitle).focus();
}

function isEditorStage() {
  return workspace.dataset.stage === "baseline";
}

function isHorizontalStage() {
  return workspace.dataset.stage === "horizontal";
}

function isPlacementStage() {
  return workspace.dataset.stage === "participant-placement";
}

function canDrag() {
  return isEditorStage() || isHorizontalStage() || isPlacementStage();
}

function showParticipantStage(stage) {
  const { mode, trials, responses } = participantSession.currentTask;
  if (mode === "placement") {
    const action = stage === "participant-placement" ? "調整" : "評価";
    showScreen(stage, {
      title: `${responses.length + 1}枚目の構図を${action}`,
      instructions: `配置操作課題（全${trials.length}枚）`,
    });
  } else {
    showScreen(stage);
  }
  updateLayoutView();
}

function showTaskInstructions() {
  const { mode, trials } = participantSession.currentTask;
  const isPlacement = mode === "placement";
  ratingInstructionsCopy.hidden = isPlacement;
  placementInstructionsCopy.hidden = !isPlacement;
  ratingStimulusCount.textContent = trials.length;
  showScreen("task-instructions", isPlacement ? { title: "配置操作課題の説明", instructions: "" } : undefined);
}

function finishParticipantTask() {
  if (participantSession.hasNextTask) {
    showRatingBreak(taskBreakDuration);
    return;
  }
  if (participantSession.tasks.length > 1) {
    openPostSurvey(participantSession);
  } else {
    showScreen("complete");
  }
}

function showTrial() {
  ratingForm.reset();
  submitRating.disabled = true;
  const { mode, trials, responses } = participantSession.currentTask;
  const trial = trials[responses.length];
  if (!trial) {
    finishParticipantTask();
    return;
  }

  const advanceLabel = mode === "placement" ? "次の構図へ" : "次へ";
  let finishLabel = "回答を終了";
  if (participantSession.hasNextTask) finishLabel = "休憩へ";
  else if (participantSession.tasks.length > 1) finishLabel = "実験後アンケートへ";
  submitRating.textContent = responses.length + 1 === trials.length ? finishLabel : advanceLabel;
  const savedPlacement = cloud?.progress.placements.find(({ trial_number }) =>
    mode === "placement" && trial_number === trial.trialNumber
  );
  if (mode === "placement") {
    confirmPlacement.disabled = true;
    if (cloud) trial.adjustment = createPlacementAdjustment(trial);
    composition = trial.adjustment;
    if (savedPlacement) {
      const { id, position } = composition.activeCircle;
      composition.moveShape(id, { x: position.x + savedPlacement.selected_offset_x_px });
      composition.lock();
    }
    showPlacementCue = !savedPlacement;
    showParticipantStage(savedPlacement ? "participant" : "participant-placement");
  } else {
    composition = createComposition(trial);
    showParticipantStage("participant");
  }
  if (cloud) beginCloudTrial(trial, mode, savedPlacement ? "evaluation" : "presentation");
}

function showSaveError(error) {
  experimentSaveError.textContent = error?.message ??
    "回答をこのタブに保存できませんでした。タブを閉じず、もう一度お試しください。";
  experimentSaveError.hidden = false;
}

function flushCloud() {
  const active = cloud;
  active?.flush().catch((error) => {
    if (active === cloud && !error.retryable) showSaveError(error.code ? error : undefined);
  });
}

function updateCloud(checkpoint, records) {
  try {
    cloud.update(checkpoint, records);
    experimentSaveError.hidden = true;
    if (records?.length) flushCloud();
    return true;
  } catch {
    showSaveError();
    return false;
  }
}

function beginCloudTrial(trial, mode, phase) {
  const saved = cloud.state.checkpoint.trial;
  if (saved?.key.task === mode && saved.key.trial_number === trial.trialNumber && saved.phase === phase) {
    for (const [name, value] of Object.entries(saved.values)) ratingForm.elements[name].value = String(value);
    submitRating.disabled = !ratingForm.checkValidity();
    return;
  }
  if (phase === "evaluation") {
    showSaveError(new Error("配置決定時の計測を復元できません。実験者に確認してください。"));
    return;
  }
  updateCloud({ ...cloud.state.checkpoint, trial: {
    key: { task: mode, trial_number: trial.trialNumber, stimulus_id: trial.id },
    phase, startedAt: sessionClock(), display: measureDisplay(canvas), first: {}, values: {},
  } });
}

function updateRatingBreak() {
  clearTimeout(ratingBreakTimer);
  if (workspace.dataset.stage !== "rating-break") return;

  const remaining = ratingBreakEndsAt - performance.now();
  if (remaining > 0) {
    ratingBreakTimer = setTimeout(updateRatingBreak, Math.ceil(remaining));
    return;
  }

  if (resumeRating.disabled) {
    ratingBreakMessage.textContent = "休憩時間が終了しました。準備ができたら再開してください。";
    resumeRating.disabled = false;
  }
}

function showRatingBreak(duration) {
  resumeRating.disabled = true;
  ratingBreakMessage.textContent = `${duration / 1000}秒間、画面から目を離して休憩してください。`;
  ratingBreakEndsAt = performance.now() + duration;
  showScreen("rating-break");
  if (cloud) {
    const after = participantSession.currentTask.responses.length;
    const checkpoint = cloud.state.checkpoint;
    const saved = checkpoint.rest;
    const rest = saved?.after === after ? saved : { after, startedAt: sessionClock() };
    if (!updateCloud({ ...checkpoint, rest })) return;
    ratingBreakEndsAt = performance.now() + Math.max(0, duration - (sessionClock() - rest.startedAt));
  }
  updateRatingBreak();
}

function openBaselineEditor(saved = null) {
  editingBaseline = saved;
  composition = saved ? createComposition(saved) : baselineDraft;
  showScreen("baseline");
  if (saved) {
    screenTitle.textContent = "基準構図の編集";
    instructions.textContent = "配置や名前を変更し、「上書き保存」を押してください。";
    libraryTitle.textContent = "基準構図の上書き保存";
  }
  baselineNameInput.value = saved?.name ?? baselineDraftName;
  baselineNameInput.setCustomValidity("");
  saveBaselineButton.textContent = saved ? "上書き保存" : "基準構図を保存";
  resetSetup.textContent = saved ? "保存時の配置に戻す" : "最初の状態に戻す";
  renderSetup();
}

function openHorizontalAdjustment(saved, stages) {
  horizontalBaseline = saved;
  const existing = stages[0];
  horizontalSource = existing?.trialSource ?? { layout: saved.layout, circles: saved.circles };
  savedOffsets = new Set(stages.map(({ offsetX }) => offsetX));
  composition = createHorizontalAdjustment(horizontalSource, existing?.movedCircleId);
  composition.setStep(stages.findLast(({ horizontalStep }) => horizontalStep !== undefined)?.horizontalStep);
  horizontalStep.value = composition.step;
  saveHorizontalForm.reset();
  horizontalCircle.replaceChildren(
    new Option("円を選択", ""),
    ...composition.eligible.map(({ id }) => new Option(id, id)),
  );
  updateHorizontalOffsets();
  syncHorizontalInputs();
  renderHorizontalChecks();
  showScreen("horizontal");
  canvasTitle.textContent = saved.name;
  updateLayoutView();
}

function openVariantPreview(saved) {
  composition = createComposition(saved);
  showScreen("variant-preview");
  canvasTitle.textContent = saved.name;
  if (Number.isFinite(saved.offsetX)) {
    const { offsetX } = saved;
    previewDistance.textContent = offsetX === 0
      ? "0px（移動なし）"
      : `${offsetX < 0 ? "左" : "右"}へ ${Math.abs(offsetX)}px`;
    previewDistance.hidden = false;
  }
  updateLayoutView();
}

function updateHorizontalOffsets() {
  horizontalOffset.replaceChildren(...composition.offsets.map((offset) => new Option(`${offset}px`, offset)));
}

function syncHorizontalInputs() {
  const circle = composition.activeCircle;
  horizontalFields.disabled = composition.eligible.length === 0;
  horizontalCircle.disabled = composition.locked;
  horizontalCircle.value = circle?.id ?? "";
  horizontalOffset.disabled = !circle;
  horizontalOffset.value = composition.offsetX;
  resetHorizontal.disabled = composition.offsetX === 0;
  saveHorizontalButton.disabled = !canSaveHorizontalStage();
}

function canSaveHorizontalStage() {
  return Boolean(composition.activeCircle) &&
    composition.checks.every(({ issues }) => issues.length === 0) &&
    !savedOffsets.has(composition.offsetX);
}

function renderHorizontalChecks() {
  horizontalInfo.textContent = composition.eligible.length === 0
    ? "右半分に円がありません。基準構図の編集で配置を確認してください。"
    : composition.locked
      ? `円 ${composition.activeCircle.id} に固定済み。最初に保存したときの基準配置を使います。`
      : "対象を選ぶと、全段階の重なりと新たな整列を確認できます。";
  horizontalCheckTable.hidden = composition.checks.length === 0;
  horizontalChecks.replaceChildren();
  for (const { offset, issues } of composition.checks) {
    const row = horizontalChecks.insertRow();
    row.insertCell().textContent = `${offset}px`;
    row.insertCell().textContent = issues.length
      ? issues.join("、")
      : savedOffsets.has(offset) ? "問題なし・保存済み" : "問題なし";
  }
}

function selectHorizontalCircle(id) {
  composition.selectCircle(id);
  syncHorizontalInputs();
  renderHorizontalChecks();
}

function renderSetup() {
  selectCanvasCircle(null);
  coordinates.replaceChildren();
  circleSelect.replaceChildren();
  shapeViews.clear();
  composition.shapes.forEach(createShapeView);

  for (const [name, value] of Object.entries(composition.layout)) {
    layoutSettings.elements.namedItem(name).value = value;
  }
  sizeError.hidden = true;
  sizeError.textContent = "";
  updateLayoutView();
}

function syncPositionInputs() {
  const position = shapeViews.get(circleSelect.value)?.shape.position;
  positionFields.disabled = !position;
  positionX.value = position?.x ?? "";
  positionY.value = position?.y ?? "";
}

function updateLayoutView() {
  positionGuideCircleId = null;
  const { width, height, diameter } = composition.layout;
  panels.style.setProperty("--canvas-width", `${width}px`);
  panels.style.setProperty("--canvas-ratio", width / height);
  sizeLabel.textContent = `${width} × ${height}`;
  circlePath = new Path2D();
  circlePath.arc(0, 0, diameter / 2, 0, 2 * Math.PI);
  const radius = diameter / 2;
  positionX.min = positionY.min = radius;
  positionX.max = width - radius;
  positionY.max = height - radius;
  syncPositionInputs();
  resizeCanvas();
}

function applyLayoutSize() {
  if (!layoutSettings.reportValidity()) return false;

  const { width, height, diameter } = layoutSettings.elements;
  if (!composition.resizeLayout({
    width: width.valueAsNumber,
    height: height.valueAsNumber,
    diameter: diameter.valueAsNumber,
  })) {
    sizeError.hidden = false;
    sizeError.textContent = "幅・高さ・直径には正の整数を入力し、直径は幅と高さの両方に収まる値にしてください。";
    return false;
  }

  sizeError.hidden = true;
  sizeError.textContent = "";
  stopDrag();
  canvas.removeAttribute("data-hovering");
  updateLayoutView();
  return true;
}

function formatPosition({ x, y }) {
  return `${x}, ${y}`;
}

function createShapeView(shape) {
  const option = new Option(shape.id, shape.id);
  circleSelect.add(option);
  const row = coordinates.insertRow();
  const label = document.createElement("th");
  label.scope = "row";
  label.textContent = shape.id;
  row.append(label);
  const currentCell = row.insertCell();
  currentCell.className = "current-position";

  const actionCell = row.insertCell();
  actionCell.className = "setup-control";
  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.textContent = "削除";
  removeButton.setAttribute("aria-label", `${shape.id} を削除`);
  actionCell.append(removeButton);
  removeButton.addEventListener("click", () => {
    const adjacentRow = row.nextElementSibling ?? row.previousElementSibling;
    if (removeCircle(shape.id)) {
      render();
      (adjacentRow?.querySelector("button") ?? addCircleButton).focus();
    }
  });

  shapeViews.set(shape.id, { shape, row, option, currentCell });
}

function selectCanvasCircle(id) {
  selectedCanvasCircleId = id;
  deleteSelectedCircleButton.disabled = id === null;
}

function removeCircle(id) {
  const view = shapeViews.get(id);
  if (!view || !composition.removeCircle(id)) return false;

  if (drag?.shape.id === id) stopDrag();
  canvas.removeAttribute("data-hovering");
  if (selectedCanvasCircleId === id) selectCanvasCircle(null);
  const wasSelected = view.option.selected;
  view.row.remove();
  view.option.remove();
  shapeViews.delete(id);
  if (wasSelected) syncPositionInputs();
  return true;
}

function isRightOfCenter({ position }) {
  return position.x > composition.layout.width / 2;
}

function drawAlignmentGuides(width, height) {
  if (!isEditorStage()) return;

  const circle = drag?.shape ?? shapeViews.get(positionGuideCircleId)?.shape;
  if (!circle) return;

  const { x, y } = circle.position;
  const alignedX = composition.shapes.some((other) => other !== circle && other.position.x === x);
  const alignedY = composition.shapes.some((other) => other !== circle && other.position.y === y);
  if (!alignedX && !alignedY) return;

  const unitsPerPixel = (width * window.devicePixelRatio) / canvas.width;
  context.save();
  context.strokeStyle = "#21758c";
  context.lineWidth = unitsPerPixel;
  context.setLineDash([5 * unitsPerPixel, 4 * unitsPerPixel]);
  context.beginPath();
  if (alignedX) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  if (alignedY) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();
  context.restore();
}

function render() {
  deleteRightCirclesButton.disabled = !isEditorStage() || !composition.shapes.some(isRightOfCenter);
  const count = `円 ${composition.shapes.length}個`;
  if (circleCount.textContent !== count) circleCount.textContent = count;

  const { width, height } = composition.layout;
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  context.clearRect(0, 0, width, height);
  drawAlignmentGuides(width, height);
  context.fillStyle = circleColor;

  for (const shape of composition.shapes) {
    const { x, y } = shape.position;
    context.save();
    context.translate(x, y);
    context.fill(circlePath);
    context.restore();
    if (isEditorStage()) {
      const { currentCell } = shapeViews.get(shape.id);
      const value = formatPosition(shape.position);
      if (currentCell.textContent !== value) currentCell.textContent = value;
    }
  }

  const placement = isPlacementStage();
  const selectedCircle = isHorizontalStage() || placement
    ? composition.activeCircle
    : shapeViews.get(selectedCanvasCircleId)?.shape;
  if (canDrag() && selectedCircle && (!placement || showPlacementCue)) {
    const unitsPerPixel = (width * window.devicePixelRatio) / canvas.width;
    const { x, y } = selectedCircle.position;
    context.save();
    context.translate(x, y);
    if (placement) {
      const gap = 4 * unitsPerPixel;
      const ringWidth = 3 * unitsPerPixel;
      const radius = composition.layout.diameter / 2 + gap + ringWidth / 2;
      context.strokeStyle = "#1d4ed8";
      context.lineWidth = ringWidth;
      context.beginPath();
      context.arc(0, 0, radius, 0, 2 * Math.PI);
      context.stroke();
    } else {
      context.strokeStyle = "#21758c";
      context.lineWidth = 2 * unitsPerPixel;
      context.stroke(circlePath);
    }
    context.restore();
  }
}

function resizeCanvas() {
  const { width, height } = canvas.getBoundingClientRect();
  const pixelRatio = window.devicePixelRatio;
  canvas.width = Math.max(1, Math.round(width * pixelRatio));
  canvas.height = Math.max(1, Math.round(height * pixelRatio));
  render();
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const { width, height } = composition.layout;
  return {
    x: (event.clientX - rect.left) * width / rect.width,
    y: (event.clientY - rect.top) * height / rect.height,
  };
}

function findShapeAt({ x, y }) {
  // Use path-local coordinates, independent of display size and pixel density.
  context.save();
  context.resetTransform();
  const hit = composition.shapes.findLast((shape) => {
    if (isPlacementStage() && shape !== composition.activeCircle) return false;
    const { position } = shape;
    return context.isPointInPath(circlePath, x - position.x, y - position.y);
  });
  context.restore();
  return hit;
}

function updateHover(point) {
  canvas.toggleAttribute("data-hovering", Boolean(findShapeAt(point)));
}

function moveDraggedShape(point) {
  const { shape, startPoint, startPosition } = drag;
  const gain = isPlacementStage() ? placementDragGain : 1;
  const deltaX = Math.round((point.x - startPoint.x) * gain);
  const deltaY = Math.round(point.y - startPoint.y);
  drag.moved ||= deltaX !== 0 || deltaY !== 0;
  if (isHorizontalStage() && shape !== composition.activeCircle) return;

  composition.moveShape(shape.id, {
    x: startPosition.x + deltaX,
    y: startPosition.y + deltaY,
  });
  if (isHorizontalStage()) {
    syncHorizontalInputs();
  } else if (isEditorStage() && circleSelect.value === shape.id) {
    syncPositionInputs();
  }
}

function stopDrag() {
  if (!drag) return;

  const { pointerId } = drag;
  drag = null;
  canvas.removeAttribute("data-dragging");
  if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
}

canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || drag || !canDrag()) return;

  const point = canvasPoint(event);
  const shape = findShapeAt(point);
  if (!shape) {
    if (selectedCanvasCircleId !== null) {
      selectCanvasCircle(null);
      render();
    }
    return;
  }

  canvas.setPointerCapture(event.pointerId);
  if (isPlacementStage()) showPlacementCue = false;
  positionGuideCircleId = null;
  drag = {
    shape,
    pointerId: event.pointerId,
    startPoint: point,
    startPosition: shape.position,
    moved: false,
  };
  canvas.setAttribute("data-dragging", "");
  render();
});

canvas.addEventListener("pointermove", (event) => {
  if (!canDrag()) return;

  const point = canvasPoint(event);
  if (drag?.pointerId === event.pointerId) {
    moveDraggedShape(point);
    render();
  } else if (!drag) {
    updateHover(point);
  }
});

canvas.addEventListener("pointerup", (event) => {
  if (drag?.pointerId !== event.pointerId) return;

  const point = canvasPoint(event);
  moveDraggedShape(point);
  if (isPlacementStage()) confirmPlacement.disabled = false;
  if (!drag.moved) {
    if (isHorizontalStage()) selectHorizontalCircle(drag.shape.id);
    if (isEditorStage()) selectCanvasCircle(drag.shape.id);
  }
  stopDrag();
  updateHover(point);
  render();
});

canvas.addEventListener("pointerleave", () => canvas.removeAttribute("data-hovering"));

for (const eventName of ["pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(eventName, (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    stopDrag();
    canvas.removeAttribute("data-hovering");
    render();
  });
}

addCircleButton.addEventListener("click", () => {
  const shape = composition.addCircle();
  if (!shape) return;

  createShapeView(shape);
  if (composition.shapes.length === 1) syncPositionInputs();
  render();
});

deleteSelectedCircleButton.addEventListener("click", () => {
  if (removeCircle(selectedCanvasCircleId)) render();
});

deleteRightCirclesButton.addEventListener("click", () => {
  if (!isEditorStage()) return;

  const rightCircles = composition.shapes.filter(isRightOfCenter);
  for (const { id } of rightCircles) removeCircle(id);
  render();
});

document.querySelector("#add-mirror-circle").addEventListener("click", () => {
  composition.addMirroredCircles().forEach(createShapeView);
  render();
});

centerGuide.addEventListener("change", () => {
  canvas.parentElement.toggleAttribute("data-center-guide", centerGuide.checked);
});

circleSelect.addEventListener("change", () => {
  positionGuideCircleId = null;
  syncPositionInputs();
  render();
});

positionForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!isEditorStage() || positionFields.disabled) return;

  stopDrag();
  canvas.removeAttribute("data-hovering");
  composition.moveShape(circleSelect.value, {
    x: positionX.valueAsNumber,
    y: positionY.valueAsNumber,
  });
  positionGuideCircleId = circleSelect.value;
  syncPositionInputs();
  render();
});

horizontalCircle.addEventListener("change", () => {
  stopDrag();
  canvas.removeAttribute("data-hovering");
  selectHorizontalCircle(horizontalCircle.value);
  render();
});

resetHorizontal.addEventListener("click", () => {
  stopDrag();
  composition.setOffset(0);
  syncHorizontalInputs();
  render();
});

horizontalForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!isHorizontalStage() || horizontalFields.disabled) return;

  stopDrag();
  composition.setStep(horizontalStep.valueAsNumber);
  updateHorizontalOffsets();
  syncHorizontalInputs();
  renderHorizontalChecks();
  render();
});

horizontalOffset.addEventListener("change", () => {
  stopDrag();
  composition.setOffset(Number(horizontalOffset.value));
  syncHorizontalInputs();
  render();
});

layoutSettings.addEventListener("submit", (event) => {
  event.preventDefault();
  applyLayoutSize();
});

resetSetup.addEventListener("click", () => {
  stopDrag();
  canvas.removeAttribute("data-hovering");
  composition = createComposition(editingBaseline);
  if (!editingBaseline) baselineDraft = composition;
  renderSetup();
});

document.querySelector("#open-preparation").addEventListener("click", () => {
  showScreen("library");
});

openBaseline.addEventListener("click", () => openBaselineEditor());

backToMenu.addEventListener("click", () => {
  if (isInvitedParticipant) return;
  stopDrag();
  cloud?.stop();
  cloud = undefined;
  if (invitation) sessionStorage.removeItem(resumeInviteKey);
  canvas.removeAttribute("data-hovering");
  if (isEditorStage() && !editingBaseline) baselineDraftName = baselineNameInput.value;
  showScreen(entryReturnStages.has(workspace.dataset.stage) ? "menu" : "library");
});

function openParticipantStart(entry) {
  participantEntry = entry;
  if (entry === "full" && invitation) sessionStorage.setItem(resumeInviteKey, "1");
  participantStartForm.reset();
  participantStartError.hidden = true;
  const title = isInvitedParticipant ? "実験参加" : entry === "full" ? "一連の実験" :
    entry === "placement" ? screens["participant-placement"].title : screens["participant-start"].title;
  showScreen("participant-start", { title, instructions: "" });
}

startFullExperiment.addEventListener("click", () => openParticipantStart("full"));
startExperiment.addEventListener("click", () => openParticipantStart("rating"));
startPlacementTask.addEventListener("click", () => openParticipantStart("placement"));

function syncPostSurveyFields() {
  const fields = postSurveyForm.elements;
  criteriaChangeDetails.hidden = fields.criteriaChanged.value !== "yes";
  fields.criteriaChangeDetails.disabled = criteriaChangeDetails.hidden;
  fields.age.disabled = fields.ageDeclined.checked;
}

function openPostSurvey(session = null) {
  postSurveySession = session;
  postSurveyForm.reset();
  postSurveyForm.noValidate = Boolean(cloud?.progress.survey_saved);
  syncPostSurveyFields();
  showScreen("post-survey", session ? undefined : {
    ...screens["post-survey"],
    instructions: "個別確認用の回答は実験データに記録しません。",
  });
}

previewPostSurvey.addEventListener("click", () => openPostSurvey());
postSurveyForm.addEventListener("change", syncPostSurveyFields);
postSurveyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (workspace.dataset.stage !== "post-survey" ||
    (!cloud?.progress.survey_saved && !postSurveyForm.checkValidity())) return;
  if (cloud) {
    if (!cloud.progress.survey_saved && !updateCloud(cloud.state.checkpoint, [
      { kind: "survey", payload: surveyPayload(new FormData(postSurveyForm)) },
    ])) return;
    postSurveyForm.noValidate = true;
    await finishCloudExperiment();
    return;
  }

  if (postSurveySession) {
    const data = new FormData(postSurveyForm);
    const response = Object.fromEntries(data);
    for (const key of ["fatigue", "breakLength", "movementEase"]) response[key] = Number(data.get(key));
    response.ageDeclined = data.has("ageDeclined");
    response.age = response.ageDeclined ? null : Number(data.get("age"));
    if (!postSurveySession.recordPostSurvey(response)) return;
    postSurveySession = null;
  }

  showScreen("complete", { ...screens.complete, title: "実験終了" });
});

async function finishCloudExperiment() {
  if (finishingCloud) return;
  finishingCloud = true;
  const button = postSurveyForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await cloud.finish();
    cloud.stop();
    cloud = undefined;
    postSurveySession = null;
    showInvitedCompletion();
  } catch {
    showSaveError(new Error("保存の確認が完了していません。接続を確認し、もう一度「回答を終了する」を押してください。"));
  } finally {
    finishingCloud = false;
    button.disabled = false;
  }
}

function showInvitedCompletion() {
  invitation = undefined;
  sessionStorage.setItem(resumeInviteKey, "completed");
  showScreen("complete", { ...screens.complete, title: "実験終了" });
}

showPlacementTarget.addEventListener("click", () => {
  if (!isPlacementStage() || drag) return;
  showPlacementCue = true;
  render();
});

resetPlacement.addEventListener("click", () => {
  if (!isPlacementStage()) return;
  stopDrag();
  canvas.removeAttribute("data-hovering");
  composition.reset();
  render();
});

confirmPlacement.addEventListener("click", () => {
  if (!isPlacementStage() || confirmPlacement.disabled) return;
  stopDrag();
  canvas.removeAttribute("data-hovering");
  if (cloud) {
    const checkpoint = cloud.state.checkpoint;
    const activeTrial = participantSession.currentTask.trials[participantSession.currentTask.responses.length];
    const trial = checkpoint.trial;
    if (trial?.key.trial_number !== activeTrial.trialNumber || trial.phase !== "presentation" ||
      trial.key.task !== "placement") {
      beginCloudTrial(activeTrial, "placement", "presentation");
      return;
    }
    const { id, position } = composition.activeCircle;
    const initial = activeTrial.circles.find((circle) => circle.id === id);
    const decidedAt = sessionClock();
    showParticipantStage("participant");
    const saved = updateCloud({ ...checkpoint, trial: {
      ...trial, phase: "evaluation", startedAt: decidedAt, display: measureDisplay(canvas),
    } }, [
      { kind: "display", payload: { ...trial.key, ...trial.display, phase: trial.phase } },
      { kind: "placement", payload: {
        ...trial.key, selected_offset_x_px: Math.round(position.x - initial.x),
        decision_elapsed_ms: Math.round(Math.max(0, decidedAt - trial.startedAt)),
      } },
    ]);
    if (!saved) {
      showParticipantStage("participant-placement");
      showSaveError();
      return;
    }
    composition.lock();
    return;
  }
  composition.lock();
  showParticipantStage("participant");
});

class ExperimentStartError extends Error {}

function prepareParticipantTrials(mode) {
  if (mode === "placement") {
    const baselines = getPlacementTrials();
    if (baselines.length !== placementTrialCount) {
      throw new ExperimentStartError("配置操作課題には、移動後の構図を保存した基準構図が5種類必要です。実験準備を確認してください。");
    }
    const trials = randomizeCompositions(baselines).map((baseline) => ({
      ...baseline,
      adjustment: createPlacementAdjustment(baseline),
    }));
    if (trials.some(({ adjustment }) => !adjustment)) {
      throw new ExperimentStartError("左右対称の配置、移動対象、右への移動範囲を実験準備で確認してください。");
    }
    return trials;
  }

  const registered = getRegisteredCompositions();
  const useRatingBlocks = registered.length === fullExperimentRatingCount;
  const trials = useRatingBlocks ? randomizeRatingBlocks(registered) : randomizeCompositions(registered);
  if (useRatingBlocks && !trials) {
    throw new ExperimentStartError("20枚の評価では、5種類の基準構図それぞれについて、0・35・70・105pxの刺激を1枚ずつ登録してください。");
  }
  if (!trials) {
    throw new ExperimentStartError("同じ基準構図が連続しない提示順を作れません。実験準備で登録内容を確認してください。");
  }
  if (!trials.length) throw new ExperimentStartError("実験に登録された構図がありません。");
  return trials;
}

function prepareParticipantTasks(entry) {
  if (entry !== "full") return [{ mode: entry, trials: prepareParticipantTrials(entry) }];

  const ratingTrials = prepareParticipantTrials("rating");
  if (ratingTrials.length !== fullExperimentRatingCount) {
    throw new ExperimentStartError(`一連の実験を始めるには、構図評価用の刺激を${fullExperimentRatingCount}件登録してください。`);
  }
  return [
    { mode: "rating", trials: ratingTrials },
    { mode: "placement", trials: prepareParticipantTrials("placement") },
  ];
}

function continueCloudExperiment(participantId) {
  const tasks = ["rating", "placement"].map((mode) => ({
    mode,
    trials: cloud.state.trials.filter(({ task }) => task === mode).map((trial) => ({
      id: trial.stimulus_id,
      trialNumber: trial.trial_number,
      layout: trial.layout,
      circles: trial.circles,
      movedCircleId: trial.placement_circle_id,
    })),
  }));
  if (tasks[0].trials.length !== fullExperimentRatingCount ||
    tasks[1].trials.length !== placementTrialCount ||
    cloud.state.trials.some(({ color }) => color !== circleColor) ||
    tasks[1].trials.some((trial) => !createPlacementAdjustment(trial))) {
    throw new ExperimentStartError("実験の構図を読み込めませんでした。実験者に確認してください。");
  }
  participantSession = createExperimentSession(participantId, tasks);
  const progress = cloud.progress;
  for (const task of participantSession.tasks) {
    for (const trial of task.trials) {
      if (!progress.responses.some(({ task: mode, trial_number }) => mode === task.mode && trial_number === trial.trialNumber)) break;
      task.responses.push({ stimulusId: trial.id });
    }
  }
  if (progress.survey_saved) {
    openPostSurvey(participantSession);
    void finishCloudExperiment();
    return;
  }
  const answered = participantSession.currentTask.responses.length;
  if (answered === fullExperimentRatingCount && progress.breaks.includes(answered)) {
    participantSession.advanceTask();
  } else if ((ratingBreakCheckpoints.has(answered) || answered === fullExperimentRatingCount) && !progress.breaks.includes(answered)) {
    showRatingBreak(answered === fullExperimentRatingCount ? taskBreakDuration : ratingBreakDuration);
    return;
  }
  const task = participantSession.currentTask;
  const started = cloud.state.checkpoint.started ?? [];
  if (task.responses.length || started.includes(task.mode)) showTrial();
  else showTaskInstructions();
}

participantStartForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const participantId = participantIdInput.value.trim();
  if (!participantId) {
    participantStartError.textContent = "参加者IDを入力してください。";
    participantStartError.hidden = false;
    return;
  }

  const button = participantStartForm.querySelector('button[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  try {
    if (participantEntry === "full" && invitationError) {
      throw new ExperimentStartError("招待リンクを確認し、新しいタブで開き直してください。");
    }
    if (participantEntry === "full" && invitation) {
      if (!experimentEndpoint) throw new ExperimentStartError("実験の接続先が設定されていません。実験者に確認してください。");
      const connected = await openCloudExperiment({
        endpoint: experimentEndpoint, token: invitation, participantCode: participantId, storage: sessionStorage,
      });
      if (workspace.dataset.stage !== "participant-start" || participantEntry !== "full") {
        connected.stop?.();
        return;
      }
      if (connected.completed) {
        showInvitedCompletion();
        return;
      }
      cloud = connected;
      continueCloudExperiment(participantId);
      flushCloud();
      return;
    }
    participantSession = createExperimentSession(participantId, prepareParticipantTasks(participantEntry));
    showTaskInstructions();
  } catch (error) {
    cloud?.stop();
    cloud = undefined;
    participantStartError.textContent = error instanceof ExperimentStartError || error?.retryable !== undefined
      ? error.message : "実験を開始できませんでした。";
    participantStartError.hidden = false;
  } finally {
    button.disabled = false;
  }
});

beginTask.addEventListener("click", () => {
  if (workspace.dataset.stage !== "task-instructions") return;
  if (cloud) {
    const checkpoint = cloud.state.checkpoint;
    const started = [...new Set([...(checkpoint.started ?? []), participantSession.currentTask.mode])];
    if (!updateCloud({ ...checkpoint, started })) return;
  }
  showTrial();
});

function renderRatingOptions(form, scaleLength) {
  for (const options of form.querySelectorAll("[data-question]")) {
    for (let score = 1; score <= scaleLength; score += 1) {
      const label = document.createElement("label");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = options.dataset.question;
      radio.value = score;
      radio.required = true;
      const number = document.createElement("span");
      number.textContent = score;
      label.append(radio, number);
      options.append(label);
    }
  }
}

renderRatingOptions(ratingForm, 7);
renderRatingOptions(postSurveyForm, 5);

ratingForm.addEventListener("change", (event) => {
  if (cloud) {
    const checkpoint = cloud.state.checkpoint;
    const trial = checkpoint.trial;
    const { name, value, checked } = event.target;
    if (!trial || !checked) return;
    const elapsed = Math.round(Math.max(0, sessionClock() - trial.startedAt));
    if (!updateCloud({ ...checkpoint, trial: {
      ...trial, first: { ...trial.first, [name]: trial.first[name] ?? elapsed },
      values: { ...trial.values, [name]: Number(value) },
    } })) {
      submitRating.disabled = true;
      return;
    }
  }
  submitRating.disabled = !ratingForm.checkValidity();
});

ratingForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (workspace.dataset.stage !== "participant" || !ratingForm.checkValidity()) return;

  const ratings = Object.fromEntries(Array.from(new FormData(ratingForm), ([item, score]) => [item, Number(score)]));
  if (cloud) {
    const checkpoint = cloud.state.checkpoint;
    const trial = checkpoint.trial;
    const answered = participantSession.currentTask.responses.length;
    if (!trial || trial.key.trial_number !== answered + 1 || Object.keys(ratings).some(
      (question) => trial.first[question] === undefined || trial.values[question] !== ratings[question]
    )) {
      showSaveError(new Error("回答時刻を保存できませんでした。選択肢を選び直してください。"));
      return;
    }
    const submitMs = Math.max(...Object.values(trial.first), Math.round(sessionClock() - trial.startedAt));
    if (!updateCloud({ ...checkpoint, trial: null }, [
      { kind: "display", payload: { ...trial.key, ...trial.display, phase: trial.phase } },
      { kind: "response", payload: {
        ...trial.key, ...ratings, submit_ms: submitMs,
        appeal_first_ms: trial.first.appeal, discomfort_first_ms: trial.first.discomfort,
        regularity_first_ms: trial.first.regularity,
      } },
    ])) return;
  }
  participantSession.recordResponse(ratings);
  const { mode, trials, responses } = participantSession.currentTask;
  if (mode === "rating" && responses.length < trials.length && ratingBreakCheckpoints.has(responses.length)) {
    showRatingBreak(ratingBreakDuration);
  } else {
    showTrial();
  }
});

resumeRating.addEventListener("click", () => {
  if (workspace.dataset.stage !== "rating-break" || performance.now() < ratingBreakEndsAt) return;
  clearTimeout(ratingBreakTimer);
  if (cloud) {
    const checkpoint = cloud.state.checkpoint;
    const rest = checkpoint.rest;
    if (!rest) return;
    const duration = rest.after === fullExperimentRatingCount ? taskBreakDuration : ratingBreakDuration;
    if (!updateCloud({ ...checkpoint, rest: null }, [
      { kind: "break", payload: {
        after_rating_trial: rest.after,
        elapsed_ms: Math.max(duration, Math.round(sessionClock() - rest.startedAt)),
      } },
    ])) return;
  }
  if (participantSession.advanceTask()) {
    showTaskInstructions();
  } else {
    showTrial();
  }
});

document.addEventListener("visibilitychange", updateRatingBreak);

function getCompositionForSave(saveForm) {
  let details;
  if (saveForm === saveHorizontalForm) {
    if (!isHorizontalStage() || !canSaveHorizontalStage()) return;

    details = {
      kind: "variant",
      baselineId: horizontalBaseline.id,
      baselineName: horizontalBaseline.name,
      movedCircleId: composition.activeCircle.id,
      offsetX: composition.offsetX,
      horizontalStep: composition.step,
      trialSource: horizontalSource,
    };
  } else {
    if (!isEditorStage()) return;
    if (!applyLayoutSize()) {
      layoutSettings.scrollIntoView({ block: "nearest" });
      return;
    }
    details = {
      id: editingBaseline?.id,
      kind: "baseline",
      nextCircleNumber: composition.nextCircleNumber,
    };
  }

  return {
    ...details,
    layout: { ...composition.layout },
    circles: composition.shapes.map(({ id, position }) => ({ id, ...position })),
  };
}

setupCompositionLibrary({
  getComposition: getCompositionForSave,
  openComposition: openHorizontalAdjustment,
  editComposition: openBaselineEditor,
  previewComposition: openVariantPreview,
  onSaved(saved) {
    if (editingBaseline?.id === saved.id) editingBaseline = saved;
    if (isHorizontalStage() && saved.trialSource) {
      savedOffsets.add(saved.offsetX);
      composition.lock();
      syncHorizontalInputs();
      renderHorizontalChecks();
    }
  },
});

renderSetup();
new ResizeObserver(resizeCanvas).observe(canvas);
window.addEventListener("resize", resizeCanvas);
window.addEventListener("online", flushCloud);

try {
  const openedFromInvite = new URLSearchParams(window.location.hash.slice(1)).has("invite");
  const resumeStatus = sessionStorage.getItem(resumeInviteKey);
  isInvitedParticipant = openedFromInvite || Boolean(resumeStatus);
  if (openedFromInvite) sessionStorage.setItem(resumeInviteKey, "1");
  invitation = loadInvitation(window.location, window.history, sessionStorage);
  if (isInvitedParticipant && !openedFromInvite && resumeStatus === "completed" && !invitation) {
    showInvitedCompletion();
  } else if (isInvitedParticipant) {
    if (!invitation) throw new ExperimentStartError("招待リンクを確認してください。");
    openParticipantStart("full");
    const previous = previousParticipantCode(sessionStorage);
    if (previous) {
      participantIdInput.value = previous;
      participantStartForm.requestSubmit();
    }
  }
} catch {
  invitationError = true;
  isInvitedParticipant = true;
  openParticipantStart("full");
  participantStartError.textContent = "招待リンクを確認し、新しいタブで開き直してください。";
  participantStartError.hidden = false;
}
