/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        wan: {
          ink: "#0A0E16",
          slate: "#3A4657",
          line: "#D6DCE5",
          mist: "#F3F5F8",
          teal: "#2DD4BF",
          tealDeep: "#0F766E",
          tealHover: "#22B8A6",
          tealDown: "#1FA896",
          tutwuri: "#0F766E",
          tutwuriDeep: "#0D625B",
          tutwuriLight: "#CCFBF1",
          inkDark: "#E8EEF4",
          mutedDark: "#9FB0C4",
        },
      },
      fontFamily: {
        display: [
          '"Barlow Semi Condensed"',
          '"Arial Narrow"',
          '"Helvetica Neue"',
          "Arial",
          "sans-serif",
        ],
        sans: [
          '"IBM Plex Sans"',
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
