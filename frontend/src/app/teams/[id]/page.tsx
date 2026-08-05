import { Suspense } from "react";
import { notFound } from "next/navigation";
import { apiGet } from "@/lib/api.server";
import { ApiError } from "@/lib/api-error";
import type { Team } from "@/lib/types";
import { MatchListSection } from "@/components/MatchListSection";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Skeleton } from "@/components/Skeleton";

export default async function TeamDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let team: Team;
  try {
    const res = await apiGet<{ data: Team }>(`/api/teams/${id}`, {
      revalidate: 30,
    });
    team = res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  return (
    <main className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-16">
      <header className="mb-10 border-b border-slate-200 pb-8 dark:border-slate-800">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
              {team.name}
            </h1>
            <p className="mt-2 text-slate-600 dark:text-slate-400">
              简称：{team.shortName}
              {team.logoUrl && ` · 徽标：${team.logoUrl}`}
            </p>
          </div>
          <FavoriteButton type="team" targetId={team.id} />
        </div>
      </header>
      <section aria-labelledby="matches-heading">
        <h2
          id="matches-heading"
          className="mb-6 text-2xl font-bold text-slate-900 dark:text-white"
        >
          比赛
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
          <MatchListSection teamId={id} />
        </Suspense>
      </section>
    </main>
  );
}
