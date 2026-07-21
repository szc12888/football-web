import { Skeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div
      className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"
      aria-label="正在加载赛事"
    >
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-40" />
      ))}
    </div>
  );
}
