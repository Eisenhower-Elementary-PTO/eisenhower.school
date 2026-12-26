import { Composition } from "remotion";
import { IdeasPromo } from "./IdeasPromo";

export const RemotionRoot: React.FC = () => (
  <Composition id="IdeasPromo" component={IdeasPromo} durationInFrames={900} fps={30} width={1080} height={1080} />
);
