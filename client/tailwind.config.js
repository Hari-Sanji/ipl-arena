/** @type {import('tailwindcss').Config} */
// Night-match palette: a floodlit outfield, the old manual scoreboard, the LED
// price boards and the red ball. Token names are kept from v1 so every screen
// picks up the new colours from this one file.
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        night: '#0A1711', // scoreboard black-green: deepest surfaces, plates
        navy: '#0F2219', // board panels
        panel: '#163024', // raised rows and selected items
        line: '#2A4A3B', // painted board edges
        volt: '#1F6B45', // turf green: secondary actions
        lilac: '#9ED7B5', // pale grass: links and focus
        gold: '#FFB21A', // LED amber: prices and the main action
        amber: '#FFC94F',
        chalk: '#F1EEE2', // sightscreen white: text
        haze: '#9AB2A4', // muted text
        alarm: '#E0443E', // ball red: urgency, unsold
        pitch: '#5CCB8A', // online
        outfield: '#0D2418',
        stripe: '#10291C',
      },
      fontFamily: {
        display: ['"Big Shoulders Display"', 'Impact', 'sans-serif'],
        body: ['"Schibsted Grotesk"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        neon: '0 1px 0 rgba(0,0,0,.35)',
        gold: 'inset 0 -3px 0 rgba(0,0,0,.22)',
        plate: 'inset 0 1px 0 rgba(255,255,255,.06), inset 0 -2px 0 rgba(0,0,0,.45)',
      },
    },
  },
  plugins: [],
};
