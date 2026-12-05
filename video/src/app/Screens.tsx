/**
 * The prototype's screen for the current point of the walkthrough.
 *
 * When the script changes the page or the state, the new screen is mounted on top of the old
 * one and faded in, so nothing appears on a single frame.
 */

import type { CSSProperties } from "react";
import { Easing } from "remotion";
import { DISSOLVE_SECONDS } from "../timeline";
import { AppScreen } from "./AppScreen";
import { dissolveAt, sceneAt } from "./story";

const layer: CSSProperties = { position: "absolute", inset: 0 };

const fade = Easing.inOut(Easing.quad);

export function Screens({ seconds }: { seconds: number }) {
  const scene = sceneAt(seconds);
  const dissolve = dissolveAt(seconds, DISSOLVE_SECONDS);

  // Keyed by scene, so the screen being faded out is the same mounted screen that was showing.
  return (
    <>
      {dissolve && (
        <div key={dissolve.from.key} data-screen="previous" style={layer}>
          <AppScreen scene={dissolve.from} />
        </div>
      )}
      <div key={scene.key} data-screen="current" style={{ ...layer, opacity: dissolve ? fade(dissolve.progress) : 1 }}>
        <AppScreen scene={scene} />
      </div>
    </>
  );
}
