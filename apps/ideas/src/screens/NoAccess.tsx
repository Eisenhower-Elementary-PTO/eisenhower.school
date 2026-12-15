import { Screen } from "../components/Screen.js";
import { DIRECTORY_URL } from "../lib/api.js";
import { useI18n } from "../i18n/index.js";

export function NoAccess() {
  const { t } = useI18n();
  return (
    <Screen active="board" title={t("ideasTitle")}>
      <div className="id-page">
        <div className="sd-card sd-card-pad">
          <p className="sd-lead">{t("ideasNoAccess")}</p>
          <p style={{ marginTop: 10 }}>
            <a className="sd-link" href={DIRECTORY_URL}>directory.eisenhower.school</a>
          </p>
        </div>
      </div>
    </Screen>
  );
}
