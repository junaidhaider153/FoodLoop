import { useTranslations } from "next-intl";

export default function HomePage() {
  const t = useTranslations("app");
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">{t("name")}</h1>
      <p className="mt-2 text-sm text-neutral-600">{t("tagline")}</p>
    </main>
  );
}
