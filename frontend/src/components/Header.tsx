"use client";

import { useUser } from "@/lib/auth-context";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { focusRing } from "@/lib/focus-ring";

export function Header() {
  const { user, loading, refetch } = useUser();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error();
    } catch {
      alert("退出登录失败，请重试");
      return;
    }
    refetch();
    router.push("/");
  };

  return (
    <header className="border-b border-slate-200 bg-white transition-colors dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link
          href="/"
          className={`text-lg font-bold text-slate-900 dark:text-white ${focusRing} rounded`}
        >
          赛事平台
        </Link>
        <nav className="flex items-center gap-3 text-sm">
          <ThemeToggle />
          <Link
            href="/teams"
            className={`rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
          >
            球队
          </Link>
          <Link
            href="/players"
            className={`rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
          >
            球员
          </Link>
          <Link
            href="/standings"
            className={`rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
          >
            积分榜
          </Link>
          <Link
            href="/bracket"
            className={`rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
          >
            对阵图
          </Link>
          <Link
            href="/help"
            className={`rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
          >
            帮助
          </Link>
          {loading ? (
            <div className="h-8 w-20 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
          ) : user ? (
            <div className="relative">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className={`rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
              >
                {user.nickname}
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-full z-10 mt-1 w-36 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-800">
                  <button
                    onClick={() => {
                      router.push("/me");
                      setMenuOpen(false);
                    }}
                    className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
                  >
                    个人中心
                  </button>
                  {user.role === "admin" && (
                    <>
                      <div className="px-4 pb-1 pt-2 text-[11px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
                        管理
                      </div>
                      <button
                        onClick={() => {
                          router.push("/admin/matches");
                          setMenuOpen(false);
                        }}
                        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
                      >
                        赛况管理
                      </button>
                      <button
                        onClick={() => {
                          router.push("/admin/teams");
                          setMenuOpen(false);
                        }}
                        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
                      >
                        球队管理
                      </button>
                      <button
                        onClick={() => {
                          router.push("/admin/players");
                          setMenuOpen(false);
                        }}
                        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
                      >
                        球员管理
                      </button>
                      <button
                        onClick={() => {
                          router.push("/admin/import");
                          setMenuOpen(false);
                        }}
                        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
                      >
                        数据导入
                      </button>
                    </>
                  )}
                  <button
                    onClick={handleLogout}
                    className={`block w-full px-4 py-2 text-left text-rose-600 hover:bg-slate-50 dark:text-rose-400 dark:hover:bg-slate-700 ${focusRing}`}
                  >
                    登出
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link
                href="/login"
                className={`rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
              >
                登录
              </Link>
              <Link
                href="/register"
                className={`rounded-full bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 ${focusRing}`}
              >
                注册
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
