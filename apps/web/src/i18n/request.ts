import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

export const LOCALE_COOKIE_NAME = "foodloop_locale";
export type AppLocale = "en" | "ur";

export default getRequestConfig(async () => {
  let locale: AppLocale = "en";
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
    if (raw === "ur") {
      locale = "ur";
    }
  } catch {
    locale = "en";
  }

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
