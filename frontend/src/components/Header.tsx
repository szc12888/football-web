"use client";

import { useUser } from "@/lib/auth-context";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { focusRing } from "@/lib/focus-ring";

export function Header() {
  const { user, loading, refetch } = useUser();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    refetch();
    router.push("/");
  };

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link
          href="/"
          className={`text-lg font-bold text-slate-900 ${focusRing} rounded`}
        >
          赛事平台
        </Link>
        <nav className="flex items-center gap-3 text-sm">
          {loading ? (
            <div className="h-8 w-20 animate-pulse rounded bg-slate-200" />
          ) : user ? (
            <div className="relative">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className={`rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 ${focusRing}`}
              >
                {user.nickname}
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-full mt-1 w-36 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                  <button
                    onClick={() => {
                      router.push("/me");
                      setMenuOpen(false);
                    }}
                    className={`block w-full px-4 py-2 text-left hover:bg-slate-50 ${focusRing}`}
                  >
                    个人中心
                  </button>
                  <button
                    onClick={handleLogout}
                    className={`block w-full px-4 py-2 text-left text-rose-600 hover:bg-slate-50 ${focusRing}`}
                  >
                    登出
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <a
                href="/login"
                className={`rounded-full px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 ${focusRing}`}
              >
                登录
              </a>
              <a
                href="/register"
                className={`rounded-full bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800 ${focusRing}`}
              >
                注册
              </a>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
