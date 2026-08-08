import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-[calc(100vh-57px)] items-center justify-center bg-slate-50 px-4 transition-colors dark:bg-slate-950">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 bg-emerald-600" />
        <div className="px-8 pb-6 pt-8">
          <p className="text-sm font-semibold text-emerald-600">404</p>
          <h1 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            页面不存在
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            你访问的页面不存在或已被移除，请检查链接后重试。
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
          >
            返回首页
          </Link>
        </div>
      </div>
    </main>
  );
}
