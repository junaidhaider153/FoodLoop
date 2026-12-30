import { expect, test } from "@playwright/test";

test.describe("Phase 4 T4.4 — Urdu RTL Catalogue & 360px Mobile Viewport Integrity", () => {
  test("switches cleanly between EN (LTR) and Urdu (RTL), persists across reload, and keeps zero horizontal overflow at 360px", async ({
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

    // Verify SSR cookie persistence across reload & zero horizontal overflow across key routes at 360x800
    for (const route of ["/", "/help", "/login", "/privacy"]) {
      await page.goto(route);
      await expect(page.locator("html")).toHaveAttribute("lang", "ur");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow detected in RTL on ${route}: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`
      ).toBeLessThanOrEqual(overflow.innerWidth + 1);
    }

    // Switch back to English LTR
    await page.getByTestId("locale-switcher").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.getByTestId("nav-help")).toHaveText("Help");
  });
});
