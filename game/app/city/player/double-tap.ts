// The same key or button pressed twice in a row. Pure: the caller says when, ms.

// window: s from one press to the next. True on the second one; a third starts again.
export function createDoubleTap(window: number): (now: number) => boolean {
  let last = -Infinity;
  return (now) => {
    const twice = now - last <= window * 1000;
    last = twice ? -Infinity : now;
    return twice;
  };
}
