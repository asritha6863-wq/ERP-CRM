/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Primary colour: NISHKA pink. All primary buttons, links,
        // active menu items and focus rings use `brand-*`.
        brand: {
          50:  '#fdf2f7',
          100: '#fce7f1',
          200: '#fbcfe4',
          300: '#f9a8cd',
          400: '#f472ab',
          500: '#ec4889',
          600: '#db2777',   // primary
          700: '#be185d',   // primary hover
          800: '#9d174d',
          900: '#831843',
          950: '#500724',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        'brand': '0 1px 2px 0 rgba(219, 39, 119, 0.25)',
        'soft':  '0 2px 12px -2px rgba(17, 24, 39, 0.06)',
        'card':  '0 1px 3px 0 rgba(0,0,0,.06), 0 1px 2px -1px rgba(0,0,0,.06)',
        'card-hover': '0 4px 16px -4px rgba(0,0,0,.12)',
      },
    },
  },
  plugins: [],
};
