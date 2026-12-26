import { Easing, interpolate, useCurrentFrame } from "remotion";
import { C, Card, Headline, Marked, Rise, Scene, Tag, VoteRing } from "./ui";

export const Hook = ({ duration }: { duration: number }) => (
  <Scene duration={duration} bg={C.paper}>
    <Rise><Headline size={108}>Ever had a <Marked>great idea</Marked> for our school</Headline></Rise>
    <Rise at={40}><Headline size={108} color={C.blue}>in the pickup line?</Headline></Rise>
  </Scene>
);

export const Place = ({ duration }: { duration: number }) => (
  <Scene duration={duration} bg={C.blue}>
    <Rise><Headline color={C.paper} size={104}>Now there’s a place for it.</Headline></Rise>
    <Rise at={28}>
      <Card style={{ textAlign: "center" }}>
        <Headline size={64}>How can Eisenhower Elementary be <Marked>better?</Marked></Headline>
      </Card>
    </Rise>
    <Rise at={50}><div style={{ fontSize: 50, fontWeight: 700, color: C.paper }}>ideas.eisenhower.school</div></Rise>
  </Scene>
);

const IDEA = "What if we had a walking school bus on Fridays?";

export const Write = ({ duration }: { duration: number }) => {
  const frame = useCurrentFrame();
  const typed = IDEA.slice(0, Math.max(0, Math.floor((frame - 20) * 0.7)));
  const pressed = frame >= 135 && frame < 147;
  return (
    <Scene duration={duration}>
      <Rise><Headline>Jot it down. <Marked>Add your name.</Marked></Headline></Rise>
      <Rise at={8} style={{ width: "100%" }}>
        <Card>
          <div style={{ border: `4px solid ${C.blue}`, borderRadius: 26, padding: "24px 30px", height: 196, fontSize: 48, lineHeight: 1.4 }}>
            {typed || <span style={{ color: C.ink3 }}>What if…</span>}
          </div>
          <Rise at={100} style={{ marginTop: 24, fontSize: 40, color: C.ink2 }}>
            Sign as <strong style={{ color: C.ink, marginLeft: 16 }}>Sam P.</strong>
          </Rise>
          <div style={{ marginTop: 24, background: C.blue, color: C.paper, borderRadius: 28, padding: "22px 0", textAlign: "center", fontSize: 46, fontWeight: 800, scale: pressed ? "0.96" : "1" }}>
            Share idea
          </div>
        </Card>
      </Rise>
      <Rise at={55}><div style={{ fontSize: 48, color: C.ink2 }}>Big or small.</div></Rise>
    </Scene>
  );
};

const VOTE_AT = 60;

export const Vote = ({ duration }: { duration: number }) => {
  const frame = useCurrentFrame();
  const voted = frame >= VOTE_AT;
  const votes = voted ? Math.round(interpolate(frame, [VOTE_AT, VOTE_AT + 75], [13, 27], { extrapolateRight: "clamp", easing: Easing.out(Easing.quad) })) : 12;
  const pop = interpolate(frame, [VOTE_AT - 4, VOTE_AT, VOTE_AT + 10], [1, 0.86, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <Scene duration={duration}>
      <Rise><Headline>See one you love? <Marked>Give it a vote.</Marked></Headline></Rise>
      <Rise at={10} style={{ width: "100%" }}>
        <Card style={{ display: "flex", gap: 40 }}>
          <VoteRing votes={votes} voted={voted} scale={pop} />
          <div>
            <div style={{ fontSize: 50, lineHeight: 1.35, marginBottom: 30 }}>A little free library by the playground.</div>
            <Tag tone="blue">A parent or family</Tag>
          </div>
        </Card>
      </Rise>
      <Rise at={95}><Headline size={60} color={C.blue}>Help it rise.</Headline></Rise>
    </Scene>
  );
};

export const Staff = ({ duration }: { duration: number }) => (
  <Scene duration={duration}>
    <Rise><Headline size={80}>Staff can share <Marked>without their name</Marked>, so every voice has room.</Headline></Rise>
    <Rise at={14} style={{ width: "100%" }}>
      <Card style={{ display: "flex", gap: 40 }}>
        <VoteRing votes={19} />
        <div>
          <div style={{ fontSize: 50, lineHeight: 1.35, marginBottom: 30 }}>More quiet spots for reading at lunch.</div>
          <Tag tone="orange">A teacher or staff</Tag>
        </div>
      </Card>
    </Rise>
  </Scene>
);

export const Close = ({ duration }: { duration: number }) => (
  <Scene duration={duration} bg={C.paper} last>
    <Rise><Headline size={100}>Good ideas start with <Marked>you.</Marked></Headline></Rise>
    <Rise at={20}>
      <div style={{ background: C.blue, color: C.paper, borderRadius: 999, padding: "34px 56px", fontSize: 56, fontWeight: 800 }}>
        ideas.eisenhower.school
      </div>
    </Rise>
    <Rise at={32}>
      <div style={{ fontSize: 34, lineHeight: 1.5, color: C.ink2, maxWidth: 800 }}>
        A community project. Not directly run or endorsed by Eisenhower Elementary or the Hopkins School District.
      </div>
    </Rise>
  </Scene>
);
