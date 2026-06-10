import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Hiragino Sans',
          'Hiragino Kaku Gothic ProN',
          'Inter',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
        mono: ['var(--font-geist-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        brand: {
          50: '#e5f5f3',
          100: '#b8e3df',
          200: '#8ad1c9',
          300: '#5bbeb3',
          400: '#2da99d',
          500: '#009389',
          600: '#007a72',
          700: '#006661',
          800: '#00524d',
          900: '#003d3a',
          DEFAULT: '#009389',
        },
        accent: {
          50: '#f7eedf',
          100: '#ecd2a5',
          200: '#deb46c',
          300: '#cc953a',
          400: '#b67217',
          500: '#935600',
          600: '#7d4900',
          700: '#6b3e00',
          800: '#573200',
          900: '#432500',
          DEFAULT: '#935600',
        },
        ink: '#0b0b0b',
      },
      animation: {
        'fade-in-up': 'fade-in-up 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
        'pulse-glow': 'pulse-glow 1.6s ease-in-out infinite',
        shimmer: 'shimmer 1.4s linear infinite',
        'bar-grow': 'bar-grow 0.8s cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-glow': {
          '0%, 100%': { opacity: '0.4', transform: 'scale(1)' },
          '50%': { opacity: '1', transform: 'scale(1.05)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'bar-grow': {
          '0%': { transform: 'scaleX(0)' },
          '100%': { transform: 'scaleX(1)' },
        },
      },
    },
  },
  plugins: [],
};

export default config;
