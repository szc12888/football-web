"use client";

import { useUser } from "@/lib/auth-context";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { focusRing } from "@/lib/focus-ring";

const navLinkClass = `rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`;

export function Header() {
  const { user, loading, refetch } = useUser();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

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

  const go = (href: string) => {
    setNavOpen(false);
    setMenuOpen(false);
    router.push(href);
  };

  const adminItems = (
    <>
      <div className="px-4 pb-1 pt-2 text-[11px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
        管理
      </div>
      <button
        onClick={() => go("/admin/matches")}
        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
      >
        赛况管理
      </button>
      <button
        onClick={() => go("/admin/teams")}
        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
      >
        球队管理
      </button>
      <button
        onClick={() => go("/admin/players")}
        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
      >
        球员管理
      </button>
      <button
        onClick={() => go("/admin/import")}
        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
      >
        数据导入
      </button>
    </>
  );

  const userDropdown = (
    <div className="absolute right-0 top-full z-10 mt-1 w-36 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-800">
      <button
        onClick={() => go("/me")}
        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
      >
        个人中心
      </button>
      {user?.role === "admin" && adminItems}
      <button
        onClick={handleLogout}
        className={`block w-full px-4 py-2 text-left text-rose-600 hover:bg-slate-50 dark:text-rose-400 dark:hover:bg-slate-700 ${focusRing}`}
      >
        登出
      </button>
    </div>
  );

  const userPanel = (
    <>
      <div className="px-4 pb-1 pt-2 text-[11px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
        {user?.nickname}
      </div>
      <button
        onClick={() => go("/me")}
        className={`block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
      >
        个人中心
      </button>
      {user?.role === "admin" && adminItems}
      <button
        onClick={handleLogout}
        className={`block w-full px-4 py-2 text-left text-rose-600 hover:bg-slate-50 dark:text-rose-400 dark:hover:bg-slate-700 ${focusRing}`}
      >
        登出
      </button>
    </>
  );

  return (
    <header className="border-b border-slate-200 bg-white transition-colors dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
        <Link
          href="/"
          className={`text-lg font-bold text-slate-900 dark:text-white ${focusRing} rounded`}
        >
          赛事平台
        </Link>

        {/* 桌面导航：md 及以上宽度显示完整导航 */}
        <nav className="hidden items-center gap-3 text-sm md:flex">
          <ThemeToggle />
          <Link href="/teams" className={navLinkClass}>
            球队
          </Link>
          <Link href="/players" className={navLinkClass}>
            球员
          </Link>
          <Link href="/standings" className={navLinkClass}>
            积分榜
          </Link>
          <Link href="/bracket" className={navLinkClass}>
            对阵图
          </Link>
          <Link href="/help" className={navLinkClass}>
            帮助
          </Link>
          {loading ? (
            <div className="h-8 w-20 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
          ) : user ? (
            <div className="relative">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className={navLinkClass}
              >
                {user.nickname}
              </button>
              {menuOpen && userDropdown}
            </div>
          ) : (
            <>
              <Link href="/login" className={navLinkClass}>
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

        {/* 移动端：主题切换 + 汉堡按钮 */}
        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            aria-label="打开导航菜单"
            aria-expanded={navOpen}
            onClick={() => setNavOpen((v) => !v)}
            className={`rounded-full p-2 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              {navOpen ? (
                <path d="M6 6l12 12M18 6L6 18" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* 移动端导航面板：汉堡展开后显示 */}
      {navOpen && (
        <nav
          aria-label="导航菜单"
          className="border-t border-slate-200 px-4 py-2 text-sm md:hidden dark:border-slate-800"
        >
          <div className="flex flex-col gap-1">
            <Link
              href="/teams"
              onClick={() => setNavOpen(false)}
              className={navLinkClass}
            >
              球队
            </Link>
            <Link
              href="/players"
              onClick={() => setNavOpen(false)}
              className={navLinkClass}
            >
              球员
            </Link>
            <Link
              href="/standings"
              onClick={() => setNavOpen(false)}
              className={navLinkClass}
            >
              积分榜
            </Link>
            <Link
              href="/bracket"
              onClick={() => setNavOpen(false)}
              className={navLinkClass}
            >
              对阵图
            </Link>
            <Link
              href="/help"
              onClick={() => setNavOpen(false)}
              className={navLinkClass}
            >
              帮助
            </Link>
            {loading ? (
              <div className="h-8 w-20 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
            ) : user ? (
              userPanel
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setNavOpen(false)}
                  className={navLinkClass}
                >
                  登录
                </Link>
                <Link
                  href="/register"
                  onClick={() => setNavOpen(false)}
                  className={`rounded-full bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 ${focusRing}`}
                >
                  注册
                </Link>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
