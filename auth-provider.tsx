import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { User, Grade } from "./data";
import { store, logout as doLogout, hydrate } from "./store";
import { supabase, isSupabaseConfigured, getSession, setSession } from "./supabase";
import { toast } from "sonner";

type Ctx = {
  user: User | null;
  loading: boolean;
  refresh: () => void;
  signOut: () => void;
};
const AuthCtx = createContext<Ctx>({ user: null, loading: true, refresh: () => {}, signOut: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const loadLocal = () => {
    const id = store.getSession();
    setUser(id ? store.getUsers().find((u) => u.id === id) ?? null : null);
  };

  const loadProfile = async (userId: string, email: string) => {
    const profiles = await supabase.db.select<Record<string, unknown>>("profiles", {
      select: "*",
      id: `eq.${userId}`,
    });
    const p = profiles[0];
    setUser({
      id: userId,
      name: String(p?.full_name ?? email.split("@")[0]),
      email,
      phone: String(p?.phone ?? ""),
      grade: (p?.grade as Grade) ?? "3rd Secondary",
      password: "",
      role: p?.role === "admin" ? "admin" : "student",
    });
  };

  useEffect(() => {
    let active = true;
    (async () => {
      if (isSupabaseConfigured()) {
        const session = getSession();
        if (session && active) {
          try {
            await loadProfile(session.user_id, session.email);
          } catch {
            // Token may be expired — refresh once, then retry.
            const refreshed = await supabase.auth.refresh();
            if (refreshed && active) {
              try {
                await loadProfile(refreshed.user_id, refreshed.email);
              } catch {
                setSession(null);
                toast.error("Session expired. Please log in again.");
              }
            } else {
              setSession(null);
            }
          }
          if (active) await hydrate();
        }
      } else {
        loadLocal();
      }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  const refresh = () => {
    if (!isSupabaseConfigured()) loadLocal();
  };

  const signOut = () => {
    void doLogout();
    setUser(null);
    window.location.hash = "/auth";
  };

  return <AuthCtx.Provider value={{ user, loading, refresh, signOut }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);