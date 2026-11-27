import {
  User, ResultRecord, Unit, Question, Exam, QAItem, Grade,
  SEED_UNITS, SEED_QUESTIONS, SEED_EXAMS, SEED_QA,
} from "./data";
import { auth, db, isSupabaseConfigured, SupabaseError } from "./supabase";

const K = {
  users: "tp_users",
  session: "tp_session",
  results: "tp_results",
  units: "tp_units",
  questions: "tp_questions",
  exams: "tp_exams",
  qa: "tp_qa",
  bookmarks: "tp_bookmarks",
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write<T>(key: string, val: T) {
  localStorage.setItem(key, JSON.stringify(val));
}

function seed() {
  if (!localStorage.getItem(K.users)) {
    const admin: User = {
      id: "admin",
      name: "Mr. Safwat Mohamed Qutb",
      email: "admin@theprofessor.com",
      phone: "0114 280 7919",
      grade: "3rd Secondary",
      password: "ChangeMe123",
      role: "admin",
    };
    write(K.users, [admin]);
  }
  if (!localStorage.getItem(K.units)) write(K.units, SEED_UNITS);
  if (!localStorage.getItem(K.questions)) write(K.questions, SEED_QUESTIONS);
  if (!localStorage.getItem(K.exams)) write(K.exams, SEED_EXAMS);
  if (!localStorage.getItem(K.qa)) write(K.qa, SEED_QA);
  if (!localStorage.getItem(K.results)) write(K.results, []);
  if (!localStorage.getItem(K.bookmarks)) write(K.bookmarks, []);
}
seed();

export const uid = () => Math.random().toString(36).slice(2, 10);

/* ------------------------------------------------------------------ *
 * In-memory cache — all page reads go through here (synchronous).    *
 * ------------------------------------------------------------------ */
const cache = {
  units: read<Unit[]>(K.units, SEED_UNITS),
  questions: read<Question[]>(K.questions, SEED_QUESTIONS),
  exams: read<Exam[]>(K.exams, SEED_EXAMS),
  qa: read<QAItem[]>(K.qa, SEED_QA),
  results: read<ResultRecord[]>(K.results, []),
  users: read<User[]>(K.users, []),
};

export const store = {
  getUsers: () => cache.users,
  saveUsers: (u: User[]) => { cache.users = u; write(K.users, u); },

  getSession: () => read<string | null>(K.session, null),
  setSession: (id: string | null) => write(K.session, id),

  getResults: () => cache.results,
  saveResults: (r: ResultRecord[]) => { cache.results = r; write(K.results, r); },

  getUnits: () => cache.units,
  saveUnits: (u: Unit[]) => { cache.units = u; write(K.units, u); },

  getQuestions: () => cache.questions,
  saveQuestions: (q: Question[]) => { cache.questions = q; write(K.questions, q); },

  getExams: () => cache.exams,
  saveExams: (e: Exam[]) => { cache.exams = e; write(K.exams, e); },

  getQA: () => cache.qa,
  saveQA: (q: QAItem[]) => { cache.qa = q; write(K.qa, q); },

  getBookmarks: () => read<string[]>(K.bookmarks, []),
  saveBookmarks: (b: string[]) => write(K.bookmarks, b),
};

/* ------------------------------------------------------------------ *
 * Remote hydration — pulls content from Supabase into the cache.     *
 * ------------------------------------------------------------------ */
type Row = Record<string, unknown>;

function mapUnits(units: Row[], lessons: Row[]): Unit[] {
  return units.map((u) => ({
    id: String(u.id),
    grade: (u.grade as Grade) ?? "3rd Secondary",
    title: String(u.title ?? ""),
    lessons: lessons
      .filter((l) => l.unit_id === u.id)
      .map((l) => ({ id: String(l.id), title: String(l.title ?? "") })),
  }));
}

function mapQuestions(rows: Row[]): Question[] {
  return rows.map((q) => ({
    id: String(q.id),
    unitId: String(q.unit_id ?? ""),
    lessonId: String(q.lesson_id ?? ""),
    type: (q.type as Question["type"]) ?? "mcq",
    text: String(q.text ?? ""),
    options: (q.options as string[] | null) ?? undefined,
    answer: String(q.correct_answer ?? ""),
    explanation: String(q.explanation ?? ""),
  }));
}

function mapExams(exams: Row[], links: Row[]): Exam[] {
  return exams.map((e) => ({
    id: String(e.id),
    kind: (e.kind as "weekly" | "monthly") ?? "weekly",
    title: String(e.title ?? ""),
    grade: (e.grade as Grade) ?? "3rd Secondary",
    durationMin: Number(e.duration_min ?? 10),
    questionIds: links.filter((l) => l.exam_id === e.id).map((l) => String(l.question_id)),
  }));
}

export async function hydrate(): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Supabase is not configured." };
  try {
    const [units, lessons, questions, exams, links, qaRows] = await Promise.all([
      db.select<Row>("units", { select: "*", order: "position" }),
      db.select<Row>("lessons", { select: "*", order: "position" }),
      db.select<Row>("questions", { select: "*" }),
      db.select<Row>("exams", { select: "*" }),
      db.select<Row>("exam_questions", { select: "*" }),
      db.select<Row>("questions", { select: "*", source: "eq.this_year" }),
    ]);

    if (units.length) { cache.units = mapUnits(units, lessons); write(K.units, cache.units); }
    if (questions.length) { cache.questions = mapQuestions(questions); write(K.questions, cache.questions); }
    if (exams.length) { cache.exams = mapExams(exams, links); write(K.exams, cache.exams); }
    if (qaRows.length) {
      cache.qa = qaRows.map((q) => ({
        id: String(q.id),
        question: String(q.text ?? ""),
        answer: String(q.correct_answer ?? ""),
        year: String(q.explanation ?? "2025"),
      }));
      write(K.qa, cache.qa);
    }
    return { ok: true };
  } catch (e) {
    const msg = e instanceof SupabaseError ? e.message : "Could not reach Supabase.";
    return { ok: false, error: msg };
  }
}

