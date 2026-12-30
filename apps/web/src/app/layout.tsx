import type { Metadata } from "next";
import { Anton, Bricolage_Grotesque } from "next/font/google";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import { AppNav } from "@/components/AppNav";
import { PageTransition, ToastProvider } from "@/components/ui";
import { AuthProvider } from "@/hooks/use-auth";
import "./globals.css";

const anton = Anton({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-anton",
  display: "swap",
});

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["400", "600", "800"],
  variable: "--font-bricolage",
  display: "swap",
});

export const metadata: Metadata = {
  title: "FoodLoop — Concurrency-Safe Food Rescue",
  description:
    "Verified food donors and welfare organizations coordinating surplus food rescues in Punjab, Pakistan.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale} className={`${anton.variable} ${bricolage.variable}`}>
      <body className="flex min-h-screen flex-col bg-cream font-sans text-ink antialiased overflow-x-clip">
        <NextIntlClientProvider messages={messages}>
          <AuthProvider>
            <ToastProvider>
              <AppNav />
              <div className="flex-1">
                <PageTransition>{children}</PageTransition>
              </div>
              <footer className="border-t-[3px] border-ink bg-ink px-4 py-5 text-center text-sm font-semibold text-cream">
                <div className="mx-auto flex max-w-[1240px] flex-col items-center justify-between gap-3 sm:flex-row">
                  <p className="font-display text-lg normal-case tracking-wide text-gold">
                    FoodLoop · Punjab Pilot
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-bold">
                    <Link href="/help" data-testid="footer-help" className="underline hover:text-gold">
                      Rescue Guide &amp; Help
                    </Link>
                    <Link
                      href="/privacy"
                      data-testid="footer-privacy"
                      className="underline hover:text-gold"
                    >
                      Privacy Notice (PECA)
                    </Link>
                    <Link
                      href="/terms"
                      data-testid="footer-terms"
                      className="underline hover:text-gold"
                    >
                      Operational Terms
                    </Link>
                    <a
                      href="/.well-known/security.txt"
                      className="underline hover:text-gold"
                    >
                      Security Contact
                    </a>
                  </div>
                </div>
              </footer>
            </ToastProvider>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
