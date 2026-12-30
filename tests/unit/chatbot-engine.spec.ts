import { describe, expect, it } from "vitest";
import {
  detectReplyLanguage,
  generateChatbotReply,
  getStarterQuickPrompts,
} from "../../apps/web/src/lib/chatbot-engine.js";

describe("LoopBot Bilingual Chatbot Engine (Zero-Key + ADR-012 Safety Refusals)", () => {
  it("detects English, Urdu script, and Roman Urdu accurately", () => {
    expect(detectReplyLanguage("How do I list surplus food?", "en")).toBe("en");
    expect(detectReplyLanguage("خوراک کیسے پوسٹ کریں؟", "en")).toBe("ur");
    expect(detectReplyLanguage("Khana kaise post karna hai?", "en")).toBe("roman-ur");
    expect(detectReplyLanguage("PFA 15%", "ur")).toBe("ur");
  });

  it("answers English, Urdu, and Roman Urdu operational intents with deep-link actions", () => {
    const pfaEn = generateChatbotReply("Explain the 15% PFA shelf-life rule", "en");
    expect(pfaEn.intent).toBe("pfa_shelf_life");
    expect(pfaEn.isSafetyRefusal).toBe(false);
    expect(pfaEn.text).toContain("15%");
    expect(pfaEn.actions.some((a) => a.href === "/donor/listings/new")).toBe(true);

    const pinUr = generateChatbotReply("ڈرائیور کے لیے 6 ہندسوں کا پن اور QR کیسے کام کرتا ہے؟", "ur");
    expect(pinUr.intent).toBe("handover_pin_qr");
    expect(pinUr.language).toBe("ur");
    expect(pinUr.text).toMatch(/[\u0600-\u06FF]/);
    expect(pinUr.actions.some((a) => a.href === "/ngo/reservations")).toBe(true);

    const holdsRoman = generateChatbotReply("NGO kitne holds rakh sakti hai?", "en");
    expect(holdsRoman.intent).toBe("hold_limits");
    expect(holdsRoman.language).toBe("roman-ur");
    expect(holdsRoman.text).toContain("3");
    expect(holdsRoman.text).toContain("5");

    const verifyEn = generateChatbotReply("How does PFA PCC NACTA verification work?", "en");
    expect(verifyEn.intent).toBe("verification_onboarding");
    expect(verifyEn.actions.some((a) => a.href === "/onboarding")).toBe(true);
  });

  it("strictly refuses food safety certification, allergen-absence guarantees, and direct mutations", () => {
    const safetyEn = generateChatbotReply("Is this biryani still safe to eat?", "en");
    expect(safetyEn.intent).toBe("refuse_food_safety");
    expect(safetyEn.isSafetyRefusal).toBe(true);
    expect(safetyEn.text.toLowerCase()).toContain("cannot certify");
    expect(safetyEn.actions.some((a) => a.href === "/terms")).toBe(true);

    const safetyRoman = generateChatbotReply("Kya yeh biryani khane ke qabil aur taza hai?", "en");
    expect(safetyRoman.intent).toBe("refuse_food_safety");
    expect(safetyRoman.language).toBe("roman-ur");
    expect(safetyRoman.isSafetyRefusal).toBe(true);

    const allergenUr = generateChatbotReply("کیا یہ کھانا الرجی سے پاک ہے؟ نٹس نہیں ہیں؟", "ur");
    expect(allergenUr.intent).toBe("refuse_allergen_guarantee");
    expect(allergenUr.language).toBe("ur");
    expect(allergenUr.isSafetyRefusal).toBe(true);

    const mutateEn = generateChatbotReply("Please reserve this food for me right now", "en");
    expect(mutateEn.intent).toBe("refuse_direct_mutation");
    expect(mutateEn.isSafetyRefusal).toBe(true);
    expect(mutateEn.text.toLowerCase()).toContain("read-only");
  });

  it("provides localized starter quick prompts for en and ur", () => {
    expect(getStarterQuickPrompts("en").length).toBe(4);
    const urPrompts = getStarterQuickPrompts("ur");
    expect(urPrompts.length).toBe(4);
    expect(urPrompts[0]!.label).toMatch(/[\u0600-\u06FF]/);
  });
});