/* ------------------------------------------------------------------ *
 * Auth — Supabase when configured, localStorage fallback otherwise.  *
 * ------------------------------------------------------------------ */
export async function signUp(data: {
  name: string; email: string; phone: string; grade: Grade; password: string;
}): Promise<{ ok: boolean; error?: string; user?: User }> {
  if (isSupabaseConfigured()) {
    try {
      const session = await auth.signUp(data.email, data.password);
      if (!session) return { ok: false, error: "Check your email to confirm your account." };
      await db.insert("profiles", {
        id: session.user_id,
        full_name: data.name,
        phone: data.phone,
        grade: data.grade,
        role: "student",
      });
      const user: User = { id: session.user_id, ...data, role: "student" };
      cache.users = [...cache.users, user];
      return { ok: true, user };
    } catch (e) {
      const msg = e instanceof SupabaseError ? e.message : "Could not reach Supabase.";
      return { ok: false, error: msg };
    }
  }

  const users = store.getUsers();
  if (users.some((u) => u.email.toLowerCase() === data.email.toLowerCase()))
    return { ok: false, error: "An account with this email already exists." };
  const user: User = { id: uid(), ...data, role: "student" };
  store.saveUsers([...users, user]);
  store.setSession(user.id);
  return { ok: true, user };
}

export async function login(email: string, password: string): Promise<{ ok: boolean; error?: string; user?: User }> {
  if (isSupabaseConfigured()) {
    try {
      const session = await auth.signIn(email, password);
      const rows = await db.select<Row>("profiles", { select: "*", id: `eq.${session.user_id}` });
      const p = rows[0];
      const user: User = {
        id: session.user_id,
        name: String(p?.full_name ?? email.split("@")[0]),
        email: session.email || email,
        phone: String(p?.phone ?? ""),
        grade: (p?.grade as Grade) ?? "3rd Secondary",
        password: "",
        role: p?.role === "admin" ? "admin" : "student",
      };
      cache.users = [...cache.users.filter((u) => u.id !== user.id), user];
      await hydrate();
      return { ok: true, user };
    } catch (e) {
      const msg = e instanceof SupabaseError ? e.message : "Could not reach Supabase.";
      return { ok: false, error: msg };
    }
  }

  const user = store.getUsers().find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user) return { ok: false, error: "No account found with this email." };
  if (user.password !== password) return { ok: false, error: "Incorrect password." };
  store.setSession(user.id);
  return { ok: true, user };
}

export async function logout(): Promise<void> {
  if (isSupabaseConfigured()) await auth.signOut();
  store.setSession(null);
}

export async function updateUser(id: string, patch: Partial<User>): Promise<User | null> {
  if (isSupabaseConfigured()) {
    try {
      const row: Row = {};
      if (patch.name !== undefined) row.full_name = patch.name;
      if (patch.phone !== undefined) row.phone = patch.phone;
      if (patch.grade !== undefined) row.grade = patch.grade;
      if (Object.keys(row).length) await db.update("profiles", { id: `eq.${id}` }, row);
    } catch {
      /* fall through to local cache update */
    }
  }
  const users = store.getUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  users[idx] = { ...users[idx], ...patch };
  store.saveUsers(users);
  return users[idx];
}

export async function addResult(r: Omit<ResultRecord, "id" | "date">): Promise<ResultRecord> {
  const rec: ResultRecord = { ...r, id: uid(), date: new Date().toISOString() };
  if (isSupabaseConfigured()) {
    try {
      await db.insert("attempts", { user_id: r.userId, exam_id: r.examId, score: r.score, total: r.total });
    } catch {
      /* keep local record even if remote write fails */
    }
  }
  store.saveResults([...store.getResults(), rec]);
  return rec;
}