export const circleColor = "#283342";

const defaultLayout = Object.freeze({ width: 800, height: 540, diameter: 50 });

const defaultPositions = [
  { id: "a", x: 246, y: 173 },
  { id: "b", x: 106, y: 100 },
  { id: "c", x: 336, y: 113 },
  { id: "d", x: 151, y: 267 },
  { id: "e", x: 309, y: 350 },
  { id: "f", x: 74, y: 433 },
];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function fitPosition({ x, y }, { width, height, diameter }) {
  const radius = diameter / 2;
  return {
    x: clamp(x, radius, width - radius),
    y: clamp(y, radius, height - radius),
  };
}

function circleName(number) {
  let name = "";
  while (number > 0) {
    number -= 1;
    name = String.fromCharCode(97 + number % 26) + name;
    number = Math.floor(number / 26);
  }
  return name;
}

function circleNumber(name) {
  let number = 0;
  for (const letter of name) {
    number = number * 26 + letter.charCodeAt(0) - 96;
  }
  return number;
}

function findPlacement(shapes, { width, height, diameter }) {
  const radius = diameter / 2;
  const diameterSquared = diameter ** 2;
  // Keep the placement search finite even for tiny circles on a large canvas.
  const stepX = Math.max(radius, Math.ceil(width / 24));
  const stepY = Math.max(radius, Math.ceil(height / 24));
  let bestPosition;
  let bestDistance = -1;

  for (let y = radius; y <= height - radius; y += stepY) {
    for (let x = radius; x <= width - radius; x += stepX) {
      const nearestDistance = shapes.reduce((distance, { position }) =>
        Math.min(distance, (position.x - x) ** 2 + (position.y - y) ** 2),
      Infinity);
      if (nearestDistance >= diameterSquared) return { x, y };
      if (nearestDistance > bestDistance) {
        bestPosition = { x, y };
        bestDistance = nearestDistance;
      }
    }
  }

  return bestPosition;
}

export function createComposition(saved) {
  let layout = saved ? Object.freeze({ ...saved.layout }) : defaultLayout;
  const shapes = (saved?.circles ?? defaultPositions).map(({ id, x, y }) => ({
    id,
    initialPosition: null,
    position: { x, y },
  }));
  const shapesById = new Map(shapes.map((shape) => [shape.id, shape]));
  let nextCircleNumber = shapes.reduce(
    (next, { id }) => Math.max(next, circleNumber(id) + 1),
    saved?.nextCircleNumber ?? 1,
  );
  let initialLayoutConfirmed = false;

  function addCircle(position) {
    if (initialLayoutConfirmed) return;

    const shape = {
      id: circleName(nextCircleNumber),
      initialPosition: null,
      position: fitPosition(position ?? findPlacement(shapes, layout), layout),
    };
    nextCircleNumber += 1;
    shapes.push(shape);
    shapesById.set(shape.id, shape);
    return shape;
  }

  return {
    shapes,
    get layout() {
      return layout;
    },
    get nextCircleNumber() {
      return nextCircleNumber;
    },
    resizeLayout({ width, height, diameter }) {
      if (initialLayoutConfirmed) return false;
      if (![width, height, diameter].every((value) => Number.isSafeInteger(value) && value > 0)) return false;
      if (diameter > Math.min(width, height)) return false;

      layout = Object.freeze({ width, height, diameter });
      for (const shape of shapes) {
        shape.position = fitPosition(shape.position, layout);
      }
      return true;
    },
    addCircle,
    addMirroredCircles() {
      if (initialLayoutConfirmed) return [];

      const original = [...shapes];
      const unpaired = new Set(original);
      const added = [];
      for (const circle of original) {
        if (!unpaired.delete(circle)) continue;

        const { x, y } = circle.position;
        const mirrorX = layout.width - x;
        if (x === mirrorX) continue;

        // Either subtraction can recover an exact match for fractional coordinates.
        const match = original.find((other) => unpaired.has(other) &&
          other.position.y === y &&
          (other.position.x === mirrorX || layout.width - other.position.x === x));
        if (match) {
          unpaired.delete(match);
        } else {
          added.push(addCircle({ x: mirrorX, y }));
        }
      }
      return added;
    },
    removeCircle(id) {
      if (initialLayoutConfirmed || !shapesById.has(id)) return false;

      shapes.splice(shapes.indexOf(shapesById.get(id)), 1);
      shapesById.delete(id);
      return true;
    },
    moveShape(id, { x, y }) {
      const shape = shapesById.get(id);
      if (!shape || !Number.isFinite(x) || !Number.isFinite(y)) return;

      shape.position = fitPosition({ x, y }, layout);
    },
    confirmInitialLayout() {
      if (initialLayoutConfirmed) return;

      for (const shape of shapes) {
        shape.initialPosition = { ...shape.position };
      }
      initialLayoutConfirmed = true;
    },
    reopenSetup() {
      if (!initialLayoutConfirmed) return;

      for (const shape of shapes) {
        shape.position = { ...shape.initialPosition };
        shape.initialPosition = null;
      }
      initialLayoutConfirmed = false;
    },
  };
}

