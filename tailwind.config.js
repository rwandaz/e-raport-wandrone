/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        wan: {
          ink: "#0F172A",
          slate: "#475569",
          line: "#E2E8F0",
          mist: "#F8FAFC",
          teal: "#14B8A6",
          tealDeep: "#0F766E",
          tealHover: "#0D9488",
          tealDown: "#0F766E",
          inkDark: "#F1F5F9",
          mutedDark: "#64748B",
        },
      },
      fontFamily: {
        display: [
          '"Plus Jakarta Sans"',
          '"Inter"',
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        sans: [
          '"Inter"',
          '"Plus Jakarta Sans"',
          "system-ui",
          "-apple-system",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        mono: [
          '"JetBrains Mono"',
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};
