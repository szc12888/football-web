import Link from "next/link";
import { focusRing } from "@/lib/focus-ring";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
        比赛不存在
      </h1>
      <p className="mt-2 text-slate-600 dark:text-slate-400">
        该比赛可能已下架或链接有误。
      </p>
      <Link
        href="/"
        className={`mt-6 inline-block rounded-full bg-blue-700 px-4 py-2 text-sm font-semibold text-white dark:bg-emerald-600 ${focusRing}`}
      >
        返回首页
      </Link>
    </main>
  );
}
