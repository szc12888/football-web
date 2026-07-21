"use client";
import { ErrorState } from "@/components/ErrorState";

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function Error({ error, reset }: ErrorProps) {
  return (
    <ErrorState message="出错了" onRetry={reset}>
      {error.message || "未知错误"}
    </ErrorState>
  );
}
