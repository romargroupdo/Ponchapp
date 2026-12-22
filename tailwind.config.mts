import type { Config } from "tailwindcss";

/**
 * Tokens de marca de PonchApp.
 * Los valores reales están en app/globals.css (variables CSS) para poder
 * cambiarlos en un solo lugar; aquí se exponen como clases de Tailwind:
 *   bg-brand-navy, bg-brand-card, text-brand-yellow, text-brand-muted,
 *   text-brand-label, bg-status-present, text-status-late, etc.
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: "var(--brand-navy)",
          card: "var(--brand-card)",
          "card-hover": "var(--brand-card-hover)",
          yellow: "var(--brand-yellow)",
          text: "var(--brand-text)",
          muted: "var(--brand-muted)",
          label: "var(--brand-label)",
          line: "var(--brand-line)",
        },
        status: {
          present: "var(--status-present)",
          late: "var(--status-late)",
          absent: "var(--status-absent)",
          excused: "var(--status-excused)",
        },
      },
    },
  },
};

export default config;
