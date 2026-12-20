/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        fl: {
          ink: "#2b3022",
          cream: "#fff4ec",
          peach: "#f6e6d9",
          forest: "#2F5D3A",
          sage: "#DCE8C6",
          orange: "#FF7A3D",
          gold: "#FFC93C",
          avail: "#4C8C3A",
          res: "#2F7F86",
          urgent: "#C4452D",
          soon: "#E39A1F",
          dark: "#151811",
          darkCard: "#1f2419",
          darkSubtle: "#272e20",
          darkSage: "#222c1c",
        },
      },
      fontFamily: {
        display: ["Anton", "Impact", "sans-serif"],
        sans: ["'Bricolage Grotesque'", "system-ui", "-apple-system", "sans-serif"],
      },
      boxShadow: {
        "fl-sm": "3px 3px 0 var(--shadow-ink)",
        "fl-btn": "4px 4px 0 var(--shadow-ink)",
        "fl-card": "6px 6px 0 var(--shadow-ink)",
        "fl-box": "7px 7px 0 var(--shadow-ink)",
      },
      borderWidth: {
        2.5: "2.5px",
        3: "3px",
      },
      keyframes: {
        "fl-spin": {
          to: { transform: "rotate(360deg)" },
        },
        "fl-marquee": {
          to: { transform: "translateX(-50%)" },
        },
        "fl-pulse": {
          "50%": { transform: "scale(1.07)" },
        },
        "fl-pop": {
          from: { transform: "scale(2.2) rotate(-6deg)", opacity: "0" },
          to: { transform: "scale(1) rotate(-6deg)", opacity: "1" },
        },
      },
      animation: {
        "fl-spin": "fl-spin 6s linear infinite",
        "fl-marquee": "fl-marquee 28s linear infinite",
        "fl-pulse": "fl-pulse 1s ease-in-out infinite",
        "fl-pop": "fl-pop 0.4s ease-out both",
      },
    },
  },
  plugins: [],
};
