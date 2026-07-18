import { describe, test, expect } from "vitest";

describe("vitest smoke", () => {
  test("jsdom + fetch available", () => {
    expect(typeof fetch).toBe("function");
    expect(document).toBeDefined();
  });
});
