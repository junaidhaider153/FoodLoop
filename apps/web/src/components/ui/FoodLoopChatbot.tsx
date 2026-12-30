"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  generateChatbotReply,
  getStarterQuickPrompts,
  type ChatbotAction,
  type ChatbotLocale,
} from "@/lib/chatbot-engine";

interface ChatMessage {
  id: string;
  role: "user" | "bot";
  text: string;
  isSafetyRefusal?: boolean;
  actions?: ChatbotAction[];
}

/**
 * Floating neo-brutalist bilingual LoopBot widget:
 * - Zero external API keys required; runs 100% client-side with strict ADR-012 safety boundaries.
 * - Uses logical `end-3` positioning (bottom-right in LTR, bottom-left in RTL) and stays compact when closed.
 */
export function FoodLoopChatbot() {
  const locale = (useLocale() === "ur" ? "ur" : "en") as ChatbotLocale;
  const t = useTranslations("chatbot");

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const quickPrompts = getStarterQuickPrompts(locale);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const sendPrompt = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const reply = generateChatbotReply(trimmed, locale);
    const stamp = Date.now();
    setMessages((prev) => [
      ...prev,
      { id: `u-${stamp}`, role: "user", text: trimmed },
      {
        id: `b-${stamp + 1}`,
        role: "bot",
        text: reply.text,
        isSafetyRefusal: reply.isSafetyRefusal,
        actions: reply.actions,
      },
    ]);
    setInput("");
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendPrompt(input);
  };

  return (
    <>
      {/* Floating compact toggle pill — bottom-right in LTR, bottom-left in RTL */}
      <button
        type="button"
        data-testid="chatbot-toggle"
        aria-expanded={open}
        aria-label={open ? t("closeAria") : t("openAria")}
        onClick={() => setOpen((prev) => !prev)}
        className="brutal-press fixed bottom-3 end-3 z-40 inline-flex items-center gap-2 rounded-full border-[2.5px] border-ink bg-gold px-3.5 py-2 text-xs font-extrabold text-ink cursor-pointer"
      >
        <span
          aria-hidden="true"
          className="grid h-5 w-5 place-items-center rounded-full border-2 border-ink bg-forest text-[10px] font-black text-gold"
        >
          ?
        </span>
        <span>{t("toggleLabel")}</span>
      </button>

      {open && (
        <section
          role="dialog"
          aria-label={t("title")}
          data-testid="chatbot-panel"
          className="fixed bottom-16 end-2 z-50 flex max-h-[min(78vh,540px)] w-[calc(100vw-16px)] max-w-[360px] flex-col overflow-hidden rounded-[24px] border-[2.5px] border-ink bg-cream shadow-brutal-xl animate-fl-drawer-in"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b-[2.5px] border-ink bg-forest px-4 py-3 text-cream">
            <div>
              <h2 className="text-xl leading-tight text-gold">{t("title")}</h2>
              <p className="text-[11px] font-bold text-cream/85">{t("subtitle")}</p>
            </div>
            <button
              type="button"
              data-testid="chatbot-close"
              aria-label={t("closeAria")}
              onClick={() => setOpen(false)}
              className="brutal-press-sm rounded-full border-2 border-ink bg-cream px-2.5 py-1 text-xs font-extrabold text-ink cursor-pointer"
            >
              ✕
            </button>
          </div>

          {/* Messages + Starter Quick Prompts */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3.5">
            <div className="rounded-[18px] border-2 border-ink bg-sage p-3 text-xs font-bold leading-relaxed text-ink">
              {t("welcome")}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {quickPrompts.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`chatbot-quick-${idx}`}
                  onClick={() => sendPrompt(item.prompt)}
                  className="brutal-press-sm rounded-full border-2 border-ink bg-gold px-2.5 py-1 text-[11px] font-extrabold text-ink cursor-pointer text-start"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {messages.map((msg) => (
              <div
                key={msg.id}
                data-testid={msg.role === "bot" ? "chatbot-bot-message" : "chatbot-user-message"}
                className={
                  msg.role === "user"
                    ? "ms-8 rounded-[18px] border-2 border-ink bg-forest px-3 py-2 text-xs font-bold text-cream"
                    : [
                        "me-4 space-y-2 rounded-[18px] border-2 border-ink px-3 py-2.5 text-xs font-bold leading-relaxed text-ink",
                        msg.isSafetyRefusal ? "bg-peach" : "bg-white",
                      ].join(" ")
                }
              >
                <p>{msg.text}</p>
                {msg.actions && msg.actions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {msg.actions.map((action, idx) => (
                      <Link
                        key={`${msg.id}-${action.href}-${idx}`}
                        href={action.href}
                        data-testid="chatbot-action-link"
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center rounded-full border-2 border-ink bg-orange px-2.5 py-0.5 text-[11px] font-extrabold text-ink no-underline hover:bg-gold"
                      >
                        {action.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Input Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-1.5 border-t-[2.5px] border-ink bg-peach p-3"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                data-testid="chatbot-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t("inputPlaceholder")}
                className="min-w-0 flex-1 rounded-[14px] border-2 border-ink bg-white px-3 py-2 text-xs font-bold text-ink placeholder:text-ink/50"
              />
              <button
                type="submit"
                data-testid="chatbot-send"
                disabled={!input.trim()}
                className="brutal-press-sm shrink-0 rounded-full border-2 border-ink bg-forest px-3.5 py-2 text-xs font-extrabold text-cream cursor-pointer disabled:opacity-50"
              >
                {t("send")}
              </button>
            </div>
            <p className="text-[10px] font-bold text-ink/75">{t("safetyNote")}</p>
          </form>
        </section>
      )}
    </>
  );
}
