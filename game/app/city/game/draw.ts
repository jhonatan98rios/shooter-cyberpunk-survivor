// The weighted draw behind the level-up weapon. It knows nothing about weapons, slots or the menu: it works on a queue
// of anything, of any length, so adding a weapon to the game changes nothing here.
//
// The queue goes from the most to the least likely. Each place has `ratio` times the chance of the one before it, and
// the chances are worked out from the queue as it is now, so they always add up to 1.
// Pure: the queue is never changed in place, and `random` can be replaced (tests).

export type DrawRules<T> = {
  queue: readonly T[]; // most likely first
  ratio?: number; // chance of a place / chance of the place before it. 0.5: half. 1: all the same
  random?: () => number; // 0 (included) to 1 (not included)
};

export type Chance<T> = { item: T; chance: number }; // 0..1

export function chances<T>({ queue, ratio = 0.5 }: DrawRules<T>): Chance<T>[] {
  const weights = queue.map((_, i) => ratio ** i);
  const total = weights.reduce((sum, w) => sum + w, 0);
  return queue.map((item, i) => ({ item, chance: weights[i] / total }));
}

// One item of the queue, or null when it is empty.
export function draw<T>(rules: DrawRules<T>): T | null {
  const { queue, random = Math.random } = rules;
  if (queue.length === 0) return null;
  let left = random();
  for (const { item, chance } of chances(rules)) {
    left -= chance;
    if (left < 0) return item;
  }
  return queue[0]; // only when rounding leaves a sliver after the last place
}

// The queue after something was taken or given back. What is taken leaves it, the others keep their order, and what is
// not in it yet (given back, or new) goes to the end.
export function requeue<T>({ queue, all, taken }: { queue: readonly T[]; all: readonly T[]; taken: readonly T[] }): T[] {
  const free = all.filter((item) => !taken.includes(item));
  return [...queue.filter((item) => free.includes(item)), ...free.filter((item) => !queue.includes(item))];
}
