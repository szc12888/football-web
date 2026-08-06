"use client";

import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api.client";
import type { Tournament } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { Skeleton } from "./Skeleton";

interface TournamentsResponse {
  data: Tournament[];
}

export function TournamentsSection() {
  const [data, setData] = useState<Tournament[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      apiGet<TournamentsResponse>(
        `/api/tournaments${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`,
      )
        .then((res) => {
          if (!cancelled) {
            setData(res.data);
            setError(false);
          }
        })
        .catch(() => {
          if (!cancelled) setError(true);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, retryCount]);

  return (
    <div>
      <label className="mb-4 flex max-w-[320px] flex-col gap-1">
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          搜索赛事
        </span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="输入赛事名称，如 世界杯"
          aria-label="搜索赛事"
          className={`rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 ${focusRing}`}
        />
      </label>

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300">
          赛事加载失败
          <button
            type="button"
            onClick={() => setRetryCount((n) => n + 1)}
            className="ml-3 rounded-full border border-rose-300 px-3 py-1 text-xs font-medium hover:bg-rose-100 dark:border-rose-700 dark:hover:bg-rose-900/40"
          >
            重试
          </button>
        </div>
      ) : data === null ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState message="暂无匹配的赛事" />
      ) : (
        <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {data.map((t) => (
            <li key={t.id}>
              <a
                href={`/tournaments/${t.id}`}
                aria-label={t.name}
                className={`block hover:shadow-md ${focusRing}`}
              >
                <Card
                  title={
                    <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                      {t.name}
                    </h3>
                  }
                >
                  <p>赛季：{t.year}</p>
                  {t.country && <p>主办国：{t.country}</p>}
                </Card>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
