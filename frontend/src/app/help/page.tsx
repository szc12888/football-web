import Link from "next/link";
import { focusRing } from "@/lib/focus-ring";

const ROLES = [
  {
    name: "游客",
    desc: "无需登录，浏览赛程、球队、积分榜、对阵图与公开评论",
  },
  {
    name: "注册用户",
    desc: "收藏比赛与球队、提交比分预测、发布评论、管理个人信息",
  },
  {
    name: "管理员",
    desc: "录入比赛结果、维护球队与赛程、管理违规评论",
  },
];

const ENTRIES = [
  {
    title: "功能介绍",
    desc: "浏览赛程、球队、积分榜、对阵图，参与预测与评论，收藏心仪的球队与比赛",
    href: "/help/features",
  },
  {
    title: "MCP 接入",
    desc: "将平台 API 封装为 MCP 工具，支持 opencode、WorkBuddy 等 AI 客户端自然语言调用",
    href: "/help/mcp",
  },
  {
    title: "快速上手",
    desc: "演示账号 alice / alice12345（普通用户）与 admin / admin12345（管理员），后端默认 :7001；内置 2026 世界杯真实赛果演示数据",
    href: "/login",
  },
];

export const metadata = {
  title: "帮助中心 · 赛事平台",
};

export default function HelpPage() {
  return (
    <main className="mx-auto max-w-[1080px] px-5 pb-12 pt-7 sm:px-6">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
        <div className="px-6 pb-6 pt-8 sm:px-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            帮助中心
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            赛事信息服务平台（Project_A）：面向足球赛事的垂直信息服务平台，提供赛程浏览、球队查询、
            积分榜与对阵图、赛前预测、赛后讨论的完整体验。本页介绍平台能力与 AI
            接入方式。平台内置 2026 世界杯真实赛果（含加时与点球决胜）演示数据。
          </p>
        </div>
      </section>

      <section className="mt-7">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          用户角色
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {ROLES.map((role) => (
            <article
              key={role.name}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
              <div className="px-5 pb-5 pt-4">
                <h3 className="font-bold text-slate-900 dark:text-white">
                  {role.name}
                </h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {role.desc}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-7">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          从这里开始
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {ENTRIES.map((entry) => (
            <Link
              key={entry.title}
              href={entry.href}
              className={`group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors hover:border-emerald-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-500 ${focusRing}`}
            >
              <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
              <div className="px-5 pb-5 pt-4">
                <h3 className="font-bold text-slate-900 group-hover:text-emerald-700 dark:text-white dark:group-hover:text-emerald-400">
                  {entry.title}
                </h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {entry.desc}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-7">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          核心入口
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            ["赛程", "/"],
            ["球队", "/teams"],
            ["积分榜", "/standings"],
            ["对阵图", "/bracket"],
          ].map(([name, href]) => (
            <Link
              key={name}
              href={href}
              className={`rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-400 ${focusRing}`}
            >
              {name}
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
