import { useCallback, useEffect, useState } from "react";
import type { IdeaBoardDTO, IdeaDTO } from "@sd/shared";
import { Screen } from "../components/Screen.js";
import { Btn } from "../components/atoms.js";
import { IdeaCard, formatDay } from "../components/IdeaCard.js";
import { api } from "../lib/api.js";
import { errorKey } from "../lib/errors.js";
import { useI18n } from "../i18n/index.js";

export function Moderate() {
  const { t, locale } = useI18n();
  const [queue, setQueue] = useState<IdeaDTO[] | null>(null);
  const [board, setBoard] = useState<IdeaBoardDTO | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [question, setQuestion] = useState("");
  const [closesOn, setClosesOn] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [q, b] = await Promise.all([api.queue(), api.board()]);
    setQueue(q.ideas);
    setBoard(b);
  }, []);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(t(errorKey(err)));
    }
  };

  useEffect(() => {
    void load().catch((err) => setError(t(errorKey(err))));
  }, [load, t]);

  const approved = queue?.filter((i) => i.status === "approved").length ?? 0;
  const waiting = queue?.filter((i) => i.status !== "hidden") ?? [];
  const hidden = queue?.filter((i) => i.status === "hidden") ?? [];
  const live = board?.ideas.filter((i) => i.status === "live") ?? [];

  const roundTag = (idea: IdeaDTO) => {
    const round = board?.rounds.find((r) => r.id === idea.roundId);
    return round ? <p className="sd-meta">{round.question}</p> : null;
  };

  const hideControls = (idea: IdeaDTO) => (
    <div className="id-actions">
      <input
        className="sd-input"
        value={notes[idea.id] ?? ""}
        placeholder={t("ideasHideNote")}
        aria-label={t("ideasHideNote")}
        onChange={(e) => setNotes({ ...notes, [idea.id]: e.target.value })}
      />
      {idea.status === "pending" && (
        <Btn sm title={t("ideasTipApprove")} onClick={() => void act(() => api.approve(idea.id))}>{t("ideasApprove")}</Btn>
      )}
      {idea.status === "live" && (
        <Btn sm kind={idea.isPublic ? "ghost" : "primary"} title={idea.isPublic ? t("ideasTipRemovePublic") : t("ideasTipMakePublic")} onClick={() => void act(() => api.setPublic(idea.id, !idea.isPublic))}>
          {idea.isPublic ? t("ideasRemovePublic") : t("ideasMakePublic")}
        </Btn>
      )}
      <Btn sm kind="ghost" title={t("ideasTipHide")} onClick={() => void act(() => api.hide(idea.id, notes[idea.id] ?? ""))}>{t("ideasHide")}</Btn>
    </div>
  );

  return (
    <Screen active="moderate" title={t("ideasNavModerate")}>
      <div className="id-page">
        {error && <div className="id-notice warn">{error}</div>}

        <h2 className="sd-h2">{t("ideasQueue")}</h2>
        {queue && waiting.length === 0 && <p className="sd-meta">{t("ideasQueueEmpty")}</p>}
        {waiting.map((idea) => (
          <IdeaCard key={idea.id} idea={idea} showStatus>{roundTag(idea)}{hideControls(idea)}</IdeaCard>
        ))}
        {approved > 0 && (
          <div>
            <Btn title={t("ideasTipRelease")} onClick={() => void act(() => api.release())}>{t("ideasRelease", { count: approved })}</Btn>
            <p className="sd-meta" style={{ marginTop: 6 }}>{t("ideasReleaseNote")}</p>
          </div>
        )}

        <h2 className="sd-h2">{t("ideasRounds")}</h2>
        <form
          className="sd-card sd-card-pad id-compose"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              await api.startRound(question, closesOn);
              setQuestion("");
              setClosesOn("");
            });
          }}
        >
          <label className="sd-label" htmlFor="question">{t("ideasRoundQuestion")}</label>
          <input id="question" className="sd-input" maxLength={140} value={question} onChange={(e) => setQuestion(e.target.value)} />
          <label className="sd-label" htmlFor="closes">{t("ideasRoundClosesOn")}</label>
          <input id="closes" className="sd-input" type="date" value={closesOn} onChange={(e) => setClosesOn(e.target.value)} />
          <div>
            <Btn type="submit" disabled={!question.trim() || !closesOn}>{t("ideasRoundStart")}</Btn>
          </div>
        </form>
        {board?.rounds.map((r) => (
          <div key={r.id} className="id-row">
            <div>
              <div style={{ fontWeight: 700 }}>{r.question}</div>
              <div className="sd-meta">
                {r.closed ? t("ideasRoundClosed") : t("ideasClosesOn", { date: formatDay(r.closesOn, locale) })}
              </div>
            </div>
            {r.closed ? (
              <label className="sd-meta id-sign">
                <span>{t("ideasRoundReopen")}</span>
                <input
                  className="sd-input"
                  type="date"
                  onChange={(e) => e.target.value && void act(() => api.setRoundClose(r.id, e.target.value))}
                />
              </label>
            ) : (
              <Btn
                sm
                kind="ghost"
                onClick={() => {
                  if (!window.confirm(t("ideasRoundCloseConfirm"))) return;
                  const yesterday = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
                  void act(() => api.setRoundClose(r.id, yesterday));
                }}
              >
                {t("ideasRoundClose")}
              </Btn>
            )}
          </div>
        ))}

        {live.length > 0 && <h2 className="sd-h2">{t("ideasStatusLive")}</h2>}
        {live.map((idea) => (
          <IdeaCard key={idea.id} idea={idea}>{roundTag(idea)}{hideControls(idea)}</IdeaCard>
        ))}

        {hidden.length > 0 && <h2 className="sd-h2">{t("ideasStatusHidden")}</h2>}
        {hidden.map((idea) => (
          <IdeaCard key={idea.id} idea={idea}>
            {roundTag(idea)}
            <div className="id-actions">
              <Btn sm kind="ghost" title={t("ideasTipRestore")} onClick={() => void act(() => api.restore(idea.id))}>{t("ideasRestore")}</Btn>
            </div>
          </IdeaCard>
        ))}
      </div>
    </Screen>
  );
}
