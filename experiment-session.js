import { randomizeRatingBlocks as orderRatingBlocks } from "./supabase/functions/experiment/rating-order.js?v=1";

function groupByBaseline(compositions) {
  const groups = new Map();
  for (const composition of compositions) {
    const id = composition.baselineId ?? composition.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(composition);
  }
  return groups;
}

function canArrange(groups, remaining, previous) {
  for (const [id, items] of groups) {
    const limit = id === previous ? Math.floor(remaining / 2) : Math.ceil(remaining / 2);
    if (items.length > limit) return false;
  }
  return true;
}

export function canArrangeCompositions(compositions) {
  return canArrange(groupByBaseline(compositions), compositions.length);
}

export function randomizeCompositions(compositions, previous) {
  const groups = groupByBaseline(compositions);
  if (!canArrange(groups, compositions.length, previous)) return null;

  const ordered = [];
  while (ordered.length < compositions.length) {
    const remaining = compositions.length - ordered.length - 1;
    const candidates = [];
    for (const [id, items] of groups) {
      if (id === previous || !items.length) continue;

      const last = items.pop();
      if (canArrange(groups, remaining, id)) candidates.push(id);
      items.push(last);
    }
    const id = candidates[Math.floor(Math.random() * candidates.length)];
    const items = groups.get(id);
    const index = Math.floor(Math.random() * items.length);
    ordered.push(items.splice(index, 1)[0]);
    previous = id;
  }
  return ordered;
}

export function randomizeRatingBlocks(compositions) {
  return orderRatingBlocks(
    compositions,
    ({ baselineId, id }) => baselineId ?? id,
    ({ baselineId, offsetX }) => offsetX ?? (baselineId == null ? 0 : undefined),
  );
}

export function createExperimentSession(participantId, sequence) {
  const tasks = sequence.map((task) => ({ ...task, responses: [] }));
  let taskIndex = 0;
  let postSurveyResponse = null;

  return {
    participantId,
    tasks,
    get currentTask() {
      return tasks[taskIndex];
    },
    get hasNextTask() {
      return taskIndex + 1 < tasks.length;
    },
    get postSurveyResponse() {
      return postSurveyResponse;
    },
    recordResponse(ratings) {
      const task = tasks[taskIndex];
      const trial = task.trials[task.responses.length];
      if (!trial) return;

      const response = {
        stimulusId: trial.id,
        baselineId: trial.baselineId ?? trial.id,
        ratings: { ...ratings },
      };
      if (task.mode === "placement") {
        const { id, position } = trial.adjustment.activeCircle;
        const initial = trial.circles.find((circle) => circle.id === id);
        response.placement = { circleId: id, ...position, offsetX: position.x - initial.x };
      }
      task.responses.push(response);
    },
    recordPostSurvey(response) {
      if (tasks.length < 2 || postSurveyResponse || tasks.some(({ responses, trials }) => responses.length !== trials.length)) {
        return false;
      }
      postSurveyResponse = { ...response };
      return true;
    },
    advanceTask() {
      const task = tasks[taskIndex];
      if (!this.hasNextTask || task.responses.length !== task.trials.length) return false;
      taskIndex += 1;
      return true;
    },
  };
}

