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
          mist: "#F1F5F9",
          teal: "#0072BC",
          tealDeep: "#005A9C",
          tealHover: "#005A9C",
          tealDown: "#004E89",
          tutwuri: "#0072BC",
          tutwuriDeep: "#005A9C",
          tutwuriLight: "#DCEEFB",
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
