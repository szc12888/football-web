export function EmptyState({ message }: { message: string }) {
  return (
    <p
      role="status"
      className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-slate-600 transition-colors dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400"
    >
      {message}
    </p>
  );
}
