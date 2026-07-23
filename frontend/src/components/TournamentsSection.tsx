import { apiGet } from "@/lib/api.server";
import type { Tournament } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";

interface TournamentsResponse {
  data: Tournament[];
}

export async function TournamentsSection() {
  const res = await apiGet<TournamentsResponse>("/api/tournaments", {
    revalidate: 60,
  });
  if (res.data.length === 0) {
    return <EmptyState message="暂无赛事" />;
  }
  return (
    <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {res.data.map((t) => (
        <li key={t.id}>
          <a
            href={`/tournaments/${t.id}`}
            aria-label={t.name}
            className={`block hover:shadow-md ${focusRing}`}
          >
            <Card
              title={
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                  {t.name}
                </h3>
              }
            >
              <p>赛季：{t.year}</p>
              {t.country && <p>主办国：{t.country}</p>}
            </Card>
          </a>
        </li>
      ))}
    </ul>
  );
}
