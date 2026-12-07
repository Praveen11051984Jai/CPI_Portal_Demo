/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        navy: {
          950: '#061224',
          900: '#0B1F3A',
          800: '#132C4E',
          700: '#1D3E6B',
          600: '#2B538C',
        },
        gold: {
          400: '#FBBF24',
          500: '#D97706',
          600: '#B45309',
        },
      },
      boxShadow: {
        'card': '0 1px 3px 0 rgba(11, 31, 58, 0.05), 0 1px 2px -1px rgba(11, 31, 58, 0.03)',
        'card-hover': '0 10px 25px -5px rgba(11, 31, 58, 0.08), 0 8px 10px -6px rgba(11, 31, 58, 0.04)',
      },
    },
  },
  plugins: [],
}
