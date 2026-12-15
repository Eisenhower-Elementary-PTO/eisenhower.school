// The two rosters. System admins only.
import { useEffect, useState } from "react";
import { Screen } from "../components/Screen.js";
import { api, errorMessage, DIRECTORY_URL } from "../lib/api.js";
import { useAccess } from "../lib/access.js";
import { useI18n } from "../i18n/index.js";

export function Settings() {
  const { t } = useI18n();
  const { access, refresh } = useAccess();
  const [groups, setGroups] = useState<{ id: string; name: string; memberCount: number }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.groups().then((r) => setGroups(r.groups)).catch((e) => setError(errorMessage(e, t("ideasError"))));
  }, [t]);

  const picker = (field: "moderatorGroupId" | "staffGroupId", label: string) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span className="sd-label">{label}</span>
      <select
        className="sd-input"
        value={access?.[field] ?? ""}
        onChange={async (e) => {
          setError(null);
          try {
            await api.setGroups({ [field]: e.target.value || null });
            await refresh();
          } catch (err) {
            setError(errorMessage(err, t("ideasError")));
          }
        }}
      >
        <option value="">{t("ideasNone")}</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>{`${g.name} (${g.memberCount})`}</option>
        ))}
      </select>
    </label>
  );

  return (
    <Screen active="settings" title={t("navAdmin")} back="/">
      <div className="id-page">
        {error && <div className="id-notice warn">{error}</div>}
        {picker("moderatorGroupId", t("ideasModeratorsGroup"))}
        {picker("staffGroupId", t("ideasStaffGroup"))}
        <p className="sd-meta">
          {t("ideasGroupsNote")}{" "}
          <a className="sd-link" href={`${DIRECTORY_URL}/groups`}>directory.eisenhower.school</a>
        </p>
      </div>
    </Screen>
  );
}
