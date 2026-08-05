import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import type { Tournament } from "@/lib/types";
import { MatchListSection } from "@/components/MatchListSection";
import { Skeleton } from "@/components/Skeleton";

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let tournament: Tournament;
  try {
    const res = await apiGet<{ data: Tournament }>(`/api/tournaments/${id}`, {
      revalidate: 30,
    });
    tournament = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  let firstStage = "Group A";
  try {
    const stagesRes = await apiGet<{ data: string[] }>(
      `/api/tournaments/stages?tournamentId=${id}`,
      { revalidate: 30 },
    );
    if (stagesRes.data.length > 0) {
      firstStage = stagesRes.data[0];
    }
  } catch {
    // fallback to default
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <header className="mb-10 border-b border-slate-200 pb-8 dark:border-slate-800">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
          {tournament.name}
        </h1>
        <p className="mt-2 text-slate-600 dark:text-slate-400">
          赛季：{tournament.year}
          {tournament.country && ` · 主办国：${tournament.country}`}
        </p>
        <Link
          href={`/standings?tournamentId=${id}&stage=${encodeURIComponent(firstStage)}`}
          className="mt-4 inline-block rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          查看积分榜
        </Link>
        <Link
          href={`/bracket?tournamentId=${id}`}
          className="mt-4 inline-block rounded-full border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-600 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-500 dark:hover:bg-emerald-500/10"
        >
          查看对阵图
        </Link>
      </header>
      <section aria-labelledby="schedule-heading">
        <h2
          id="schedule-heading"
          className="mb-6 text-2xl font-bold text-slate-900 dark:text-white"
        >
          赛程
        </h2>
        <Suspense
          fallback={
            <div className="grid gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          }
        >
          <MatchListSection tournamentId={id} />
        </Suspense>
      </section>
    </main>
  );
}
