// The read-only list, for anyone: what moderators have put on it, without names.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { PublicIdeaBoardDTO, PublicIdeaDTO } from "@sd/shared";
import { Screen } from "../components/Screen.js";
import { Btn } from "../components/atoms.js";
import { api } from "../lib/api.js";
import { useSession } from "../lib/session.js";
import { useI18n } from "../i18n/index.js";

export function PublicBoard() {
  const { t } = useI18n();
  const { me } = useSession();
  const navigate = useNavigate();
  const [board, setBoard] = useState<PublicIdeaBoardDTO | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.publicBoard().then(setBoard).catch(() => setFailed(true));
  }, []);

  const card = (idea: PublicIdeaDTO) => (
    <article key={idea.id} className="sd-card id-card">
      <div className="id-tally" aria-label={t("ideasVotes", { count: idea.votes })}>
        <span aria-hidden="true">▲</span>
        <strong>{idea.votes}</strong>
      </div>
      <div className="id-body">
        <p className="id-text">{idea.body}</p>
        {idea.byline === "staff" && <span className="sd-meta">{t("ideasFromStaff")}</span>}
      </div>
    </article>
  );

  const open = board?.ideas.filter((i) => !i.roundId) ?? [];
  return (
    <Screen active="board" title={t("ideasTitle")}>
      <div className="id-page">
        <p className="sd-lead">{t("ideasPublicLead")}</p>
        {!me && (
          <div>
            <Btn onClick={() => navigate("/sign-in")}>{t("ideasSignIn")}</Btn>
          </div>
        )}
        {failed && <div className="id-notice warn">{t("ideasError")}</div>}
        {board && board.ideas.length === 0 && <p className="sd-meta id-empty">{t("ideasPublicEmpty")}</p>}
        {open.map(card)}
        {board?.rounds.map((r) => (
          <section key={r.id} className="id-mine">
            <h2 className="sd-h2">{r.question}</h2>
            {board.ideas.filter((i) => i.roundId === r.id).map(card)}
          </section>
        ))}
        <p className="sd-meta">{t("ideasNoReply")}</p>
      </div>
    </Screen>
  );
}
