import { expect, test } from "@playwright/test";

test.describe("LoopBot Bilingual Chatbot Widget (360px Mobile Viewport)", () => {
  test("opens LoopBot, handles quick prompt + custom safety question with action links, and closes cleanly at 360px", async ({
    page,
  }) => {
    await page.goto("/");

    const toggle = page.getByTestId("chatbot-toggle");
    await expect(toggle).toBeVisible();
    await toggle.click();

    const panel = page.getByTestId("chatbot-panel");
    await expect(panel).toBeVisible();

    // Ensure zero horizontal overflow at 360x800 with panel open
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

    // Tap first starter quick prompt ("How to list surplus food?")
    await page.getByTestId("chatbot-quick-0").click();
    await expect(page.getByTestId("chatbot-bot-message").first()).toContainText("45 seconds");
    await expect(page.getByTestId("chatbot-action-link").first()).toBeVisible();

    // Type a safety certification question and verify ADR-012 refusal
    await page.getByTestId("chatbot-input").fill("Is this leftover chicken safe to eat?");
    await page.getByTestId("chatbot-send").click();
    await expect(page.getByTestId("chatbot-bot-message").last()).toContainText("cannot certify");

    // Close cleanly
    await page.getByTestId("chatbot-close").click();
    await expect(panel).toBeHidden();
  });
});
