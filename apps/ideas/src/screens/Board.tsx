import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { IDEA_MAX_LENGTH, type IdeaBoardDTO, type IdeaDTO, type IdeaReceipt } from "@sd/shared";
import { Screen } from "../components/Screen.js";
import { Btn } from "../components/atoms.js";
import { IdeaCard, formatDay } from "../components/IdeaCard.js";
import { api } from "../lib/api.js";
import { useAccess } from "../lib/access.js";
import { useSession } from "../lib/session.js";
import { addReceipt, dropReceipt, readReceipts } from "../lib/receipts.js";
import { seemsToNameSomeone } from "../lib/names.js";
import { errorKey } from "../lib/errors.js";
import { useI18n } from "../i18n/index.js";

function Compose({ roundId, onPosted }: { roundId: string | null; onPosted: () => Promise<void> }) {
  const { t } = useI18n();
  const { access } = useAccess();
  const [text, setText] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const { me } = useSession();
  // "" means no name chosen; undefined means untouched, so the default applies.
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const signAs = picked ?? access?.defaultSignerId ?? "";
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const length = Array.from(text.trim()).length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const made = await api.post({ body: text, roundId, anonymous, signAs: anonymous ? null : signAs || null });
      if (made.receipt && me) addReceipt(me.user.id, { id: made.id, receipt: made.receipt });
      setSent(!!made.receipt);
      setText("");
      await onPosted();
    } catch (err) {
      setError(t(errorKey(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sd-card sd-card-pad id-compose" onSubmit={submit}>
      <textarea
        className="sd-input"
        rows={3}
        value={text}
        placeholder={t("ideasPlaceholder")}
        aria-label={t("ideasShare")}
        onChange={(e) => {
          setText(e.target.value);
          setSent(false);
        }}
      />
      <div className="id-row id-hint">
        <span className="sd-meta">{t("ideasRule")}</span>
        <span className={`sd-meta id-count${length > IDEA_MAX_LENGTH ? " over" : ""}`}>{IDEA_MAX_LENGTH - length}</span>
      </div>
      {seemsToNameSomeone(text) && <div className="id-notice warn">{t("ideasNameNudge")}</div>}
      {access?.canPostAnonymously && (
        <label className="id-check">
          <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
          <span>{t("ideasPostAnonymously")}</span>
        </label>
      )}
      {anonymous && <div className="id-notice">{t("ideasAnonNote")}</div>}
      <p className="sd-meta">{t("ideasPublicNote")}</p>
      {!anonymous && access?.signers.length === 0 && <div className="id-notice warn">{t("ideasNeedName")}</div>}
      {error && <div className="id-notice warn">{error}</div>}
      {sent && <div className="id-notice">{t("ideasPending")}</div>}
      <div className="id-row id-foot">
        {anonymous ? (
          <span className="sd-meta">{t("ideasFromStaff")}</span>
        ) : (
          <label className="sd-meta id-sign">
            <span>{t("ideasSignAs")}</span>
            <select className="sd-input" value={signAs} onChange={(e) => setPicked(e.target.value)}>
              <option value="" disabled>{t("ideasChooseName")}</option>
              {access?.signers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
        )}
        <Btn type="submit" title={t("ideasTipShare")} disabled={busy || length === 0 || length > IDEA_MAX_LENGTH || (!anonymous && !signAs)}>{t("ideasShare")}</Btn>
      </div>
    </form>
  );
}

export function Board() {
  const { t, locale } = useI18n();
  const { me } = useSession();
  const userId = me?.user.id ?? "";
  const [board, setBoard] = useState<IdeaBoardDTO | null>(null);
  const [mine, setMine] = useState<IdeaDTO[]>([]);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [newest, setNewest] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const receipts = readReceipts(userId);
      const [next, own] = await Promise.all([
        api.board(),
        receipts.length ? api.mine(receipts) : Promise.resolve({ ideas: [] }),
      ]);
      setBoard(next);
      setMine(own.ideas);
    } catch (err) {
      setError(t(errorKey(err)));
    }
  }, [t, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(t(errorKey(err)));
    }
    await load();
  };

  const withdraw = (idea: IdeaDTO, receipt?: IdeaReceipt) => {
    if (!window.confirm(t("ideasWithdrawConfirm"))) return;
    void act(async () => {
      await api.withdraw(idea.id, receipt?.receipt);
      dropReceipt(userId, idea.id);
    });
  };

  const round = board?.rounds.find((r) => r.id === roundId) ?? null;
  const shown = (board?.ideas ?? []).filter((i) => i.roundId === (round?.id ?? null));
  // The server sends most-voted first.
  const ordered = newest ? [...shown].sort((a, b) => (b.sharedOn ?? "").localeCompare(a.sharedOn ?? "")) : shown;
  const receipts = readReceipts(userId);

  return (
    <Screen active="board" title={t("ideasTitle")}>
      <div className="id-page">
        <p className="sd-lead">{t("ideasLead")}</p>

        {board && board.rounds.length > 0 && (
          <div className="id-chips">
            <button className="id-chip" title={t("ideasTipOpenBoard")} aria-pressed={!round} onClick={() => setRoundId(null)}>{t("ideasOpenBoard")}</button>
            {board.rounds.map((r) => (
              <button key={r.id} className="id-chip" title={t("ideasTipRound")} aria-pressed={round?.id === r.id} onClick={() => setRoundId(r.id)}>
                {r.question}
              </button>
            ))}
          </div>
        )}

        {round && (
          <div>
            <h2 className="sd-h2">{round.question}</h2>
            <p className="sd-meta">
              {round.closed ? t("ideasRoundClosed") : t("ideasClosesOn", { date: formatDay(round.closesOn, locale) })}
            </p>
          </div>
        )}

        {!round?.closed && <Compose roundId={round?.id ?? null} onPosted={load} />}
        {error && <div className="id-notice warn">{error}</div>}

        <div className="id-chips">
          <button className="id-chip" title={t("ideasTipTop")} aria-pressed={!newest} onClick={() => setNewest(false)}>{t("ideasTop")}</button>
          <button className="id-chip" title={t("ideasTipNewest")} aria-pressed={newest} onClick={() => setNewest(true)}>{t("ideasNewest")}</button>
        </div>

        {board && ordered.length === 0 && <p className="sd-meta id-empty">{t("ideasEmpty")}</p>}
        {ordered.map((idea) => (
          <IdeaCard
            key={idea.id}
            idea={idea}
            closed={!!round?.closed}
            onVote={() => void act(() => api.vote(idea.id, !idea.youVoted))}
            onWithdraw={idea.yours ? () => withdraw(idea) : undefined}
          />
        ))}

        {mine.length > 0 && (
          <section className="id-mine">
            <h2 className="sd-h2">{t("ideasYourAnonymous")}</h2>
            <p className="sd-meta">{t("ideasYourAnonymousNote")}</p>
            {mine.map((idea) => (
              <IdeaCard
                key={idea.id}
                idea={idea}
                showStatus
                onWithdraw={() => withdraw(idea, receipts.find((r) => r.id === idea.id))}
              />
            ))}
          </section>
        )}

        <p className="sd-meta">{t("ideasNoReply")}</p>
        <p className="sd-meta">
          <Link className="sd-link" to="/public" title={t("ideasTipViewPublic")}>{t("ideasViewPublic")}</Link>
        </p>
      </div>
    </Screen>
  );
}
