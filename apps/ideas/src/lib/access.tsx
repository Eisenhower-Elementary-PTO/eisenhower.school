// What this account may do here, resolved once. A UI convenience and nothing
// more: every /ideas route re-resolves the same gates server side.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { IdeaAccessDTO } from "@sd/shared";
import { api } from "./api.js";
import { useSession } from "./session.js";

interface AccessValue {
  loading: boolean;
  access: IdeaAccessDTO | null;
  failed: boolean;
  refresh: () => Promise<void>;
}

const AccessContext = createContext<AccessValue | null>(null);

export function AccessProvider({ children }: { children: ReactNode }) {
  const { loading: sessionLoading, me } = useSession();
  const [loading, setLoading] = useState(true);
  const [access, setAccess] = useState<IdeaAccessDTO | null>(null);

  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    if (!me) {
      setAccess(null);
      setLoading(false);
      return;
    }
    try {
      setAccess(await api.access());
      setFailed(false);
    } catch {
      setAccess(null);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [me]);

  useEffect(() => {
    if (sessionLoading) return;
    setLoading(true);
    void refresh();
  }, [sessionLoading, refresh]);

  return (
    <AccessContext.Provider value={{ loading: sessionLoading || loading, access, failed, refresh }}>
      {children}
    </AccessContext.Provider>
  );
}

export function useAccess(): AccessValue {
  const ctx = useContext(AccessContext);
  if (!ctx) throw new Error("useAccess must be used within AccessProvider");
  return ctx;
}
