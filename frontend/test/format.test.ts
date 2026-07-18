import { describe, test, expect } from "vitest";
import { formatKickoffAt, formatStatus } from "@/lib/format";

describe("formatKickoffAt", () => {
  test("formats ISO to zh-CN Asia/Shanghai", () => {
    const s = formatKickoffAt("2026-08-01T10:00:00Z");
    expect(s).toMatch(/2026/);
    expect(s).toMatch(/08/);
    expect(s).toMatch(/18/); // 18:00 in Asia/Shanghai
  });
});

describe("formatStatus", () => {
  test("maps scheduled/in_progress/finished to Chinese", () => {
    expect(formatStatus("scheduled")).toBe("未开始");
    expect(formatStatus("in_progress")).toBe("进行中");
    expect(formatStatus("finished")).toBe("已结束");
  });
});