export function createPlacementAdjustment(saved) {
  const { layout, shapes, moveShape } = createComposition(saved);
  const activeCircle = shapes.find(({ id }) => id === saved.movedCircleId);
  const initial = activeCircle?.position;
  const maxOffset = 105;
  if (!initial || initial.x <= layout.width / 2 || initial.x + maxOffset + layout.diameter / 2 > layout.width) {
    return null;
  }

  const symmetric = shapes.every(({ position: { x, y } }) => shapes.some(({ position }) =>
    position.y === y && (position.x === layout.width - x || layout.width - position.x === x),
  ));
  if (!symmetric) return null;

  let locked = false;
  return {
    layout,
    shapes,
    activeCircle,
    moveShape(id, { x }) {
      if (locked || id !== activeCircle.id || !Number.isFinite(x)) return;
      const offset = clamp(Math.round(x - initial.x), 0, maxOffset);
      moveShape(id, { x: initial.x + offset, y: initial.y });
    },
    reset() {
      if (!locked) moveShape(activeCircle.id, initial);
    },
    lock() {
      locked = true;
    },
  };
}

const defaultHorizontalStep = 35;
export const maxHorizontalStep = Math.floor(Number.MAX_SAFE_INTEGER / 3);

function offsetsForStep(step) {
  return [0, step, step * 2, step * 3];
}

function checkStage({ circles, layout }, circleId, offset) {
  const { width, diameter } = layout;
  const target = circles.find(({ id }) => id === circleId);
  const x = target.x + offset;
  const issues = [];
  if (x + diameter / 2 > width) issues.push(`${circleId} がキャンバスの枠外`);

  for (let i = 0; i < circles.length; i += 1) {
    const first = circles[i];
    const firstX = first.id === circleId ? x : first.x;
    for (const second of circles.slice(i + 1)) {
      const secondX = second.id === circleId ? x : second.x;
      const pair = `${first.id}・${second.id}`;
      if (Math.hypot(firstX - secondX, first.y - second.y) < diameter) {
        issues.push(`${pair} が重なる`);
      }
      if (first.x !== second.x && firstX === secondX) {
        issues.push(`${pair} のX座標が新たに一致`);
      }
    }
  }
  return { offset, issues };
}

export function createHorizontalAdjustment(saved, lockedCircleId) {
  const layout = { ...saved.layout };
  const shapes = saved.circles.map(({ id, x, y }) => ({ id, position: { x, y } }));
  const eligible = shapes.filter(({ position }) => position.x > layout.width / 2);
  let activeCircle;
  let initialX;
  let offsetX = 0;
  let step = defaultHorizontalStep;
  let offsets = offsetsForStep(step);
  let checks = [];
  let locked = false;

  function setOffset(offset) {
    if (!activeCircle || !offsets.includes(offset)) return;
    offsetX = offset;
    activeCircle.position = { x: initialX + offset, y: activeCircle.position.y };
  }

  function refreshChecks() {
    checks = activeCircle ? offsets.map((offset) => checkStage(saved, activeCircle.id, offset)) : [];
  }

  function setStep(nextStep) {
    if (!Number.isSafeInteger(nextStep) || nextStep < 1 || nextStep > maxHorizontalStep || nextStep === step) return;
    step = nextStep;
    offsets = offsetsForStep(step);
    setOffset(0);
    refreshChecks();
  }

  function selectCircle(id) {
    const circle = eligible.find((shape) => shape.id === id);
    if (locked || (id && !circle) || circle === activeCircle) return;
    setOffset(0);
    activeCircle = circle;
    initialX = circle?.position.x;
    refreshChecks();
  }

  if (lockedCircleId) {
    selectCircle(lockedCircleId);
    locked = Boolean(activeCircle);
  }
  return {
    layout,
    shapes,
    eligible,
    get activeCircle() {
      return activeCircle;
    },
    get offsetX() {
      return offsetX;
    },
    get step() {
      return step;
    },
    get offsets() {
      return offsets;
    },
    get checks() {
      return checks;
    },
    get locked() {
      return locked;
    },
    lock() {
      locked = Boolean(activeCircle);
    },
    setOffset,
    setStep,
    selectCircle,
    moveShape(id, { x }) {
      if (activeCircle?.id !== id || !Number.isFinite(x)) return;
      const distance = x - initialX;
      const nearest = offsets.reduce((best, offset) =>
        Math.abs(offset - distance) < Math.abs(best - distance) ? offset : best);
      setOffset(nearest);
    },
  };
}
