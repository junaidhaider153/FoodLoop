import type { Metadata } from "next";
import { Anton, Bricolage_Grotesque, Noto_Naskh_Arabic } from "next/font/google";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppNav } from "@/components/AppNav";
import { FoodLoopChatbot, PageTransition, ToastProvider } from "@/components/ui";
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

const notoNaskhArabic = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  weight: ["400", "600", "700"],
  variable: "--font-urdu",
  display: "swap",
});

function resolveMetadataBase(): URL {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return new URL(explicit);
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) return new URL(`https://${vercelProd}`);
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return new URL(`https://${vercelUrl}`);
  return new URL("http://localhost:3000");
}

const SITE_TITLE = "FoodLoop — Concurrency-Safe Food Rescue";
const SITE_DESCRIPTION =
  "Open-source, concurrency-safe surplus food rescue and donation coordination connecting verified food donors with verified NGOs in Punjab, Pakistan.";

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: SITE_TITLE,
    template: "%s | FoodLoop",
  },
  description: SITE_DESCRIPTION,
  applicationName: "FoodLoop",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
  openGraph: {
    type: "website",
    siteName: "FoodLoop",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();
  const tApp = await getTranslations("app");
  const tFooter = await getTranslations("footer");
  const dir = locale === "ur" ? "rtl" : "ltr";

  return (
    <html
      lang={locale}
      dir={dir}
      className={`${anton.variable} ${bricolage.variable} ${notoNaskhArabic.variable}`}
    >
      <body className="flex min-h-screen flex-col bg-cream font-sans text-ink antialiased overflow-x-clip">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AuthProvider>
            <ToastProvider>
              <AppNav />
              <div className="flex-1">
                <PageTransition>{children}</PageTransition>
              </div>
              <footer className="border-t-[3px] border-ink bg-ink px-4 py-5 text-center text-sm font-semibold text-cream">
                <div className="mx-auto flex max-w-[1240px] flex-col items-center justify-between gap-3 sm:flex-row">
                  <p className="font-display text-lg normal-case tracking-wide text-gold">
                    {tApp("pilotBadge")}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-bold">
                    <Link href="/help" data-testid="footer-help" className="underline hover:text-gold">
                      {tFooter("help")}
                    </Link>
                    <Link
                      href="/privacy"
                      data-testid="footer-privacy"
                      className="underline hover:text-gold"
                    >
                      {tFooter("privacy")}
                    </Link>
                    <Link
                      href="/terms"
                      data-testid="footer-terms"
                      className="underline hover:text-gold"
                    >
                      {tFooter("terms")}
                    </Link>
                    <a
                      href="/.well-known/security.txt"
                      className="underline hover:text-gold"
                    >
                      {tFooter("security")}
                    </a>
                  </div>
                </div>
              </footer>
              <FoodLoopChatbot />
            </ToastProvider>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
