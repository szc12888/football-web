import { CopyButton } from "@/components/CopyButton";

export function CodeBlock({ code, title }: { code: string; title?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-slate-700">
      <div className="flex items-center justify-between border-b border-slate-700/60 px-4 py-2">
        {title ? (
          <span className="text-xs font-medium text-slate-400">{title}</span>
        ) : (
          <span />
        )}
        <CopyButton text={code} />
      </div>
      <pre className="overflow-x-auto px-4 py-3 text-[13px] leading-relaxed text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}
