import { AbsoluteFill, Sequence } from "remotion";
import { Close, Hook, Place, Staff, Vote, Write } from "./scenes";
import { fontFamily, C } from "./ui";

export const IdeasPromo: React.FC = () => (
  <AbsoluteFill style={{ fontFamily, color: C.ink, background: C.bg }}>
    <Sequence name="Hook" durationInFrames={130}><Hook duration={130} /></Sequence>
    <Sequence name="A place for it" from={130} durationInFrames={140}><Place duration={140} /></Sequence>
    <Sequence name="Write" from={270} durationInFrames={190}><Write duration={190} /></Sequence>
    <Sequence name="Vote" from={460} durationInFrames={170}><Vote duration={170} /></Sequence>
    <Sequence name="Staff" from={630} durationInFrames={120}><Staff duration={120} /></Sequence>
    <Sequence name="Close" from={750} durationInFrames={150}><Close duration={150} /></Sequence>
  </AbsoluteFill>
);
