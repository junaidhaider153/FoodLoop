import type { Metadata } from "next";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import { AppNav } from "@/components/AppNav";
import { AuthProvider } from "@/hooks/use-auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "FoodLoop",
  description: "Concurrency-safe food waste rescue & donation coordination",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body className="min-h-screen bg-white text-neutral-900 antialiased">
        <NextIntlClientProvider messages={messages}>
          <AuthProvider>
            <AppNav />
            {children}
            <footer className="mt-8 border-t p-3 text-center text-xs">
              <div className="mx-auto flex max-w-4xl flex-wrap justify-center gap-4">
                <Link href="/privacy" data-testid="footer-privacy" className="underline">
                  Privacy Notice (PECA)
                </Link>
                <Link href="/terms" data-testid="footer-terms" className="underline">
                  Operational Terms
                </Link>
                <a href="/.well-known/security.txt" className="underline">
                  Security Contact
                </a>
              </div>
            </footer>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
