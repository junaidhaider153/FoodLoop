import { ImageResponse } from "next/og";

export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;
export const APPLE_ICON_SIZE = { width: 180, height: 180 } as const;

export function renderOgCard(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#DCE8C6",
          padding: "42px",
          fontFamily: "sans-serif",
        }}
      >
        {/* Hard neo-brutalist offset shadow container */}
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            backgroundColor: "#fff4ec",
            border: "6px solid #2b3022",
            borderRadius: "36px",
            boxShadow: "14px 14px 0 #2b3022",
            padding: "48px 56px",
          }}
        >
          {/* Top Row: Brand Logo + Punjab Pilot Pill */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
              <svg width="78" height="78" viewBox="0 0 64 64">
                <circle cx="32" cy="32" r="24" fill="none" stroke="#2b3022" strokeWidth="14" />
                <circle cx="32" cy="32" r="24" fill="none" stroke="#2F5D3A" strokeWidth="9.5" />
                <path
                  d="M 48.97 15.03 A 24 24 0 0 1 48.97 48.97"
                  fill="none"
                  stroke="#FF7A3D"
                  strokeWidth="9.5"
                />
                <circle cx="32" cy="32" r="6" fill="#FFC93C" stroke="#2b3022" strokeWidth="2.5" />
              </svg>
              <div
                style={{
                  display: "flex",
                  fontSize: "58px",
                  fontWeight: 900,
                  letterSpacing: "-1px",
                  color: "#2b3022",
                }}
              >
                <span>Food</span>
                <span style={{ color: "#2F5D3A" }}>Loop</span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                backgroundColor: "#FFC93C",
                border: "4px solid #2b3022",
                borderRadius: "9999px",
                padding: "10px 26px",
                fontSize: "22px",
                fontWeight: 900,
                color: "#2b3022",
                boxShadow: "5px 5px 0 #2b3022",
                textTransform: "uppercase",
              }}
            >
              PUNJAB PILOT · v1.5
            </div>
          </div>

          {/* Center Headline */}
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "18px",
                fontSize: "84px",
                fontWeight: 900,
                lineHeight: 1,
                letterSpacing: "-2px",
                color: "#2b3022",
              }}
            >
              <span>DON&apos;T BIN IT.</span>
              <span
                style={{
                  backgroundColor: "#FF7A3D",
                  color: "#2b3022",
                  border: "4px solid #2b3022",
                  borderRadius: "18px",
                  padding: "4px 20px",
                }}
              >
                LOOP
              </span>
              <span style={{ color: "#2F5D3A" }}>IT.</span>
            </div>

            <div
              style={{
                display: "flex",
                fontSize: "28px",
                fontWeight: 700,
                color: "#2b3022",
                opacity: 0.88,
              }}
            >
              Concurrency-safe surplus food rescue connecting verified donors &amp; NGOs.
            </div>
          </div>

          {/* Bottom Guarantees Strip */}
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                display: "flex",
                backgroundColor: "#2F5D3A",
                color: "#fff4ec",
                border: "3.5px solid #2b3022",
                borderRadius: "9999px",
                padding: "10px 22px",
                fontSize: "20px",
                fontWeight: 800,
              }}
            >
              0 Double-Bookings
            </div>
            <div
              style={{
                display: "flex",
                backgroundColor: "#f6e6d9",
                color: "#2b3022",
                border: "3.5px solid #2b3022",
                borderRadius: "9999px",
                padding: "10px 22px",
                fontSize: "20px",
                fontWeight: 800,
              }}
            >
              QR + 6-Digit PIN Pickup
            </div>
            <div
              style={{
                display: "flex",
                backgroundColor: "#DCE8C6",
                color: "#2b3022",
                border: "3.5px solid #2b3022",
                borderRadius: "9999px",
                padding: "10px 22px",
                fontSize: "20px",
                fontWeight: 800,
              }}
            >
              English + Urdu RTL
            </div>
          </div>
        </div>
      </div>
    ),
    { ...OG_IMAGE_SIZE }
  );
}

export function renderAppleIcon(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#fff4ec",
          border: "10px solid #2b3022",
          borderRadius: "40px",
        }}
      >
        <svg width="124" height="124" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="23" fill="none" stroke="#2b3022" strokeWidth="14" />
          <circle cx="32" cy="32" r="23" fill="none" stroke="#2F5D3A" strokeWidth="9.5" />
          <path
            d="M 48.26 15.74 A 23 23 0 0 1 48.26 48.26"
            fill="none"
            stroke="#FF7A3D"
            strokeWidth="9.5"
          />
          <circle cx="32" cy="32" r="6" fill="#FFC93C" stroke="#2b3022" strokeWidth="2.5" />
        </svg>
      </div>
    ),
    { ...APPLE_ICON_SIZE }
  );
}
