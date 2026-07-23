"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { apiPatch } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { UserProfile } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

export default function MePage() {
  const router = useRouter();
  const { user, loading, refetch } = useUser();

  const [nickname, setNickname] = useState(user?.nickname ?? "");
  const [nickSubmitting, setNickSubmitting] = useState(false);
  const [nickError, setNickError] = useState("");
  const [nickSuccess, setNickSuccess] = useState(false);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.push("/login");
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="h-8 w-32 animate-pulse rounded bg-slate-200" />
        <div className="mt-6 space-y-4">
          <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
          <div className="h-56 animate-pulse rounded-2xl bg-slate-100" />
        </div>
      </div>
    );
  }
  if (!user) return null;

  const handleNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickname.trim()) return;
    setNickSubmitting(true);
    setNickError("");
    setNickSuccess(false);
    try {
      await apiPatch<{ data: UserProfile }>("/api/me/profile", {
        nickname: nickname.trim(),
      });
      setNickSuccess(true);
      refetch();
    } catch (err) {
      setNickError(err instanceof ApiError ? err.message : "网络错误");
    } finally {
      setNickSubmitting(false);
    }
  };

  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword || !newPassword) return;
    if (newPassword.length < 8) {
      setPwError("密码至少 8 位");
      return;
    }
    setPwSubmitting(true);
    setPwError("");
    setPwSuccess(false);
    try {
      await apiPatch<{ data: UserProfile }>("/api/me/password", {
        oldPassword,
        newPassword,
      });
      setPwSuccess(true);
      setOldPassword("");
      setNewPassword("");
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : "网络错误");
    } finally {
      setPwSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-57px)] justify-center bg-[#FAFBFC] px-4 py-16">
      <main className="w-full max-w-lg">
        <h1 className="mb-6 text-2xl font-bold tracking-tight text-slate-900">
          个人中心
        </h1>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="h-1 bg-emerald-600" />
          <div className="px-8 pb-6 pt-8">
            <h2 className="text-lg font-semibold text-slate-900">修改昵称</h2>
            <form onSubmit={handleNickname} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="nickname"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  昵称
                </label>
                <input
                  id="nickname"
                  type="text"
                  value={nickname}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    setNickError("");
                    setNickSuccess(false);
                  }}
                  required
                  className={`w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 ${focusRing}`}
                />
              </div>
              {nickError && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3"
                >
                  <p className="text-sm font-medium text-rose-800">
                    {nickError}
                  </p>
                </div>
              )}
              {nickSuccess && (
                <p className="text-sm font-medium text-emerald-700">
                  昵称修改成功
                </p>
              )}
              <button
                type="submit"
                disabled={nickSubmitting}
                className={`rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 ${focusRing}`}
              >
                {nickSubmitting ? "保存中..." : "保存"}
              </button>
            </form>
          </div>
        </section>

        <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="h-1 bg-emerald-600" />
          <div className="px-8 pb-6 pt-8">
            <h2 className="text-lg font-semibold text-slate-900">修改密码</h2>
            <form onSubmit={handlePassword} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="oldPassword"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  旧密码
                </label>
                <input
                  id="oldPassword"
                  type="password"
                  value={oldPassword}
                  onChange={(e) => {
                    setOldPassword(e.target.value);
                    setPwError("");
                    setPwSuccess(false);
                  }}
                  required
                  className={`w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 ${focusRing}`}
                />
              </div>
              <div>
                <label
                  htmlFor="newPassword"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  新密码
                </label>
                <input
                  id="newPassword"
                  type="password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPwError("");
                    setPwSuccess(false);
                  }}
                  required
                  minLength={8}
                  className={`w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 ${focusRing}`}
                />
              </div>
              {pwError && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3"
                >
                  <p className="text-sm font-medium text-rose-800">{pwError}</p>
                </div>
              )}
              {pwSuccess && (
                <p className="text-sm font-medium text-emerald-700">
                  密码修改成功
                </p>
              )}
              <button
                type="submit"
                disabled={pwSubmitting}
                className={`rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 ${focusRing}`}
              >
                {pwSubmitting ? "保存中..." : "保存"}
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
