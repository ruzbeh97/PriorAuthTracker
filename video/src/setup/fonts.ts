/**
 * Loads the prototype's typeface, Satoshi, and holds the first frame until it is ready.
 *
 * The prototype's stylesheet names Satoshi and points at three font files on Fontshare. Those
 * addresses no longer exist (they answer "not found"), so on its own the prototype falls back
 * to the system font. The video asks Fontshare for its current stylesheet instead, which is
 * how Fontshare means the font to be loaded, so the interface is drawn in the typeface it was
 * designed in. Nothing in the prototype is changed.
 */

import { continueRender, delayRender } from "remotion";

const FAMILY = "Satoshi";
const STYLESHEET = "https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700&display=swap";

function addStylesheet(href: string): Promise<void> {
  return new Promise((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    // Without a network the render still goes ahead, in the fallback font. The stills show it.
    link.onload = () => resolve();
    link.onerror = () => resolve();
    document.head.appendChild(link);
  });
}

async function loadTypeface() {
  await addStylesheet(STYLESHEET);
  // Each weight is loaded on its own, so the prototype's dead addresses cannot hold up or
  // fail the ones that work.
  const faces = [...document.fonts].filter((face) => face.family.replace(/["']/g, "") === FAMILY);
  await Promise.allSettled(faces.map((face) => face.load()));
}

const handle = delayRender("Loading the prototype's typeface");
loadTypeface().finally(() => continueRender(handle));
