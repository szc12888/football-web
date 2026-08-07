"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { UserProfile } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

export default function RegisterPage() {
  const router = useRouter();
  const { refetch } = useUser();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setError("请输入用户名");
      return;
    }
    if (!password) {
      setError("请输入密码");
      return;
    }
    if (password.length < 8) {
      setError("密码长度至少为 8 位");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await apiPost<{ data: UserProfile }>("/api/auth/register", {
        username: username.trim(),
        password,
        nickname: nickname.trim() || undefined,
      });
      // 先导航再刷新登录态（与 login 页同：避免 transition 竞争偶发不跳转）
      router.push("/");
      refetch();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "网络错误，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = `w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500 ${focusRing}`;

  return (
    <div className="flex min-h-[calc(100vh-57px)] items-center justify-center bg-slate-50 px-4 transition-colors dark:bg-slate-950">
      <main className="w-full max-w-md">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg transition-colors dark:border-slate-800 dark:bg-slate-900">
          <div className="h-1.5 bg-emerald-600" />

          <div className="px-8 py-8">
            <header className="mb-8 flex flex-col items-center">
              <svg
                className="mb-3 h-10 w-10 text-emerald-600"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 2a14.5 14.5 0 0 0 0 20" />
                <path d="M2 12h20" />
                <path d="M12 2a10 10 0 0 1 0 20" />
              </svg>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                创建账号
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                加入赛事平台，开启足球之旅
              </p>
            </header>

            {error && (
              <div
                role="alert"
                className="mb-6 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 transition-colors dark:border-rose-800 dark:bg-rose-950/30"
              >
                <svg
                  className="mt-0.5 h-5 w-5 shrink-0 text-rose-500 dark:text-rose-400"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <p className="text-sm text-rose-800 dark:text-rose-300">
                  {error}
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div>
                <label
                  htmlFor="username"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  用户名
                </label>
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  placeholder="请输入用户名"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setError("");
                  }}
                  required
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  密码
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="至少 8 位字符"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  required
                  minLength={8}
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="nickname"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  昵称{" "}
                  <span className="font-normal text-slate-400 dark:text-slate-500">
                    （选填）
                  </span>
                </label>
                <input
                  id="nickname"
                  type="text"
                  autoComplete="nickname"
                  placeholder="起个好听的名字吧"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className={`mt-6 inline-flex w-full items-center justify-center rounded-full bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-slate-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 ${focusRing}`}
              >
                {submitting ? (
                  <span className="inline-flex items-center gap-1.5">
                    <svg
                      className="h-4 w-4 animate-spin"
                      viewBox="0 0 24 24"
                      fill="none"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                      />
                    </svg>
                    注册中...
                  </span>
                ) : (
                  "注册"
                )}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
              已有账号？{" "}
              <a
                href="/login"
                className="font-medium text-emerald-600 transition-colors hover:text-emerald-700 dark:text-emerald-500 dark:hover:text-emerald-400"
              >
                登录
              </a>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
