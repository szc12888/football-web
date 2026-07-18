import { describe, expect, test } from "vitest";

describe("msw handlers", () => {
  test("GET /api/tournaments returns sample", async () => {
    const r = await fetch("http://localhost:7001/api/tournaments");
    const body = await r.json();
    expect(body.data[0].name).toBe("示例超级杯");
  });

  test("GET /api/matches?status=finished returns 2", async () => {
    const r = await fetch("http://localhost:7001/api/matches?status=finished");
    const body = await r.json();
    expect(body.data.length).toBe(2);
  });

  test("GET /api/tournaments/999 returns 404", async () => {
    const r = await fetch("http://localhost:7001/api/tournaments/999");
    expect(r.status).toBe(404);
    const body = await r.json();
    expect(body.error.code).toBe("TOURNAMENT_NOT_FOUND");
  });
});
