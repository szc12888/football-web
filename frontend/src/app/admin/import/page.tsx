"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import { ErrorState } from "@/components/ErrorState";
import { focusRing } from "@/lib/focus-ring";
import type { ImportErrorItem, ImportResult, ImportType } from "@/lib/types";

const TYPE_OPTIONS: { value: ImportType; label: string }[] = [
  { value: "tournaments", label: "赛事" },
  { value: "teams", label: "球队" },
  { value: "players", label: "球员" },
  { value: "matches", label: "比赛" },
];

const EXAMPLES: Record<ImportType, string> = {
  tournaments: `[
  { "name": "2026 世界杯", "year": "2026", "country": "美国" }
]`,
  teams: `[
  { "name": "红狼", "shortName": "RED" },
  { "name": "蓝鹰", "shortName": "BLU" }
]`,
  players: `[
  { "teamName": "红狼", "name": "张三", "position": "FW", "number": 9, "isStarter": true }
]`,
  matches: `[
  { "tournamentName": "2026 世界杯", "homeTeam": "红狼", "awayTeam": "蓝鹰", "kickoffAt": "2026-06-20T18:00:00+08:00", "status": "scheduled", "stage": "小组赛", "round": "第 1 轮" }
]`,
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

const primaryBtn = `rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`;
const ghostBtn = `rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`;

function typeLabel(type: ImportType) {
  return TYPE_OPTIONS.find((opt) => opt.value === type)?.label ?? type;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-emerald-200 bg-white px-3 py-2.5 dark:border-emerald-800 dark:bg-slate-900">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className="mt-0.5 text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
        {value}
      </p>
    </div>
  );
}

export default function AdminImportPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();

  const [type, setType] = useState<ImportType>("tournaments");
  const [jsonText, setJsonText] = useState("");
  const [phase, setPhase] = useState<"idle" | "loading" | "success" | "error">(
    "idle",
  );
  const [result, setResult] = useState<ImportResult | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [errorItems, setErrorItems] = useState<ImportErrorItem[]>([]);

  useEffect(() => {
    if (!userLoading && (!user || user.role !== "admin")) router.push("/");
  }, [user, userLoading, router]);

  const handleTypeChange = (next: ImportType) => {
    setType(next);
    setPhase("idle");
    setResult(null);
    setErrorMessage("");
    setErrorItems([]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setJsonText(reader.result);
        setPhase("idle");
        setResult(null);
        setErrorMessage("");
        setErrorItems([]);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleImport = async () => {
    setPhase("loading");
    setResult(null);
    setErrorMessage("");
    setErrorItems([]);

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText.trim());
    } catch {
      setErrorMessage("JSON 格式错误：请检查语法后重试");
      setPhase("error");
      return;
    }
    if (!Array.isArray(parsed)) {
      setErrorMessage("JSON 顶层必须是数组");
      setPhase("error");
      return;
    }

    try {
      const body = await apiPost<{ data: ImportResult }>(
        `/api/admin/import?type=${type}`,
        parsed,
      );
      setResult(body.data);
      setPhase("success");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message || "导入失败");
        setErrorItems((err.errors ?? []) as ImportErrorItem[]);
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : "网络错误，请重试",
        );
      }
      setPhase("error");
    }
  };

  if (userLoading)
    return (
      <div className="flex min-h-[calc(100vh-57px)] items-center justify-center">
        <div className="h-8 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
      </div>
    );
  if (!user || user.role !== "admin") return null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-14">
      <header className="mb-6 flex items-center gap-3">
        <div className="h-2 w-2 rounded-full bg-emerald-600" />
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          数据导入
        </h1>
      </header>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-emerald-600" />
        <div className="px-8 pb-6 pt-8">
          <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            导入类型
          </p>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="导入类型"
          >
            {TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleTypeChange(opt.value)}
                aria-pressed={type === opt.value}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${focusRing} ${
                  type === opt.value
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="mt-6">
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="import-json"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                JSON 数据
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setJsonText(EXAMPLES[type])}
                  className={ghostBtn}
                >
                  查看示例
                </button>
                <label
                  className={`inline-flex cursor-pointer items-center gap-1.5 ${ghostBtn}`}
                >
                  <input
                    type="file"
                    accept=".json"
                    className="sr-only"
                    onChange={handleFileChange}
                  />
                  选择文件
                </label>
              </div>
            </div>
            <textarea
              id="import-json"
              rows={10}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder={`粘贴 ${typeLabel(type)} JSON 数组，或选择本地 .json 文件`}
              className={`${inputClass} resize-y font-mono text-[13px] leading-relaxed ${focusRing}`}
            />
            <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
              示例：
              {EXAMPLES[type].split("\n")[1]?.trim() ?? EXAMPLES[type]}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={phase === "loading"}
            className={`mt-6 ${primaryBtn}`}
          >
            {phase === "loading" ? "校验并导入中..." : "校验并导入"}
          </button>

          {phase === "idle" && (
            <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">
              粘贴 {typeLabel(type)} JSON 数组或选择本地 .json
              文件，点击「校验并导入」开始导入
            </p>
          )}

          {phase === "success" && result && (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-800 dark:bg-emerald-950/30">
              <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                导入成功
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="赛事" value={result.imported.tournaments} />
                <Stat label="球队" value={result.imported.teams} />
                <Stat label="球员" value={result.imported.players} />
                <Stat label="比赛" value={result.imported.matches} />
              </div>
              <p className="mt-3 text-xs text-emerald-700/70 dark:text-emerald-400/70">
                跳过（已存在）：{result.skipped}
              </p>
            </div>
          )}

          {phase === "error" && (
            <div className="mt-6">
              <ErrorState
                message={errorMessage}
                onRetry={() => void handleImport()}
              >
                {errorItems.length > 0 && (
                  <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto text-[13px]">
                    {errorItems.map((item, i) => (
                      <li
                        key={i}
                        className="rounded-lg border border-rose-200 bg-white px-3 py-2 dark:border-rose-800 dark:bg-slate-900"
                      >
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          第 {item.index} 条
                          {item.field ? ` · ${item.field}` : ""}
                        </span>
                        <span className="ml-1.5 text-rose-800 dark:text-rose-300">
                          {item.message}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </ErrorState>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
