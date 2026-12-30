"use client";

import { useEffect, useState } from "react";

function readLocaleCookie(): "en" | "ur" {
  if (typeof document === "undefined") return "en";
  return document.cookie.includes("foodloop_locale=ur") ? "ur" : "en";
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [locale, setLocale] = useState<"en" | "ur">("en");

  useEffect(() => {
    setLocale(readLocaleCookie());
  }, []);

  const isUr = locale === "ur";
  const copy = isUr
    ? {
        stamp: "خرابی پیش آگئی",
        heading: "فوڈ لوپ میں غیر متوقع خرابی پیش آگئی",
        fallback: "براہ کرم ایپ کو دوبارہ لوڈ کرنے کی کوشش کریں۔",
        tryAgain: "دوبارہ کوشش کریں",
        backHome: "ہوم پیج پر واپس",
      }
    : {
        stamp: "Something broke",
        heading: "FoodLoop hit an unexpected error",
        fallback: "Please try reloading the application.",
        tryAgain: "Try again",
        backHome: "Back to home",
      };

  return (
    <html lang={locale} dir={isUr ? "rtl" : "ltr"}>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          backgroundColor: "#fff4ec",
          color: "#2b3022",
          fontFamily: "system-ui, -apple-system, sans-serif",
          display: "grid",
          placeItems: "center",
          padding: "24px",
        }}
      >
        <main style={{ maxWidth: "600px", width: "100%", position: "relative" }}>
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              insetInlineEnd: "-6px",
              top: "-16px",
              transform: "rotate(6deg)",
              backgroundColor: "#c4452d",
              color: "#fff4ec",
              border: "2.5px solid #2b3022",
              borderRadius: "9999px",
              padding: "4px 14px",
              fontSize: "13px",
              fontWeight: 800,
              textTransform: isUr ? "none" : "uppercase",
              boxShadow: "3px 3px 0 #2b3022",
            }}
          >
            {copy.stamp}
          </span>
          <div
            style={{
              backgroundColor: "#ff7a3d",
              border: "2.5px solid #2b3022",
              borderRadius: "28px",
              padding: "32px",
              boxShadow: "7px 7px 0 #2b3022",
            }}
          >
            <h1
              style={{
                margin: "0 0 12px",
                fontSize: isUr ? "38px" : "48px",
                lineHeight: isUr ? 1.25 : 0.95,
                textTransform: isUr ? "none" : "uppercase",
              }}
            >
              {copy.heading}
            </h1>
            <p
              style={{
                backgroundColor: "#fff4ec",
                border: "2px solid #2b3022",
                borderRadius: "16px",
                padding: "12px 14px",
                fontSize: "15px",
                fontWeight: 700,
                marginBottom: "22px",
              }}
            >
              {error.message || copy.fallback}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
              <button
                type="button"
                onClick={reset}
                style={{
                  backgroundColor: "#ffc93c",
                  color: "#2b3022",
                  border: "2.5px solid #2b3022",
                  borderRadius: "9999px",
                  padding: "12px 24px",
                  fontWeight: 800,
                  cursor: "pointer",
                  boxShadow: "4px 4px 0 #2b3022",
                }}
              >
                {copy.tryAgain}
              </button>
              <a
                href="/"
                style={{
                  backgroundColor: "#fff4ec",
                  color: "#2b3022",
                  border: "2.5px solid #2b3022",
                  borderRadius: "9999px",
                  padding: "12px 24px",
                  fontWeight: 800,
                  textDecoration: "none",
                  boxShadow: "4px 4px 0 #2b3022",
                }}
              >
                {copy.backHome}
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
