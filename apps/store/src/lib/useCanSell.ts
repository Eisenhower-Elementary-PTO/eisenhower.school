import { useEffect, useState } from "react";
import { api } from "./api.js";
import { useSession } from "./session.js";

/** Whether to offer the Sell screen. A UI nicety: every route re-checks. */
export function useCanSell(): boolean | null {
  const { loading, me } = useSession();
  const [canSell, setCanSell] = useState<boolean | null>(null);
  const userId = me?.user.id;
  const admin = !!me?.user.isSystemAdmin;

  useEffect(() => {
    if (loading) return;
    if (!userId || admin) {
      setCanSell(admin);
      return;
    }
    api.posAccess().then((r) => setCanSell(r.canSell)).catch(() => setCanSell(false));
  }, [loading, userId, admin]);

  return canSell;
}
