// The masthead at the top of every screen, built like the eisenhower.school
// front door: a big heavy headline underlined in orange, a
// plain lead. Its job beyond looking like the rest of the family is to say,
// before anything else on the page, that this is a COMMUNITY project and not
// the school's own tool — a parent must not mistake one for the other.
import { useI18n } from "../i18n/index.js";

export function Masthead() {
  const { t } = useI18n();
  return (
    <header className="id-mast">
      <div className="id-mast-in">
        <h2 className="id-mast-title">
          {t("ideasQuestion")}
        </h2>
        <p className="id-mast-lead">
          <span className="id-mast-fine">{t("ideasCommunityBody")}</span>
        </p>
      </div>
    </header>
  );
}
