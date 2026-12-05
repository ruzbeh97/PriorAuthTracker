/**
 * Puts the prototype's own CSS motion on the video's timeline.
 *
 * The prototype animates with CSS: spinners, the characters on the agent cards, the agent's
 * cursor gliding across its browser. Left alone, those run on the wall clock, so a frame
 * would look different every time it is rendered. Here each one is paused and set by hand to
 * where it should be for the frame being drawn.
 */

type Times = {
  /** The video's time, in milliseconds. */
  video: number;
  /** The prototype's clock, in milliseconds. It runs faster than the video in places. */
  product: number;
};

/** Looping animations that play once from the start each time they appear: the click ripple. */
const FROM_START = new Set(["ping"]);

/** When a transition or one-shot animation was first seen, on the prototype's clock. */
const firstSeen = new WeakMap<Animation, number>();

function sinceFirstSeen(animation: Animation, now: number): number {
  const seen = firstSeen.get(animation);
  if (seen === undefined || seen > now) {
    firstSeen.set(animation, now);
    return 0;
  }
  return now - seen;
}

/**
 * Sets every CSS animation and transition inside `root` to its position for this frame.
 *
 * Loops (spinners, the characters) are a function of the video's time alone. Transitions
 * start when the prototype starts them and advance with the prototype's clock, so they need
 * the frames drawn in order, which remotion.config.ts sees to.
 */
export function stepAnimations(root: HTMLElement, { video, product }: Times) {
  for (const animation of document.getAnimations()) {
    const effect = animation.effect;
    if (!(effect instanceof KeyframeEffect) || !effect.target || !root.contains(effect.target)) continue;

    if (animation instanceof CSSTransition) {
      const length = effect.getComputedTiming().endTime;
      const elapsed = sinceFirstSeen(animation, product);
      if (typeof length === "number" && elapsed >= length) {
        animation.finish();
      } else {
        animation.pause();
        animation.currentTime = elapsed;
      }
    } else if (animation instanceof CSSAnimation) {
      animation.pause();
      animation.currentTime = FROM_START.has(animation.animationName) ? sinceFirstSeen(animation, product) : video;
    }
  }
}
