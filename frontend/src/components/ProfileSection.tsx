"use client";

import { useRef, useState } from "react";
import { useUser } from "@/lib/auth-context";
import { apiPatch } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { UserProfile } from "@/lib/types";
import { PhotoAvatar } from "./PhotoAvatar";
import { focusRing } from "@/lib/focus-ring";

const inputClass = `w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500 ${focusRing}`;

const MAX_AVATAR_SIZE = 2 * 1024 * 1024;
const MAX_BIO_LENGTH = 200;

/**
 * 徽章配置（可扩展数组）：新增徽章只需加一项并补 visible 条件，
 * 页面渲染处自动过滤显示。预留"竞猜成就"位：
 * { key: "achievement", label: "预测达人", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300", visible: (u) => false }
 */
const BADGES: Array<{
  key: string;
  label: string;
  className: string;
  visible: (user: UserProfile) => boolean;
}> = [
  {
    key: "role-admin",
    label: "管理员",
    className:
      "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
    visible: (u) => u.role === "admin",
  },
  {
    key: "role-user",
    label: "注册用户",
    className:
      "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    visible: (u) => u.role === "user",
  },
];

export function ProfileSection() {
  const { user, refetch } = useUser();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [nickname, setNickname] = useState(user?.nickname ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [profileSubmitting, setProfileSubmitting] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileSuccess, setProfileSuccess] = useState(false);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState(false);

  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [avatarSuccess, setAvatarSuccess] = useState(false);

  if (!user) return null;

  const handleProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextNickname = nickname.trim();
    const nextBio = bio.trim();
    if (nextBio.length > MAX_BIO_LENGTH) {
      setProfileError(`简介最多 ${MAX_BIO_LENGTH} 字`);
      return;
    }
    // 部分更新：仅提交与当前用户不一致的字段
    const body: { nickname?: string; bio?: string | null } = {};
    if (nextNickname !== user.nickname) body.nickname = nextNickname;
    if (nextBio !== (user.bio ?? "")) body.bio = nextBio ? nextBio : null;
    if (Object.keys(body).length === 0) return;
    setProfileSubmitting(true);
    setProfileError("");
    setProfileSuccess(false);
    try {
      await apiPatch<{ data: UserProfile }>("/api/me/profile", body);
      setProfileSuccess(true);
      refetch();
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : "网络错误");
    } finally {
      setProfileSubmitting(false);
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

  const handleAvatarFile = async (file: File | undefined) => {
    if (!file) return;
    setAvatarError("");
    setAvatarSuccess(false);
    if (!file.type.startsWith("image/")) {
      setAvatarError("仅支持图片文件（jpg/png/webp/gif）");
      return;
    }
    if (file.size > MAX_AVATAR_SIZE) {
      setAvatarError("图片大小不能超过 2MB");
      return;
    }
    const fd = new FormData();
    fd.append("file", file);
    setAvatarUploading(true);
    try {
      // multipart 上传：不手动设置 Content-Type，浏览器自动带 boundary
      const res = await fetch("/api/me/avatar", { method: "POST", body: fd });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new ApiError(
          res.status,
          body?.error?.code,
          body?.error?.message ?? "头像上传失败",
        );
      }
      setAvatarSuccess(true);
      refetch();
    } catch (err) {
      setAvatarError(
        err instanceof ApiError ? err.message : "头像上传失败，请重试",
      );
    } finally {
      setAvatarUploading(false);
    }
  };

  const registeredAt = new Date(user.createdAt).toLocaleDateString("zh-CN");

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors dark:border-slate-800 dark:bg-slate-900">
      <div className="h-1 bg-emerald-600" />
      <div className="px-6 pb-6 pt-6 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex-none">
            <PhotoAvatar
              name={user.nickname || user.username}
              photoUrl={user.avatarUrl}
              size="lg"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xl font-bold text-slate-900 dark:text-white">
                {user.nickname || user.username}
              </span>
              {BADGES.filter((b) => b.visible(user)).map((b) => (
                <span
                  key={b.key}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${b.className}`}
                >
                  {b.label}
                </span>
              ))}
            </div>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                用户名
              </span>
              ：{user.username}
            </p>
            <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
              注册于 {registeredAt}
            </p>
            <div className="mt-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarUploading}
                className={`rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 ${focusRing}`}
              >
                {avatarUploading ? "上传中..." : "更换头像"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                aria-label="选择头像图片"
                className="sr-only"
                onChange={(e) => {
                  handleAvatarFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
            {avatarError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 dark:border-rose-800 dark:bg-rose-950/30"
              >
                <p className="text-sm font-medium text-rose-800 dark:text-rose-300">
                  {avatarError}
                </p>
              </div>
            )}
            {avatarSuccess && (
              <p className="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                头像已更新
              </p>
            )}
          </div>
        </div>

        <form
          onSubmit={handleProfile}
          className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800"
        >
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            基本资料
          </h2>
          <div>
            <label
              htmlFor="nickname"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              昵称
            </label>
            <input
              id="nickname"
              type="text"
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                setProfileError("");
                setProfileSuccess(false);
              }}
              required
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor="bio"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              简介
            </label>
            <textarea
              id="bio"
              rows={3}
              maxLength={MAX_BIO_LENGTH}
              value={bio}
              onChange={(e) => {
                setBio(e.target.value);
                setProfileError("");
                setProfileSuccess(false);
              }}
              placeholder="介绍一下自己（最多 200 字，留空则清除）"
              className={inputClass}
            />
          </div>
          {profileError && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 dark:border-rose-800 dark:bg-rose-950/30"
            >
              <p className="text-sm font-medium text-rose-800 dark:text-rose-300">
                {profileError}
              </p>
            </div>
          )}
          {profileSuccess && (
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
              资料保存成功
            </p>
          )}
          <button
            type="submit"
            disabled={profileSubmitting}
            className={`rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 ${focusRing}`}
          >
            {profileSubmitting ? "保存中..." : "保存资料"}
          </button>
        </form>

        <form
          onSubmit={handlePassword}
          className="mt-6 space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800"
        >
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            修改密码
          </h2>
          <div>
            <label
              htmlFor="oldPassword"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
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
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor="newPassword"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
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
              className={inputClass}
            />
          </div>
          {pwError && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 dark:border-rose-800 dark:bg-rose-950/30"
            >
              <p className="text-sm font-medium text-rose-800 dark:text-rose-300">
                {pwError}
              </p>
            </div>
          )}
          {pwSuccess && (
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
              密码修改成功
            </p>
          )}
          <button
            type="submit"
            disabled={pwSubmitting}
            className={`rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 ${focusRing}`}
          >
            {pwSubmitting ? "保存中..." : "保存密码"}
          </button>
        </form>
      </div>
    </section>
  );
}
