"use client";

import type { ReactNode } from "react";
import { focusRing } from "@/lib/focus-ring";

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  children?: ReactNode;
}

export function ErrorState({ message, onRetry, children }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900 transition-colors dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
    >
      <p className="font-semibold">{message}</p>
      {children}
      {onRetry && (
        <button
          onClick={onRetry}
          className={`mt-4 rounded-full bg-rose-700 px-4 py-2 text-sm font-semibold text-white ${focusRing}`}
        >
          重试
        </button>
      )}
    </div>
  );
}
