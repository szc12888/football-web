"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { apiGet, apiPut, apiDelete } from "@/lib/api.client";
import type { FavoriteStatus, FavoriteTarget } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

const HEART_OUTLINE = (
  <svg
    className="fav-icon"
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
  </svg>
);

const HEART_FILLED = (
  <svg
    className="fav-icon"
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
  </svg>
);

export function FavoriteButton({
  type,
  targetId,
}: {
  type: FavoriteTarget;
  targetId: number;
}) {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const [isFavorite, setIsFavorite] = useState(false);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const path = `/api/me/favorites/${type}/${targetId}`;

  useEffect(() => {
    const ac = new AbortController();
    fetch(path, { signal: ac.signal })
      .then((res) => {
        if (res.status === 401 || res.status === 404) {
          setIsFavorite(false);
          return;
        }
        if (!res.ok) throw new Error("load failed");
        return res.json();
      })
      .then((body: { data: FavoriteStatus } | undefined) => {
        if (body) setIsFavorite(body.data.isFavorite);
      })
      .catch((e: unknown) => {
        if (e instanceof Error && e.name === "AbortError") return;
        setError("收藏状态加载失败");
      })
      .finally(() => setReady(true));
    return () => ac.abort();
  }, [path]);

  async function handleClick() {
    if (pending) return;
    if (!user) {
      router.push("/login");
      return;
    }
    setPending(true);
    setError("");
    const next = !isFavorite;
    setIsFavorite(next);
    try {
      if (next) {
        await apiPut<{ data: unknown }>(path);
      } else {
        await apiDelete(path);
      }
    } catch {
      setIsFavorite(!next);
      setError(next ? "收藏失败，请重试" : "取消收藏失败，请重试");
    } finally {
      setPending(false);
    }
  }

  const label = isFavorite ? "已收藏" : "收藏";
  return (
    <div className="flex flex-col items-end gap-1.5">
      <button
        type="button"
        onClick={handleClick}
        disabled={!ready || userLoading || pending}
        aria-pressed={isFavorite}
        aria-label={label}
        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-all disabled:cursor-default ${
          isFavorite
            ? "border border-emerald-600 bg-emerald-600 text-white shadow-[0_2px_10px_rgba(27,140,62,0.35)] hover:border-emerald-700 hover:bg-emerald-700"
            : "border border-slate-200 bg-white text-slate-900 hover:border-emerald-600 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        } ${pending ? "opacity-55" : ""} ${focusRing}`}
      >
        {pending ? (
          <span
            className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent"
            aria-hidden="true"
          />
        ) : isFavorite ? (
          HEART_FILLED
        ) : (
          HEART_OUTLINE
        )}
        {label}
      </button>
      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-rose-600 dark:text-rose-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}
