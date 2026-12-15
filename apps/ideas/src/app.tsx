import { Navigate, Route, Routes } from "react-router-dom";
import { useAccess } from "./lib/access.js";
import { useSession } from "./lib/session.js";
import { SignIn, CheckEmail } from "./screens/Onboarding.js";
import { Board } from "./screens/Board.js";
import { Moderate } from "./screens/Moderate.js";
import { Settings } from "./screens/Settings.js";
import { NoAccess } from "./screens/NoAccess.js";

function Loading() {
  return (
    <div className="sd">
      <div className="sd-boot">
        <div className="sd-spinner" />
      </div>
    </div>
  );
}

/** Session first, then whatever the screen needs. Decides what to RENDER only. */
function Gate({ need, children }: { need: "read" | "moderate" | "admin"; children: React.ReactNode }) {
  const { loading: sessionLoading, me } = useSession();
  const { loading, access } = useAccess();
  if (sessionLoading || loading) return <Loading />;
  if (!me) return <Navigate to="/sign-in" replace />;
  if (need === "admin") return me.user.isSystemAdmin ? <>{children}</> : <Navigate to="/" replace />;
  if (!access?.canRead) return <NoAccess />;
  if (need === "moderate" && !access.canModerate) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function RedirectIfAuthed({ children }: { children: React.ReactNode }) {
  const { loading, me } = useSession();
  if (loading) return <Loading />;
  if (me) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/sign-in" element={<RedirectIfAuthed><SignIn /></RedirectIfAuthed>} />
      <Route path="/check-email" element={<CheckEmail />} />
      <Route path="/" element={<Gate need="read"><Board /></Gate>} />
      <Route path="/moderate" element={<Gate need="moderate"><Moderate /></Gate>} />
      <Route path="/settings" element={<Gate need="admin"><Settings /></Gate>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
