/** @type {import('tailwindcss').Config} */
const defaultTheme = require('tailwindcss/defaultTheme')
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './hooks/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    fontSize: Object.fromEntries(
      Object.entries(defaultTheme.fontSize).map(([name, [size, options]]) => [
        name,
        [`calc(${size} * var(--sy-text-scale, 1))`, {
          ...options,
          lineHeight: options.lineHeight?.endsWith('rem')
            ? `calc(${options.lineHeight} * var(--sy-text-scale, 1))`
            : options.lineHeight,
        }],
      ]),
    ),
    extend: {
      fontFamily: {
        mono: ['var(--sy-mono)'],
        sans: ['var(--sy-font)'],
        display: ['var(--sy-serif)'],
      },
    },
  },
  plugins: [],
}
