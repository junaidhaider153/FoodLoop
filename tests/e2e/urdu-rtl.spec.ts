import { expect, test } from "@playwright/test";

const URDU_SCRIPT_RE = /[\u0600-\u06FF]/;

test.describe("Phase 4 T4.4 — Full Urdu RTL Translations & 360px Mobile Viewport Integrity", () => {
  test("renders Urdu script in main h1 across all public, auth, legal & 404 routes with zero horizontal overflow at 360px", async ({
    page,
  }) => {
    await page.goto("/");

    // Default locale MUST stay en / ltr so existing rescue flows stay unmodified
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.getByTestId("nav-help")).toHaveText("Help");

    // Switch to Urdu RTL via header toggle
    await page.getByTestId("locale-switcher").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "ur");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByTestId("nav-help")).toHaveText("مدد");
    await expect(page.getByTestId("nav-login")).toHaveText("لاگ ان");
    await expect(page.getByTestId("footer-help")).toHaveText("رہنمائی اور مدد");

    // Verify actual Urdu script in h1 + zero horizontal overflow across EVERY public/auth/legal/404 route
    const rtlRoutes = [
      "/",
      "/login",
      "/register",
      "/help",
      "/privacy",
      "/terms",
      "/does-not-exist",
    ];

    for (const route of rtlRoutes) {
      await page.goto(route);
      await expect(page.locator("html")).toHaveAttribute("lang", "ur");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

      const h1Text = (await page.locator("h1").first().innerText()).trim();
      expect(
        h1Text,
        `Expected Urdu script in main <h1> on ${route}, got: "${h1Text}"`
      ).toMatch(URDU_SCRIPT_RE);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow detected in RTL on ${route}: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`
      ).toBeLessThanOrEqual(overflow.innerWidth + 1);
    }

    // Switch back to English LTR cleanly
    await page.getByTestId("locale-switcher").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.getByTestId("nav-help")).toHaveText("Help");
  });
});
