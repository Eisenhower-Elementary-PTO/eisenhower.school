import { Navigate, Route, Routes } from "react-router-dom";
import { Btn } from "./components/atoms.js";
import { Screen } from "./components/Screen.js";
import { useI18n } from "./i18n/index.js";
import { useAccess } from "./lib/access.js";
import { useSession } from "./lib/session.js";
import { SignIn, CheckEmail } from "./screens/Onboarding.js";
import { Board } from "./screens/Board.js";
import { PublicBoard } from "./screens/PublicBoard.js";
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
  const { loading, access, failed, refresh } = useAccess();
  if (sessionLoading || loading) return <Loading />;
  if (!me) return <Navigate to="/sign-in" replace />;
  if (failed) return <LoadFailed onRetry={() => void refresh()} />;
  if (need === "admin") return me.user.isSystemAdmin ? <>{children}</> : <Navigate to="/" replace />;
  if (!access?.canRead) return <NoAccess />;
  if (need === "moderate" && !access.canModerate) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <Screen active="board" title={t("ideasTitle")}>
      <div className="id-page">
        <div className="id-notice warn">{t("ideasError")}</div>
        <div><Btn onClick={onRetry}>{t("ideasRetry")}</Btn></div>
      </div>
    </Screen>
  );
}

function RedirectIfAuthed({ children }: { children: React.ReactNode }) {
  const { loading, me } = useSession();
  if (loading) return <Loading />;
  if (me) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/** Signed out, the front page is the public list. */
function Home() {
  const { loading, me } = useSession();
  if (loading) return <Loading />;
  if (!me) return <PublicBoard />;
  return (
    <Gate need="read">
      <Board />
    </Gate>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/sign-in" element={<RedirectIfAuthed><SignIn /></RedirectIfAuthed>} />
      <Route path="/check-email" element={<CheckEmail />} />
      <Route path="/" element={<Home />} />
      <Route path="/public" element={<PublicBoard />} />
      <Route path="/moderate" element={<Gate need="moderate"><Moderate /></Gate>} />
      <Route path="/settings" element={<Gate need="admin"><Settings /></Gate>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
