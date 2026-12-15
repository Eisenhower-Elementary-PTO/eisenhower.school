import type { ReactNode } from "react";
import type { IdeaDTO, IdeaStatus, Locale, Strings } from "@sd/shared";
import { Tag } from "./atoms.js";
import { useI18n } from "../i18n/index.js";

export function formatDay(day: string, locale: Locale): string {
  // A school-local calendar day, so format it in UTC to keep it that day.
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" });
}

const STATUS_KEY: Record<IdeaStatus, keyof Strings> = {
  pending: "ideasStatusPending",
  approved: "ideasStatusApproved",
  live: "ideasStatusLive",
  hidden: "ideasStatusHidden",
};

export function IdeaCard({
  idea,
  closed,
  showStatus,
  onVote,
  onWithdraw,
  children,
}: {
  idea: IdeaDTO;
  closed?: boolean;
  showStatus?: boolean;
  onVote?: () => void;
  onWithdraw?: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const who = idea.byline === "staff" ? t("ideasFromStaff") : (idea.authorName ?? t("ideasAMember"));
  return (
    <article className="sd-card id-card">
      {onVote && idea.status === "live" && (
        <button
          className="id-vote"
          aria-pressed={idea.youVoted}
          aria-label={`${t("ideasUpvote")} · ${t("ideasVotes", { count: idea.votes })}`}
          disabled={closed}
          onClick={onVote}
        >
          <span aria-hidden="true">▲</span>
          <strong>{idea.votes}</strong>
        </button>
      )}
      <div className="id-body">
        <p className="id-text">{idea.body}</p>
        <div className="id-meta">
          <span className="sd-meta">{who}</span>
          {idea.yours && <Tag tone="blue">{t("ideasYours")}</Tag>}
          {idea.isPublic && <Tag tone="orange">{t("ideasOnPublic")}</Tag>}
          {(showStatus || idea.status !== "live") && <Tag tone="line">{t(STATUS_KEY[idea.status])}</Tag>}
          {onWithdraw && <button className="id-link" onClick={onWithdraw}>{t("ideasWithdraw")}</button>}
        </div>
        {idea.hiddenReason && <div className="id-notice warn">{idea.hiddenReason}</div>}
        {children}
      </div>
    </article>
  );
}
