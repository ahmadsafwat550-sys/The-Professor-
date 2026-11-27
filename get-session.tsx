// Lightweight Supabase client built on plain fetch — no external packages.
// Fill in your project URL and anon key below to enable the remote backend.

export const URL = "حط-الرابط-هنا";
export const ANON_KEY = "حط-المفتاح-هنا";

export const isSupabaseConfigured = () =>
  URL.startsWith("http") && ANON_KEY.length > 20 && !ANON_KEY.includes("حط");

// Alias kept for convenience.
export const isConfigured = isSupabaseConfigured;

const SESSION_KEY = "tp_sb_session";

export type Session = {
  access_token: string;
  refresh_token: string;
  user_id: string;
  email: string;
};

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function setSession(s: Session | null) {
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
}

async function parse(res: Response) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

export class SupabaseError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/* ----------------------------- Auth (GoTrue) ----------------------------- */

async function authFetch(path: string, body: unknown, token?: string) {
  const res = await fetch(`${URL}/auth/v1/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: ANON_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await parse(res);
  if (!res.ok) {
    const msg = (data && (data.msg || data.error_description || data.error)) || "Authentication failed";
    throw new SupabaseError(String(msg), res.status);
  }
  return data;
}

function toSession(data: Record<string, unknown>): Session {
  const user = (data.user ?? {}) as Record<string, unknown>;
  return {
    access_token: String(data.access_token ?? ""),
    refresh_token: String(data.refresh_token ?? ""),
    user_id: String(user.id ?? ""),
    email: String(user.email ?? ""),
  };
}

export const auth = {
  async signUp(email: string, password: string): Promise<Session | null> {
    const data = await authFetch("signup", { email, password });
    if (!data?.access_token) return null; // email confirmation required
    const s = toSession(data);
    setSession(s);
    return s;
  },

  async signIn(email: string, password: string): Promise<Session> {
    const data = await authFetch("token?grant_type=password", { email, password });
    const s = toSession(data);
    setSession(s);
    return s;
  },

  async refresh(): Promise<Session | null> {
    const current = getSession();
    if (!current?.refresh_token) return null;
    try {
      const data = await authFetch("token?grant_type=refresh_token", { refresh_token: current.refresh_token });
      const s = toSession(data);
      setSession(s);
      return s;
    } catch {
      setSession(null);
      return null;
    }
  },

  async signOut(): Promise<void> {
    const current = getSession();
    if (current?.access_token) {
      try {
        await authFetch("logout", {}, current.access_token);
      } catch {
        /* ignore */
      }
    }
    setSession(null);
  },
};

/* --------------------------- Data (PostgREST) ---------------------------- */

type Query = Record<string, string>;

function qs(query?: Query) {
  if (!query) return "";
  const parts = Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

async function restFetch(
  table: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  opts: { query?: Query; body?: unknown; prefer?: string } = {},
) {
  const session = getSession();
  const headers: Record<string, string> = {
    apikey: ANON_KEY,
    "Content-Type": "application/json",
  };
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  if (method !== "GET") headers.Prefer = opts.prefer ?? "return=representation";

  const res = await fetch(`${URL}/rest/v1/${table}${qs(opts.query)}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await parse(res);
  if (!res.ok) {
    const msg = (data && (data.message || data.hint || data.details)) || `Request failed (${res.status})`;
    throw new SupabaseError(String(msg), res.status);
  }
  return data;
}

export const db = {
  select: <T = unknown>(table: string, query?: Query) => restFetch(table, "GET", { query }) as Promise<T[]>,
  insert: <T = unknown>(table: string, body: unknown) => restFetch(table, "POST", { body }) as Promise<T[]>,
  update: <T = unknown>(table: string, query: Query, body: unknown) => restFetch(table, "PATCH", { query, body }) as Promise<T[]>,
  remove: (table: string, query: Query) => restFetch(table, "DELETE", { query, prefer: "return=minimal" }),
};

// Convenience namespace export so `import { supabase } from "./supabase"` works.
export const supabase = { auth, db, isSupabaseConfigured, getSession, setSession };