const ratingOffsets = [0, 35, 70, 105];
const baselineCount = 5;
let validAssignments;

function permutations(values) {
  if (values.length === 0) return [[]];
  return values.flatMap((value) =>
    permutations(values.filter((other) => other !== value)).map((
      rest,
    ) => [value, ...rest])
  );
}

function findValidAssignments() {
  const choices = permutations(ratingOffsets);
  const assignments = [];

  function extend(rows) {
    const remaining = baselineCount - rows.length;
    if (
      ratingOffsets.some((_, block) =>
        ratingOffsets.length - new Set(rows.map((row) => row[block])).size >
          remaining
      )
    ) return;

    if (remaining === 0) {
      assignments.push(rows);
      return;
    }
    for (const row of choices) extend([...rows, row]);
  }

  // Fix the first baseline's row during enumeration. Shuffling the four
  // finished blocks restores every possible first row with equal probability.
  extend([ratingOffsets]);
  return assignments;
}

/** @template T @param {T[]} items @returns {T[]} */
function shuffle(items) {
  for (let index = items.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

/**
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} baselineOf
 * @param {(item: T) => number} offsetOf
 * @returns {T[] | null}
 */
export function randomizeRatingBlocks(items, baselineOf, offsetOf) {
  const groups = new Map();
  for (const item of items) {
    const baseline = baselineOf(item);
    const offset = offsetOf(item);
    if (!groups.has(baseline)) groups.set(baseline, new Map());
    const byOffset = groups.get(baseline);
    if (!ratingOffsets.includes(offset) || byOffset.has(offset)) return null;
    byOffset.set(offset, item);
  }
  const baselines = [...groups.values()];
  if (
    baselines.length !== baselineCount ||
    baselines.some((group) => group.size !== ratingOffsets.length)
  ) {
    return null;
  }

  validAssignments ??= findValidAssignments();
  const assignment =
    validAssignments[Math.floor(Math.random() * validAssignments.length)];
  const blocks = shuffle(
    ratingOffsets.map((_, block) =>
      baselines.map((group, baseline) => group.get(assignment[baseline][block]))
    ),
  );

  const ordered = [];
  for (const block of blocks) {
    shuffle(block);
    const previous = ordered[ordered.length - 1];
    if (previous && baselineOf(previous) === baselineOf(block[0])) {
      const other = 1 + Math.floor(Math.random() * (block.length - 1));
      [block[0], block[other]] = [block[other], block[0]];
    }
    ordered.push(...block);
  }
  return ordered;
}
