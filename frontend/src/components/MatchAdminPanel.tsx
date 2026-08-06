"use client";

import { useState } from "react";
import { useUser } from "@/lib/auth-context";
import { LineupEditor } from "@/components/LineupEditor";
import { focusRing } from "@/lib/focus-ring";
import type { Match } from "@/lib/types";

/** 比赛详情页 admin 操作面板：admin 可见"编辑首发"入口。 */
export function MatchAdminPanel({ match }: { match: Match }) {
  const { user, loading } = useUser();
  const [editorOpen, setEditorOpen] = useState(false);

  if (loading || !user || user.role !== "admin") return null;

  return (
    <>
      <div className="mb-4 flex justify-end">
        <button
          onClick={() => setEditorOpen(true)}
          className={`rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 ${focusRing}`}
        >
          编辑首发
        </button>
      </div>
      {editorOpen && (
        <LineupEditor
          match={match}
          onClose={() => setEditorOpen(false)}
          onSaved={() => setEditorOpen(false)}
        />
      )}
    </>
  );
}
