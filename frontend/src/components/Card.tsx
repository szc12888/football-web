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
    <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {title}
      <div className="mt-3 text-slate-600">{children}</div>
      {footer && <div className="mt-4">{footer}</div>}
    </article>
  );
}
