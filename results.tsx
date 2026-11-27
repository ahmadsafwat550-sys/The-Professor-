import { useEffect, useState } from "react";
import { store } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { ResultRecord } from "@/lib/data";
import { Card, CardContent } from "@/components/ui/card";
import { BarChart3, Trophy, Target } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

export function Results() {
  const { user } = useAuth();
  const [results, setResults] = useState<ResultRecord[]>([]);

  useEffect(() => {
    setResults(store.getResults().filter((r) => r.userId === user?.id).slice().reverse());
  }, [user]);

  const chartData = results.slice(0, 8).reverse().map((r, i) => ({
    name: `#${i + 1}`,
    score: Math.round((r.score / r.total) * 100),
  }));

  const avg = results.length
    ? Math.round(results.reduce((s, r) => s + (r.score / r.total) * 100, 0) / results.length)
    : 0;
  const best = results.length ? Math.max(...results.map((r) => Math.round((r.score / r.total) * 100))) : 0;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-[#D4AF37]" />
          <h1 className="font-serif text-2xl font-bold text-[#101827]">My Results</h1>
        </div>
        <p className="text-sm text-slate-500 mt-1">Your exam history and progress over time.</p>
      </div>

      {results.length === 0 ? (
        <Card className="rounded-2xl border-dashed">
          <CardContent className="p-10 text-center">
            <Trophy className="h-10 w-10 text-slate-300 mx-auto" />
            <p className="font-semibold text-[#101827] mt-3">No results yet</p>
            <p className="text-sm text-slate-500 mt-1">Complete an exam to see your scores and progress here.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-4">
            <Card className="rounded-2xl shadow-sm border-slate-200">
              <CardContent className="p-4 text-center">
                <Target className="h-5 w-5 text-indigo-500 mx-auto" />
                <p className="font-serif text-2xl font-bold text-[#101827] mt-2">{results.length}</p>
                <p className="text-xs text-slate-500">Exams</p>
              </CardContent>
            </Card>
            <Card className="rounded-2xl shadow-sm border-slate-200">
              <CardContent className="p-4 text-center">
                <BarChart3 className="h-5 w-5 text-emerald-500 mx-auto" />
                <p className="font-serif text-2xl font-bold text-[#101827] mt-2">{avg}%</p>
                <p className="text-xs text-slate-500">Average</p>
              </CardContent>
            </Card>
            <Card className="rounded-2xl shadow-sm border-slate-200">
              <CardContent className="p-4 text-center">
                <Trophy className="h-5 w-5 text-[#D4AF37] mx-auto" />
                <p className="font-serif text-2xl font-bold text-[#101827] mt-2">{best}%</p>
                <p className="text-xs text-slate-500">Best</p>
              </CardContent>
            </Card>
          </div>

          <Card className="rounded-2xl shadow-sm border-slate-200">
            <CardContent className="p-5">
              <h2 className="font-semibold text-[#101827] mb-4">Progress Chart</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: "#f1f5f9" }} contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0" }} />
                    <Bar dataKey="score" fill="#D4AF37" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#101827]">History</h2>
            {results.map((r) => {
              const pct = Math.round((r.score / r.total) * 100);
              return (
                <Card key={r.id} className="rounded-2xl shadow-sm border-slate-200">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-[#101827]">{r.examTitle}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={`font-serif text-xl font-bold ${pct >= 70 ? "text-emerald-600" : pct >= 50 ? "text-amber-600" : "text-red-500"}`}>
                        {pct}%
                      </p>
                      <p className="text-xs text-slate-500">{r.score}/{r.total}</p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}