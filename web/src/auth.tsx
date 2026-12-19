import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ORG_KEY, type User } from "./api";

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  orgId: number | null;
  setOrg: (id: number | null, name?: string | null) => void;
  orgName: string | null;
  canWrite: boolean;
  canAdmin: boolean;
}

const Ctx = createContext<AuthState>(null as unknown as AuthState);
export const useAuth = () => useContext(Ctx);

const IDLE_MINUTES = 15; // PCI DSS 8.2.8

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [orgId, setOrgId] = useState<number | null>(null);
  const [orgName, setOrgName] = useState<string | null>(null);

  const applyUser = useCallback((u: User | null) => {
    setUser(u);
    if (!u) return;
    if (u.role === "PLATFORM_ADMIN") {
      const saved = localStorage.getItem(ORG_KEY);
      setOrgId(saved ? Number(saved) : null);
      setOrgName(localStorage.getItem(ORG_KEY + ".name"));
    } else {
      localStorage.removeItem(ORG_KEY);
      setOrgId(u.orgId);
      setOrgName(u.orgName);
    }
  }, []);

  useEffect(() => {
    api
      .get<{ user: User }>("/api/auth/me")
      .then((r) => applyUser(r.user))
      .catch(() => applyUser(null))
      .finally(() => setLoading(false));
  }, [applyUser]);

  const logout = useCallback(async () => {
    await api.post("/api/auth/logout").catch(() => undefined);
    localStorage.removeItem(ORG_KEY);
    localStorage.removeItem(ORG_KEY + ".name");
    setUser(null);
    setOrgId(null);
    qc.clear();
  }, [qc]);

  useEffect(() => {
    const onUnauth = () => {
      setUser(null);
      qc.clear();
    };
    window.addEventListener("scopelight:unauthorized", onUnauth);
    return () => window.removeEventListener("scopelight:unauthorized", onUnauth);
  }, [qc]);

  // Idle timeout
  useEffect(() => {
    if (!user) return;
    let t: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        logout();
        sessionStorage.setItem("scopelight.idle", "1");
      }, IDLE_MINUTES * 60000);
    };
    const events = ["mousemove", "keydown", "click", "scroll"];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(t);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [user, logout]);

  const login = async (email: string, password: string) => {
    const r = await api.post<{ user: User }>("/api/auth/login", { email, password });
    qc.clear();
    applyUser(r.user);
  };

  const setOrg = (id: number | null, name?: string | null) => {
    if (id) {
      localStorage.setItem(ORG_KEY, String(id));
      localStorage.setItem(ORG_KEY + ".name", name ?? "");
    } else {
      localStorage.removeItem(ORG_KEY);
      localStorage.removeItem(ORG_KEY + ".name");
    }
    setOrgId(id);
    setOrgName(name ?? null);
    qc.clear();
  };

  const canWrite = !!user && user.role !== "AUDITOR";
  const canAdmin = !!user && (user.role === "PLATFORM_ADMIN" || user.role === "MERCHANT_ADMIN");

  return <Ctx.Provider value={{ user, loading, login, logout, orgId, setOrg, orgName, canWrite, canAdmin }}>{children}</Ctx.Provider>;
}
