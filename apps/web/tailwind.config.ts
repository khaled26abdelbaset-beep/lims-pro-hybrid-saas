import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--lims-canvas)',
        surface: 'var(--lims-surface)',
        elevated: 'var(--lims-elevated)',
        line: 'var(--lims-border)',
        ink: 'var(--lims-text-primary)',
        muted: 'var(--lims-text-secondary)',
        brand: {
          DEFAULT: 'var(--lims-primary)',
          hover: 'var(--lims-primary-hover)',
          soft: 'var(--lims-primary-soft)',
        },
        accent: {
          DEFAULT: 'var(--lims-accent)',
          soft: 'var(--lims-accent-soft)',
        },
      },
      fontFamily: {
        arabic: ['IBM Plex Sans Arabic', 'Cairo', 'Segoe UI', 'sans-serif'],
        sans: ['Inter', 'IBM Plex Sans Arabic', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
export default config;
