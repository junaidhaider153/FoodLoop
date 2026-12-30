"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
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
              right: "-6px",
              top: "-16px",
              transform: "rotate(6deg)",
              backgroundColor: "#c4452d",
              color: "#fff4ec",
              border: "2.5px solid #2b3022",
              borderRadius: "9999px",
              padding: "4px 14px",
              fontSize: "13px",
              fontWeight: 800,
              textTransform: "uppercase",
              boxShadow: "3px 3px 0 #2b3022",
            }}
          >
            Something broke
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
                fontSize: "48px",
                lineHeight: 0.95,
                textTransform: "uppercase",
              }}
            >
              FoodLoop hit an unexpected error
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
              {error.message || "Please try reloading the application."}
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
                Try again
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
                Back to home
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
