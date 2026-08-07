"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { FavoritesSection } from "@/components/FavoritesSection";
import { PredictionsSection } from "@/components/PredictionsSection";
import { ProfileSection } from "@/components/ProfileSection";
import { PredictionStats } from "@/components/PredictionStats";
import { focusRing } from "@/lib/focus-ring";

function PredictionsTabContent() {
  return (
    <div className="space-y-6">
      <PredictionStats />
      <PredictionsSection />
    </div>
  );
}

/** 标签配置数组：新增标签只需加一项（key/label/component），页面骨架不感知具体标签 */
const TABS: Array<{
  key: string;
  label: string;
  component: React.ComponentType;
}> = [
  { key: "profile", label: "基础资料", component: ProfileSection },
  { key: "favorites", label: "我的收藏", component: FavoritesSection },
  { key: "predictions", label: "竞猜数据", component: PredictionsTabContent },
];

const tabClass = (active: boolean) =>
  `h-10 rounded-xl px-4 text-sm font-semibold transition-colors ${active ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"} ${focusRing}`;

export default function MePage() {
  const router = useRouter();
  const { user, loading } = useUser();
  const [activeKey, setActiveKey] = useState(TABS[0].key);

  useEffect(() => {
    if (!loading && !user) router.push("/login");
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16">
        <div className="h-8 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="mt-6 flex gap-6">
          <div className="hidden h-52 w-44 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800 md:block" />
          <div className="h-96 flex-1 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        </div>
      </div>
    );
  }
  if (!user) return null;

  const activeTab = TABS.find((t) => t.key === activeKey) ?? TABS[0];
  const ActiveComponent = activeTab.component;

  return (
    <div className="flex min-h-[calc(100vh-57px)] justify-center bg-slate-50 px-4 py-10 transition-colors dark:bg-slate-950">
      <main className="w-full max-w-5xl">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          个人中心
        </h1>
        <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
          <nav
            role="tablist"
            aria-label="个人中心标签"
            className="flex shrink-0 gap-2 overflow-x-auto pb-1 md:w-44 md:flex-col md:gap-1.5 md:rounded-2xl md:border md:border-slate-200 md:bg-white md:p-2 md:shadow-sm md:dark:border-slate-800 md:dark:bg-slate-900"
          >
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={t.key === activeTab.key}
                onClick={() => setActiveKey(t.key)}
                className={`${tabClass(t.key === activeTab.key)} text-left`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div role="tabpanel" className="min-w-0 flex-1">
            <ActiveComponent />
          </div>
        </div>
      </main>
    </div>
  );
}
