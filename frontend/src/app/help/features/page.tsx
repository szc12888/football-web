import Link from "next/link";

const FEATURES = [
  {
    title: "赛程浏览",
    desc: "按日期分组展示全部赛事，支持按赛事阶段、参赛球队、比赛状态多维度筛选与分页加载。",
    points: [
      "状态三态：未开始 / 进行中 / 已结束",
      "筛选器与 URL 同步，刷新不丢失",
      "比赛详情页聚合预测区与评论区",
    ],
  },
  {
    title: "球队体系",
    desc: "球队列表与详情页展示基础信息、参赛阵容、本届赛事全部赛程与近期战绩统计。",
    points: ["球队归属多赛事", "球员名单按位置分组", "近期战绩 W/D/L 徽章"],
  },
  {
    title: "积分榜与对阵图",
    desc: "根据比赛结果自动计算积分与排名，树形可视化展示完整晋级路径。",
    points: [
      "积分、净胜球、进球数三级排序",
      "并列排名处理",
      "已结束比赛标注比分与晋级队伍",
    ],
  },
  {
    title: "比分预测",
    desc: "开赛前提交双方比分预测，开赛时间到自动锁定，完赛后自动比对命中。",
    points: [
      "并发一致性：同一用户同一比赛仅一条预测",
      "开赛后提交被后端拦截",
      "命中 / 未中 / 方向猜对结果展示",
      "预测为含加时的最终比分；点球大战不计入比分（点球决胜场方向按晋级方判定）",
    ],
  },
  {
    title: "评论互动",
    desc: "每场比赛详情页挂载独立评论区，按时间倒序分页展示。",
    points: [
      "游客可浏览公开评论",
      "登录后发布，内容 1-500 字",
      "本人可删除自己的评论，管理员可删除任意评论",
    ],
  },
  {
    title: "收藏与个人中心",
    desc: "收藏比赛与球队，统一入口集中管理收藏与预测记录。",
    points: ["收藏状态实时同步", "预测历史按结果筛选", "昵称与密码管理"],
  },
];

export const metadata = {
  title: "功能介绍 · 赛事平台",
};

export default function HelpFeaturesPage() {
  return (
    <main className="mx-auto max-w-[1080px] px-5 pb-12 pt-7 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500 dark:text-slate-400">
        <Link
          href="/help"
          className="font-medium text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
        >
          帮助中心
        </Link>
        <span aria-hidden="true" className="mx-2">
          /
        </span>
        <span>功能介绍</span>
      </nav>

      <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        功能介绍
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
        平台覆盖「赛程浏览 → 信息查询 → 赛前预测 →
        赛后讨论」完整链路，以下是核心能力一览。
      </p>

      <div className="mt-7 grid gap-5 md:grid-cols-2">
        {FEATURES.map((feature) => (
          <article
            key={feature.title}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="h-1 bg-gradient-to-r from-emerald-600 to-emerald-500" />
            <div className="px-6 pb-6 pt-5">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {feature.title}
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                {feature.desc}
              </p>
              <ul className="mt-3 space-y-1.5">
                {feature.points.map((point) => (
                  <li
                    key={point}
                    className="flex items-start gap-2 text-[13px] text-slate-600 dark:text-slate-300"
                  >
                    <span
                      className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full bg-emerald-600"
                      aria-hidden="true"
                    />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
