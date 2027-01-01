import type { Config } from 'tailwindcss'

// Colours from the 2027 design handoff. Calm: one strong colour moment per page.
const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './components/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        ink: '#2D0046', // text, main buttons, home hero
        muted: '#6C4D7E', // secondary text
        paper: '#FAFAF5', // page background
        line: '#EAE5EC', // rules and borders
        mint: '#00E198', // main home action, current-page marker
        you: '#009B5A', // you, and the selected bar
        gain: '#007A47', // gains as text
        loss: '#A84A00', // losses as text
        'loss-bar': '#F08022',
        'loss-soft': '#F7BF90',
        bar: '#C0B2C7', // other bars
        'you-row': '#DFF8EE', // your row
        // Old names, mapped onto the new palette for pages not yet redesigned
        'wta-purple': '#2D0046',
        'wta-pink': '#009B5A',
      },
      fontFamily: {
        sans: ['var(--font-archivo)', 'system-ui', 'sans-serif'],
      },
      maxWidth: { wrap: '72rem' },
    },
  },
  plugins: [],
}
export default config
