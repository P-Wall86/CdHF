import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Warm, high-contrast paper / ink palette for older readers.
        paper: "#F7F6F2",
        forest: {
          DEFAULT: "#1E4D3B",
          hover: "#15382B",
        },
        brick: {
          DEFAULT: "#9F1239",
          hover: "#881337",
        },
        line: {
          DEFAULT: "#C9C6BE",
          strong: "#8F968F",
        },
        unavailable: {
          DEFAULT: "#ECEBE6",
          foreground: "#5C605C",
        },
        // Override the cool slate scale with warm neutrals and AA-safe text.
        slate: {
          50: "#F7F6F2",
          100: "#ECEBE6",
          200: "#C9C6BE",
          300: "#8F968F",
          400: "#5C605C",
          500: "#4A4F4A",
          600: "#3F443F",
          700: "#333833",
          800: "#242824",
          900: "#181C18",
          950: "#0C0F0C",
        },
        // Calm eucalyptus/forest green replaces bright emerald.
        emerald: {
          50: "#EEF4F1",
          100: "#DCE9E2",
          200: "#B9D3C5",
          300: "#95BBA7",
          400: "#5E987F",
          500: "#3F7D65",
          600: "#2A6550",
          700: "#1E4D3B",
          800: "#15382B",
          900: "#0F2A20",
          950: "#081A12",
        },
        // Deep brick/burgundy for destructive actions and errors.
        rose: {
          50: "#FFF1F2",
          100: "#FFE4E6",
          200: "#FECDD3",
          300: "#FDA4AF",
          400: "#FB7185",
          500: "#BE123C",
          600: "#9F1239",
          700: "#881337",
          800: "#6F0F2E",
          900: "#5A0C25",
          950: "#3F0819",
        },
      },
      fontFamily: {
        sans: [
          '"Source Sans 3"',
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          '"Segoe UI"',
          "Roboto",
          '"Helvetica Neue"',
          "Arial",
          "sans-serif",
        ],
        serif: [
          '"Source Serif 4"',
          "ui-serif",
          "Georgia",
          "Cambria",
          '"Times New Roman"',
          "serif",
        ],
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "fade-out": {
          from: { opacity: "1" },
          to: { opacity: "0" },
        },
        "zoom-in": {
          from: { opacity: "0", transform: "scale(0.95)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "zoom-out": {
          from: { opacity: "1", transform: "scale(1)" },
          to: { opacity: "0", transform: "scale(0.95)" },
        },
      },
      animation: {
        "fade-in": "fade-in 150ms ease-out",
        "fade-out": "fade-out 150ms ease-in",
        "zoom-in": "zoom-in 150ms ease-out",
        "zoom-out": "zoom-out 150ms ease-in",
      },
    },
  },
  plugins: [],
} satisfies Config;
