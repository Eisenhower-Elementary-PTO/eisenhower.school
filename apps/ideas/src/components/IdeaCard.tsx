import type { ReactNode } from "react";
import type { IdeaAuthorRole, IdeaDTO, IdeaStatus, Locale, Strings } from "@sd/shared";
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

/** Who wrote it, as a category: a teacher/staff member or a parent/family. The
 *  teacher tag is orange and the parent tag blue so the two read apart at a glance. */
export function RoleTag({ role }: { role: IdeaAuthorRole }) {
  const { t } = useI18n();
  return role === "teacher" ? (
    <Tag tone="orange" icon="school" title={t("ideasTipTeacher")}>{t("ideasRoleTeacher")}</Tag>
  ) : (
    <Tag tone="blue" icon="home" title={t("ideasTipParent")}>{t("ideasRoleParent")}</Tag>
  );
}

/** The vote count in a ring. A button on the member board, a plain tally on the
 *  public list. */
export function VoteRing({ votes, label, tip, voted, disabled, onClick }: { votes: number; label: string; tip: string; voted?: boolean; disabled?: boolean; onClick?: () => void }) {
  const inner = (
    <>
      <svg className="id-ring-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20V5M5 11.5 12 4.5l7 7" />
      </svg>
      <strong>{votes}</strong>
    </>
  );
  return onClick ? (
    <button className="id-ring" aria-pressed={voted} aria-label={label} title={tip} disabled={disabled} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className="id-ring static" role="img" aria-label={label} title={tip}>{inner}</div>
  );
}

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
      {idea.status === "live" && (
        <VoteRing
          votes={idea.votes}
          voted={idea.youVoted}
          disabled={closed}
          onClick={onVote}
          label={`${t("ideasUpvote")} · ${t("ideasVotes", { count: idea.votes })}`}
          tip={onVote ? t("ideasTipVote") : t("ideasTipVotes")}
        />
      )}
      <div className="id-body">
        <p className="id-text">{idea.body}</p>
        <div className="id-meta">
          <RoleTag role={idea.authorRole} />
          <span className="sd-meta">{who}</span>
          {idea.yours && <Tag tone="blue" title={t("ideasTipYours")}>{t("ideasYours")}</Tag>}
          {idea.isPublic && <Tag tone="orange" title={t("ideasTipPublic")}>{t("ideasOnPublic")}</Tag>}
          {(showStatus || idea.status !== "live") && <Tag tone="line" title={t("ideasTipStatus")}>{t(STATUS_KEY[idea.status])}</Tag>}
          {onWithdraw && <button className="id-link" title={t("ideasTipWithdraw")} onClick={onWithdraw}>{t("ideasWithdraw")}</button>}
        </div>
        {idea.hiddenReason && <div className="id-notice warn">{idea.hiddenReason}</div>}
        {children}
      </div>
    </article>
  );
}
