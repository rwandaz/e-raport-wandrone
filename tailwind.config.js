/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        wan: {
          ink: "#0F172A",
          slate: "#334155",
          line: "#CBD5E1",
          mist: "#EFF6FF",
          teal: "#0284C7",
          tealDeep: "#0369A1",
          tealHover: "#0369A1",
          tealDown: "#075985",
          tutwuri: "#0284C7",
          tutwuriDeep: "#0369A1",
          tutwuriLight: "#E0F2FE",
          inkDark: "#F1F5F9",
          mutedDark: "#475569",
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
