/**
 * Lets the prototype measure itself as if the camera were not there.
 *
 * Parts of the prototype place things from where an element is on screen. The agent's cursor
 * in its browser, for one, reads the position of the field it is pointing at. The camera
 * scales the whole interface, and Studio's preview scales it again, so those readings come
 * back scaled while the prototype works in its own, unscaled units. Left alone, the agent's
 * cursor lands beside its target, further off the closer the camera is.
 *
 * So inside the stage, `getBoundingClientRect` answers in the stage's own units, measured
 * from the stage's top left corner. The video's rig, which does need to know where things
 * really are on screen, reads through `screenBox` instead.
 */

/** Put on the element the camera scales. Everything inside it is the prototype's. */
export const STAGE_MARK = { "data-video-stage": "" } as const;

const STAGE_SELECTOR = "[data-video-stage]";

type Measure = typeof Element.prototype.getBoundingClientRect & { browsers?: Measure };

// Studio reloads this file when it changes. The browser's own function is kept on the
// replacement, so a reload wraps the original again and not the replacement.
const installed: Measure = Element.prototype.getBoundingClientRect;
const browsers: Measure = installed.browsers ?? installed;

/** Where an element really is on screen, camera and preview scaling included. */
export function screenBox(element: Element): DOMRect {
  return browsers.call(element);
}

/** Steady to a hundredth of a pixel, so a moving camera cannot make a still reading wobble. */
const steady = (value: number) => Math.round(value * 100) / 100;

const asLaidOut: Measure = function (this: Element) {
  const onScreen = browsers.call(this);
  const stage = this.closest<HTMLElement>(STAGE_SELECTOR);
  if (!stage) return onScreen;

  const origin = browsers.call(stage);
  const scale = origin.width / stage.offsetWidth;
  if (!scale) return onScreen;

  return new DOMRect(
    steady((onScreen.left - origin.left) / scale),
    steady((onScreen.top - origin.top) / scale),
    steady(onScreen.width / scale),
    steady(onScreen.height / scale),
  );
};

asLaidOut.browsers = browsers;
Element.prototype.getBoundingClientRect = asLaidOut;
