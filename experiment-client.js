const inviteKey = "composition-app.invite";
const runKey = "composition-app.cloud-run";
const invitePattern = /^[A-Za-z0-9_-]{43,128}$/;

export function loadInvitation(location, history, storage) {
  const fragment = new URLSearchParams(location.hash.slice(1));
  if (fragment.has("invite")) {
    const token = fragment.get("invite");
    history.replaceState(null, "", location.pathname + location.search);
    if (!invitePattern.test(token ?? "")) throw new Error("招待リンクを確認してください。");
    if (storage.getItem(inviteKey) !== token) {
      if (storage.getItem(runKey)) throw new Error("別の実験を開くには、新しいタブで招待リンクを開いてください。");
      storage.setItem(inviteKey, token);
    }
    return token;
  }
  return storage.getItem(inviteKey);
}

export function previousParticipantCode(storage) {
  return JSON.parse(storage.getItem(runKey) ?? "null")?.participantCode;
}

function endpointUrl(value) {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.hash || url.search ||
    (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
    throw new Error("実験の接続先を確認してください。");
  }
  return url.href;
}

class ExperimentApiError extends Error {
  constructor(status, code) {
    super(status === 401 ? "招待リンク、有効期限、参加者IDを確認してください。" :
      code === "conflicting_record" ? "すでに別の内容が保存されています。実験者に確認してください。" :
      "サーバーに保存できませんでした。接続を確認して、もう一度お試しください。");
    this.retryable = status === 0 || status === 429 || status >= 500;
    this.code = code;
  }
}

// Keep the same payload until the server acknowledges it. A network timeout may follow a committed write.
export async function openCloudExperiment({ endpoint, token, participantCode, storage, fetchRequest = fetch }) {
  const url = endpointUrl(endpoint);
  async function request(body) {
    let response;
    try {
      response = await fetchRequest(url, {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
      });
    } catch {
      throw new ExperimentApiError(0);
    }
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new ExperimentApiError(response.ok ? 0 : response.status, result?.error);
    return result;
  }

  const saved = JSON.parse(storage.getItem(runKey) ?? "null");
  const cached = saved?.endpoint === url && saved.participantCode === participantCode ? saved : null;
  let remote = null;
  try {
    remote = await request({ action: "start", participant_code: participantCode });
  } catch (error) {
    if (!error.retryable || !cached) throw error;
  }
  if (remote && cached && remote.run_id !== cached.runId) {
    throw new Error("保存中の実施IDと一致しません。実験者に確認してください。");
  }
  if (remote?.status === "completed") {
    storage.removeItem(runKey);
    storage.removeItem(inviteKey);
    return { completed: true };
  }
  let state = {
    endpoint: url,
    participantCode,
    runId: remote?.run_id ?? cached.runId,
    trials: remote?.trials ?? cached.trials,
    progress: remote?.progress ?? cached.progress,
    pending: cached?.pending ?? [],
    checkpoint: cached?.checkpoint ?? {},
  };

  function persist(next) {
    storage.setItem(runKey, JSON.stringify(next));
    state = next;
  }
  persist(state);

  let flushing;
  let retryTimer;
  let retryDelay = 1000;
  let stopped = false;
  function flush() {
    clearTimeout(retryTimer);
    if (flushing) return flushing;
    flushing = (async () => {
      while (!stopped && state.pending.length) {
        const [record] = state.pending;
        const result = await request({ action: "save", run_id: state.runId, ...record });
        if (!["saved", "already_saved"].includes(result.status)) throw new ExperimentApiError(0);
        persist({ ...state, pending: state.pending.slice(1), progress: mergeProgress(state.progress, [record]) });
      }
      retryDelay = 1000;
    })().catch((error) => {
      if (!stopped && error.retryable) {
        retryTimer = setTimeout(() => flush().catch(() => {}), retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30000);
      }
      throw error;
    }).finally(() => { flushing = null; });
    return flushing;
  }

  return {
    get state() { return state; },
    get progress() { return mergeProgress(state.progress, state.pending); },
    update(checkpoint, records = []) {
      persist({ ...state, checkpoint, pending: [...state.pending, ...records] });
    },
    flush,
    stop() {
      stopped = true;
      clearTimeout(retryTimer);
    },
    async finish() {
      await flush();
      const result = await request({ action: "save", run_id: state.runId, kind: "finish", payload: {} });
      if (result.status !== "completed") throw new ExperimentApiError(0);
      storage.removeItem(runKey);
      storage.removeItem(inviteKey);
    },
  };
}

function mergeProgress(progress, records) {
  const next = structuredClone(progress);
  const match = (a, b) => a.task === b.task && a.trial_number === b.trial_number;
  for (const { kind, payload } of records) {
    if (kind === "response" && !next.responses.some((item) => match(item, payload))) {
      next.responses.push({ task: payload.task, trial_number: payload.trial_number });
    }
    if (kind === "display" && !next.display.some((item) => match(item, payload) && item.phase === payload.phase)) {
      next.display.push({ task: payload.task, trial_number: payload.trial_number, phase: payload.phase });
    }
    if (kind === "placement" && !next.placements.some((item) => match(item, payload))) {
      next.placements.push({ trial_number: payload.trial_number, task: payload.task,
        selected_offset_x_px: payload.selected_offset_x_px });
    }
    if (kind === "break" && !next.breaks.includes(payload.after_rating_trial)) next.breaks.push(payload.after_rating_trial);
    if (kind === "survey") next.survey_saved = true;
  }
  return next;
}

export const sessionClock = () => performance.timeOrigin + performance.now();

export function measureDisplay(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  return {
    screen_width_css_px: screen.width, screen_height_css_px: screen.height,
    viewport_width_css_px: innerWidth, viewport_height_css_px: innerHeight,
    stimulus_width_css_px: width, stimulus_height_css_px: height,
    device_pixel_ratio: devicePixelRatio,
    // Browser-chrome fullscreen (e.g. F11) is not reliably exposed by the Fullscreen API.
    fullscreen_state: document.fullscreenElement ? "fullscreen" : "unknown",
  };
}

export function surveyPayload(data) {
  const optional = (name) => data.get(name) || null;
  const declined = data.has("ageDeclined");
  return {
    appealing_compositions: optional("appealingCompositions"),
    discomforting_compositions: optional("discomfortingCompositions"),
    perceived_rules: optional("perceivedRules"),
    placement_criteria: optional("placementCriteria"),
    criteria_changed: data.get("criteriaChanged"),
    criteria_change_details: data.get("criteriaChanged") === "yes" ? optional("criteriaChangeDetails") : null,
    fatigue: Number(data.get("fatigue")),
    break_length: Number(data.get("breakLength")),
    movement_ease: Number(data.get("movementEase")),
    clarity_feedback: optional("clarityFeedback"),
    age: declined ? null : Number(data.get("age")),
    age_declined: declined,
    art_experience: data.get("artExperience"),
  };
}
