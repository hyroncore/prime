export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class'],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px',
      },
    },
    // Color and radius tokens live in src/index.css (@theme inline) so coss
    // color values are used directly instead of legacy HSL triple wrappers.
  },
}
