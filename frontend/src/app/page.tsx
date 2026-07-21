import dynamicImport from "next/dynamic";
import { TournamentsSection } from "@/components/TournamentsSection";
import { Skeleton } from "@/components/Skeleton";

const CourseDashboard = dynamicImport(
  () => import("@/components/course-dashboard").then((m) => m.CourseDashboard),
  {
    loading: () => <Skeleton className="h-48" />,
  },
);

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 py-10 sm:px-10 sm:py-16">
      <header className="mb-14 grid gap-8 border-b border-slate-200 pb-12 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <p className="mb-4 font-mono text-sm font-semibold tracking-[0.2em] text-blue-700 uppercase">
            赛事信息服务平台
          </p>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-slate-950 sm:text-6xl">
            浏览赛事、赛程与球队
          </h1>
        </div>
      </header>

      <section aria-labelledby="tournaments-heading" className="mb-16">
        <h2
          id="tournaments-heading"
          className="mb-6 text-2xl font-bold text-slate-900"
        >
          赛事
        </h2>
        <TournamentsSection />
      </section>

      <section aria-labelledby="dashboard-heading">
        <h2
          id="dashboard-heading"
          className="mb-6 text-2xl font-bold text-slate-900"
        >
          课程模块
        </h2>
        <CourseDashboard />
      </section>

      <footer className="mt-auto pt-16 text-sm text-slate-500">
        Next.js · Midway.js · SQLite · OpenAPI
      </footer>
    </main>
  );
}
