// Pieces of the Ideas app, redrawn at video size from apps/ideas tokens.
import { loadFont } from "@remotion/google-fonts/HankenGrotesk";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";

export const { fontFamily } = loadFont("normal", { weights: ["500", "700", "800"], subsets: ["latin"] });

export const C = {
  blue: "#0068a8", blue700: "#00568c", blueDeep: "#063f63", blueTint: "#e6f1f9", blueTint2: "#d2e6f4",
  orange: "#faab1c", orangeInk: "#8a5500", orangeTint: "#fdf0d8",
  ink: "#19232e", ink2: "#56636f", ink3: "#8693a0", line: "#e7eaed", paper: "#ffffff", bg: "#f3f5f7", green: "#12c26b",
};

/** 0 to 1 over `len` frames, starting at `from`. */
export const useEnter = (from = 0, len = 18) =>
  interpolate(useCurrentFrame(), [from, from + len], [0, 1], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

export const Rise: React.FC<{ at?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ at = 0, children, style }) => {
  const p = useEnter(at);
  return <div style={{ ...style, opacity: p, translate: `0px ${(1 - p) * 60}px` }}>{children}</div>;
};

/** A full frame that fades in and out over its `duration`. */
export const Scene: React.FC<{ duration: number; bg?: string; last?: boolean; children: React.ReactNode }> = ({ duration, bg = C.bg, last, children }) => {
  const frame = useCurrentFrame();
  const out = last ? 1 : interpolate(frame, [duration - 8, duration], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: bg }}>
      <AbsoluteFill style={{ opacity: out, padding: "140px 80px", justifyContent: "center", alignItems: "center", gap: 72, textAlign: "center" }}>
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const Headline: React.FC<{ children: React.ReactNode; color?: string; size?: number }> = ({ children, color = C.ink, size = 88 }) => (
  <div style={{ fontSize: size, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.14, color, textWrap: "balance" }}>{children}</div>
);

export const Marked: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={{ textDecoration: "underline", textDecorationColor: C.orange, textDecorationThickness: 14, textUnderlineOffset: 16 }}>{children}</span>
);

export const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{ width: "100%", background: C.paper, borderRadius: 40, padding: 48, boxShadow: "0 4px 12px rgba(20,30,40,.06), 0 24px 70px rgba(20,30,40,.10)", textAlign: "left", ...style }}>
    {children}
  </div>
);

export const Tag: React.FC<{ tone: "blue" | "orange"; children: React.ReactNode }> = ({ tone, children }) => (
  <span style={{ display: "inline-block", fontSize: 32, fontWeight: 700, padding: "10px 24px", borderRadius: 999, background: tone === "blue" ? C.blueTint : C.orangeTint, color: tone === "blue" ? C.blue700 : C.orangeInk }}>
    {children}
  </span>
);

export const VoteRing: React.FC<{ votes: number; voted?: boolean; scale?: number }> = ({ votes, voted, scale = 1 }) => (
  <div style={{ flex: "none", width: 180, height: 180, borderRadius: "50%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", border: `3px solid ${C.blueTint2}`, background: voted ? C.blue : C.blueTint, color: voted ? C.paper : C.blue700, scale: String(scale) }}>
    <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke={voted ? C.paper : C.green} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20V5M5 11.5 12 4.5l7 7" />
    </svg>
    <strong style={{ fontSize: 62, fontWeight: 800, lineHeight: 1.1 }}>{votes}</strong>
  </div>
);
