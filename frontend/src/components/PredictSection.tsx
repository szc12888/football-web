"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { apiPut } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { Prediction, PredictionResult } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";
import { getEffectiveStatus } from "@/lib/effective-status";

const inputClass = `w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-center text-[22px] font-bold tabular-nums text-slate-900 transition-colors focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-900 ${focusRing}`;

export function PredictSection({
  matchId,
  actualHomeScore,
  actualAwayScore,
  penaltyHomeScore = null,
  penaltyAwayScore = null,
  homeTeamName,
  awayTeamName,
  kickoffAt,
}: {
  matchId: number;
  actualHomeScore: number | null;
  actualAwayScore: number | null;
  penaltyHomeScore?: number | null;
  penaltyAwayScore?: number | null;
  homeTeamName: string;
  awayTeamName: string;
  kickoffAt?: string;
}) {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const [data, setData] = useState<PredictionResult | null>(null);
  const [ready, setReady] = useState(false);
  const [homeScore, setHomeScore] = useState("");
  const [awayScore, setAwayScore] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const path = `/api/me/predictions/${matchId}`;

  useEffect(() => {
    const ac = new AbortController();
    fetch(path, { signal: ac.signal })
      .then((res) => {
        if (!res.ok) throw new Error("load failed");
        return res.json() as Promise<{ data: PredictionResult }>;
      })
      .then((body) => {
        setData(body.data);
        if (body.data.prediction) {
          setHomeScore(String(body.data.prediction.homeScore));
          setAwayScore(String(body.data.prediction.awayScore));
          // 已有预测：进入"已预测"状态（重进页面时恢复），按钮显示"已预测"+修改链接
          setSubmitted(true);
        }
      })
      .catch((e: unknown) => {
        if (e instanceof Error && e.name === "AbortError") return;
        setError("预测状态加载失败");
      })
      .finally(() => setReady(true));
    return () => ac.abort();
  }, [path]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    const h = Number(homeScore);
    const a = Number(awayScore);
    if (
      homeScore === "" ||
      awayScore === "" ||
      !Number.isInteger(h) ||
      h < 0 ||
      h > 99 ||
      !Number.isInteger(a) ||
      a < 0 ||
      a > 99
    ) {
      setError("请输入 0-99 之间的有效比分");
      return;
    }
    setPending(true);
    setError("");
    try {
      await apiPut<{ data: Prediction }>(path, {
        homeScore: h,
        awayScore: a,
      });
      setSubmitted(true);
      const res = await fetch(path);
      if (res.ok) {
        const body = (await res.json()) as { data: PredictionResult };
        setData(body.data);
      }
    } catch (err) {
      const locked =
        err instanceof ApiError && err.code === "PREDICTION_LOCKED";
      if (locked) {
        // 409 比赛已开始：显式切锁定态（不依赖重新 fetch 的 matchStatus，避免
        // kickoff 已到但 status 未更新的窗口内死循环）。保留已有 prediction（如有），
        // 锁定态展示用户已提交的预测值。
        setData((prev) => ({
          prediction: prev?.prediction ?? null,
          matchStatus: "in_progress",
          result: "pending",
          directionHit: null,
        }));
        setError("");
      } else {
        setError(
          err instanceof Error && err.message
            ? err.message
            : "提交失败，请重试",
        );
      }
    } finally {
      setPending(false);
    }
  }

  if (userLoading || !ready) {
    return (
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="px-6 pb-6 pt-5">
          <div className="h-6 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
          <div className="mt-4 flex items-end justify-center gap-3">
            <div className="h-[54px] w-[150px] animate-pulse rounded-xl bg-slate-200 dark:bg-slate-700" />
            <div className="h-[26px] w-6 animate-pulse bg-slate-200 dark:bg-slate-700" />
            <div className="h-[54px] w-[150px] animate-pulse rounded-xl bg-slate-200 dark:bg-slate-700" />
          </div>
          <div className="mx-auto mt-4 h-[42px] w-[140px] animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" />
        </div>
      </section>
    );
  }

  const hasPrediction = Boolean(data?.prediction);
  // 已开赛但状态未录入（scheduled + 开赛时间已到）→ 视为进行中锁定，
  // 与后端预测接口按开赛时间返回 409 的判定保持一致
  const matchStatus = getEffectiveStatus({
    status: data?.matchStatus ?? "scheduled",
    kickoffAt,
  });

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
      <div className="px-6 pb-6 pt-5">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            比分预测
          </h2>
          <span className="text-[13px] text-slate-500 dark:text-slate-400">
            赛前提交预测，赛后揭晓结果
          </span>
        </div>

        <div className="mt-4">
          {!user ? (
            <div className="flex flex-col items-center gap-3.5 py-7 text-center">
              <p className="text-[15px] text-slate-600 dark:text-slate-300">
                登录后参与比分预测，猜中比分可获积分奖励
              </p>
              <Link
                href="/login"
                className={`rounded-full bg-emerald-600 px-7 py-2.5 text-[15px] font-semibold text-white hover:bg-emerald-700 ${focusRing}`}
              >
                登录
              </Link>
            </div>
          ) : matchStatus === "scheduled" ? (
            <form onSubmit={handleSubmit} noValidate>
              <div className="flex items-end justify-center gap-3.5">
                <label className="flex max-w-[150px] flex-1 flex-col gap-2">
                  <span className="truncate text-center text-[13px] font-medium text-slate-600 dark:text-slate-300">
                    {homeTeamName}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    inputMode="numeric"
                    value={homeScore}
                    onChange={(e) => {
                      setHomeScore(e.target.value);
                      setError("");
                    }}
                    disabled={submitted}
                    aria-label={`${homeTeamName}比分`}
                    className={inputClass}
                  />
                </label>
                <span
                  className="pb-3 text-[26px] font-bold text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                >
                  :
                </span>
                <label className="flex max-w-[150px] flex-1 flex-col gap-2">
                  <span className="truncate text-center text-[13px] font-medium text-slate-600 dark:text-slate-300">
                    {awayTeamName}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    inputMode="numeric"
                    value={awayScore}
                    onChange={(e) => {
                      setAwayScore(e.target.value);
                      setError("");
                    }}
                    disabled={submitted}
                    aria-label={`${awayTeamName}比分`}
                    className={inputClass}
                  />
                </label>
              </div>
              <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-medium leading-relaxed text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300">
                本平台比分预测仅为娱乐互动玩法，不涉及任何真实博彩与资金交易；预测为含加时的最终比分，点球大战不计入比分。
              </p>
              <p className="mt-3 text-center text-[13px] text-slate-500 dark:text-slate-400">
                开赛后预测将锁定，无法修改
              </p>
              {error && (
                <p
                  role="alert"
                  className="mt-2 text-center text-[13px] font-semibold text-rose-600 dark:text-rose-400"
                >
                  {error}
                </p>
              )}
              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  type="submit"
                  disabled={pending || submitted}
                  className={`rounded-full bg-slate-900 px-7 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 ${focusRing}`}
                >
                  {pending
                    ? "提交中..."
                    : submitted
                      ? "已预测"
                      : hasPrediction
                        ? "修改预测"
                        : "提交预测"}
                </button>
                {submitted && (
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className={`rounded-full px-3 py-2 text-sm font-semibold text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10 ${focusRing}`}
                  >
                    修改
                  </button>
                )}
              </div>
            </form>
          ) : matchStatus === "finished" ? (
            data?.prediction ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 dark:border-slate-700 dark:bg-slate-800">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex flex-col">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        我的预测
                      </span>
                      <b className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {data.prediction.homeScore} :{" "}
                        {data.prediction.awayScore}
                      </b>
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      →
                    </span>
                    <span className="flex flex-col">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        实际比分
                      </span>
                      <b className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {actualHomeScore !== null && actualAwayScore !== null
                          ? `${actualHomeScore} : ${actualAwayScore}`
                          : "vs"}
                        {penaltyHomeScore != null &&
                          penaltyAwayScore != null && (
                            <span className="ml-1.5 align-middle text-xs font-medium text-slate-400 dark:text-slate-500">
                              （点球 {penaltyHomeScore}-{penaltyAwayScore}）
                            </span>
                          )}
                      </b>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold text-white ${
                        data.result === "hit" ? "bg-emerald-600" : "bg-rose-600"
                      }`}
                    >
                      {data.result === "hit" ? "命中" : "未中"}
                    </span>
                    {data.result === "miss" && data.directionHit && (
                      <span className="rounded-full border border-emerald-600 px-3 py-1 text-xs font-semibold text-emerald-600 dark:border-emerald-500 dark:text-emerald-400">
                        方向猜对
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 py-5 text-center">
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                  已结束
                </span>
                <p className="text-[15px] text-slate-600 dark:text-slate-300">
                  本场比赛未参与预测
                </p>
              </div>
            )
          ) : (
            <div className="flex flex-col items-center gap-3 py-5 text-center">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                进行中
              </span>
              <p className="text-[15px] text-slate-600 dark:text-slate-300">
                比赛进行中，预测已锁定
              </p>
              {data?.prediction && (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-700 dark:bg-slate-800">
                  <span className="text-[13px] text-slate-500 dark:text-slate-400">
                    我的预测
                  </span>
                  <span className="text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {data.prediction.homeScore} : {data.prediction.awayScore}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
