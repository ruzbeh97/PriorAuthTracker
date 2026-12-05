/**
 * The walkthrough: the prototype's Agent 3 screens under a moving camera, with a cursor, a
 * highlight and captions.
 *
 * The layers, from the back:
 *   1. The prototype itself, laid out once at a fixed size and never re-flowed.
 *   2. The highlight and the cursor, which sit on the interface and move with it.
 *   3. Captions and the closing card, which sit on the frame and never move.
 */

import { useCallback } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { Screens } from "./app/Screens";
import { productClockAt } from "./app/story";
import { Caption, EndCard } from "./overlay/overlays";
import { Camera } from "./rig/Camera";
import { Cursor } from "./rig/Cursor";
import { Spotlight } from "./rig/Spotlight";
import { stepAnimations } from "./setup/animations";
import { OPENING_TIME, setVideoClock } from "./setup/clock";
import { CURSOR_HOME, CURSOR_MOVES, CURSOR_VISIBLE, SHOTS, SPOTLIGHTS, STAGE } from "./timeline";

/** The prototype's page background, shown where the camera looks past the interface. */
const SHELL = "#f1f3fe";

/** Share of the frame's height, at the bottom, that zoomed shots leave to the caption. */
const CAPTION_ROOM = 0.2;

export const Walkthrough: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const seconds = frame / fps;

  // The prototype reads this clock while it renders, so it is set before anything below does.
  const clock = productClockAt(seconds);
  setVideoClock(clock);

  const freezeMotion = useCallback(
    (stage: HTMLElement) => stepAnimations(stage, { video: seconds * 1000, product: clock - OPENING_TIME }),
    [seconds, clock],
  );

  return (
    <AbsoluteFill style={{ backgroundColor: SHELL }}>
      <Camera
        stage={STAGE}
        shots={SHOTS}
        captionRoom={height * CAPTION_ROOM}
        beforePlacing={freezeMotion}
        overlays={
          <>
            {SPOTLIGHTS.map((spotlight) => (
              <Spotlight key={spotlight.from} {...spotlight} />
            ))}
            <Cursor moves={CURSOR_MOVES} home={CURSOR_HOME} visible={CURSOR_VISIBLE} />
          </>
        }
      >
        <Screens seconds={seconds} />
      </Camera>

      {/* Captions. Times are in frames, at 30 frames a second. */}
      <Caption name="1. Two agents" from={18} durationInFrames={102}>
        Two agents work your prior authorizations.
      </Caption>
      <Caption name="2. Requests by step" from={180} durationInFrames={114}>
        Every request, from first draft to decision.
      </Caption>
      <Caption name="3. Drafting agent" from={396} durationInFrames={114}>
        The drafting agent builds each request from the chart.
      </Caption>
      <Caption name="4. Needs your decision" from={612} durationInFrames={108}>
        Only this list waits on you.
      </Caption>
      <Caption name="5a. Payer rules" from={855} durationInFrames={90}>
        Every payer rule, matched to the chart.
      </Caption>
      <Caption name="5b. Approve" from={960} durationInFrames={84}>
        You approve once.
      </Caption>
      <Caption name="6. Payer portal" from={1134} durationInFrames={114}>
        The agent submits it in the payer portal.
      </Caption>
      <Caption name="7. Payer response agent" from={1620} durationInFrames={114}>
        The other agent watches for the payer's answer.
      </Caption>
      <Caption name="8. Activity" from={1842} durationInFrames={108}>
        Every step is logged, with its source.
      </Caption>

      <EndCard name="9. Closing card" from={2040} product="Air: Authorization agents">
        The agents do the work. You make the decisions.
      </EndCard>
    </AbsoluteFill>
  );
};
