import { Composition } from "remotion";
import { Walkthrough } from "./Walkthrough";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition id="Walkthrough" component={Walkthrough} width={1920} height={1080} fps={30} durationInFrames={2190} />
    </>
  );
};
