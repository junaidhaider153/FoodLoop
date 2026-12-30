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
        <main
          style={{
            maxWidth: "560px",
            width: "100%",
            backgroundColor: "#f6e6d9",
            border: "2.5px solid #2b3022",
            borderRadius: "24px",
            padding: "28px",
            boxShadow: "6px 6px 0 #2b3022",
          }}
        >
          <span
            style={{
              display: "inline-block",
              backgroundColor: "#c4452d",
              color: "#fff4ec",
              border: "2px solid #2b3022",
              borderRadius: "9999px",
              padding: "2px 12px",
              fontSize: "12px",
              fontWeight: 800,
              textTransform: "uppercase",
            }}
          >
            Critical Recovery
          </span>
          <h1
            style={{
              margin: "12px 0 8px",
              fontSize: "38px",
              lineHeight: 0.95,
              textTransform: "uppercase",
            }}
          >
            FoodLoop hit an unexpected error
          </h1>
          <p style={{ fontSize: "15px", fontWeight: 600, marginBottom: "20px" }}>
            {error.message || "Please try reloading the application."}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <button
              type="button"
              onClick={reset}
              style={{
                backgroundColor: "#ffc93c",
                color: "#2b3022",
                border: "2.5px solid #2b3022",
                borderRadius: "9999px",
                padding: "10px 20px",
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
                padding: "10px 20px",
                fontWeight: 800,
                textDecoration: "none",
                boxShadow: "4px 4px 0 #2b3022",
              }}
            >
              Back to home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
