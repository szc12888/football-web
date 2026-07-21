import { test, expect } from "@playwright/test";

// AC-17 (home RSC fetch failure) is covered by the unit test
// `frontend/test/app-error.test.tsx` because Playwright `page.route`
// can only intercept browser-originated requests, not the server-side
// RSC fetch that `TournamentsSection` performs against the backend.
// E2E here only covers AC-20 (client-side `MatchListSection` failures).

test("AC-20: match list error shows role=alert and retry recovers", async ({
  page,
}) => {
  let shouldFail = true;
  await page.route("**/api/matches**", async (route) => {
    if (shouldFail) {
      await route.fulfill({
        status: 500,
        body: JSON.stringify({
          error: { code: "INTERNAL_ERROR", message: "boom" },
        }),
      });
    } else {
      await route.continue();
    }
  });
  await page.goto("/tournaments/1");
  // Use .first() because Next.js adds its own `role="alert"` route announcer.
  await expect(page.getByRole("alert").first()).toHaveText(/暂时无法/);
  shouldFail = false;
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.getByText(/红狼/).first()).toBeVisible();
});
