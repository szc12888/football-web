import type { ReactNode } from "react";

export function Card({
  title,
  children,
  footer,
}: {
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-colors dark:border-slate-800 dark:bg-slate-900">
      {title}
      <div className="mt-3 text-slate-600 dark:text-slate-400">{children}</div>
      {footer && <div className="mt-4">{footer}</div>}
    </article>
  );
}
