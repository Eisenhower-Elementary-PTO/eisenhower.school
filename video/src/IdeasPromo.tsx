import { Audio } from "@remotion/media";
import { AbsoluteFill, interpolate, Sequence, staticFile } from "remotion";
import { Close, Hook, Place, Vote, Write } from "./scenes";
import { fontFamily, C } from "./ui";

export const IdeasPromo: React.FC = () => (
  <AbsoluteFill style={{ fontFamily, color: C.ink, background: C.bg }}>
    <Audio
      name="Music"
      src={staticFile("music.m4a")}
      volume={(f) => interpolate(f, [0, 15, 810, 899], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
    />
    <Sequence name="Hook" durationInFrames={150}><Hook duration={150} /></Sequence>
    <Sequence name="A place for it" from={150} durationInFrames={165}><Place duration={165} /></Sequence>
    <Sequence name="Write" from={315} durationInFrames={210}><Write duration={210} /></Sequence>
    <Sequence name="Vote" from={525} durationInFrames={195}><Vote duration={195} /></Sequence>
    <Sequence name="Close" from={720} durationInFrames={180}><Close duration={180} /></Sequence>
  </AbsoluteFill>
);
