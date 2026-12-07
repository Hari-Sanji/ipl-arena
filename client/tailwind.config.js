/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        night: '#060A1F',
        navy: '#0D1538',
        panel: '#131C4A',
        line: '#28336E',
        volt: '#7B2FF7',
        lilac: '#B48CFF',
        gold: '#F5B82E',
        amber: '#FFD873',
        chalk: '#EEF0FF',
        haze: '#9AA2D6',
        alarm: '#FF3B5C',
        pitch: '#22D39A',
      },
      fontFamily: {
        display: ['Teko', 'Impact', 'sans-serif'],
        body: ['Hind', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        neon: '0 0 0 1px rgba(180,140,255,.55), 0 0 24px -4px rgba(123,47,247,.65)',
        gold: '0 0 0 1px rgba(245,184,46,.7), 0 0 28px -4px rgba(245,184,46,.55)',
      },
    },
  },
  plugins: [],
};
