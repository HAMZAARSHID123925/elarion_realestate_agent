/** UnitRally design tokens (from the Stitch design system) */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // fixed brand colors
        forest: { DEFAULT: '#212B20', 900: '#171F16', 800: '#1C251B', 700: '#2A3529', 600: '#323E31', 500: '#3F4A3D' },
        lime: { DEFAULT: '#D2FB3B', 600: '#B9E21F', 300: '#E4FD86', 100: '#F3FED0' },
        cream: '#FDFEF9',
        // themed surfaces (switch with .dark)
        bg: v('bg'),
        card: v('card'),
        sunken: v('sunken'),
        raised: v('raised'),
        line: v('line'),
        line2: v('line2'),
        ink: v('ink'),
        muted: v('muted'),
        primary: v('primary'),
        'on-primary': v('on-primary'),
        // status
        ok: { DEFAULT: '#16A34A', soft: v('ok-soft'), ink: v('ok-ink') },
        warn: { DEFAULT: '#F59E0B', soft: v('warn-soft'), ink: v('warn-ink') },
        bad: { DEFAULT: '#DC2626', soft: v('bad-soft'), ink: v('bad-ink') },
        info: { DEFAULT: '#2563EB', soft: v('info-soft'), ink: v('info-ink') },
      },
      fontFamily: {
        display: ['Outfit', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        'display-lg': ['36px', { lineHeight: '42px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'headline-lg': ['24px', { lineHeight: '30px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-md': ['18px', { lineHeight: '24px', letterSpacing: '-0.15px', fontWeight: '600' }],
        'title-md': ['16px', { lineHeight: '22px', fontWeight: '600' }],
        'body-md': ['14px', { lineHeight: '20px' }],
        'body-sm': ['13px', { lineHeight: '18px' }],
        'label-md': ['12px', { lineHeight: '16px', fontWeight: '600' }],
        'label-sm': ['11px', { lineHeight: '14px', letterSpacing: '0.25px', fontWeight: '600' }],
      },
      borderRadius: { sm: '6px', DEFAULT: '10px', md: '12px', lg: '16px', xl: '20px' },
      boxShadow: {
        card: '0 1px 2px rgb(16 24 16 / 0.04), 0 1px 3px rgb(16 24 16 / 0.06)',
        lift: '0 10px 30px -12px rgb(16 24 16 / 0.25)',
        glow: '0 0 0 1px rgb(210 251 59 / 0.6), 0 0 24px -4px rgb(210 251 59 / 0.55)',
      },
      transitionTimingFunction: { out: 'cubic-bezier(0.2, 0, 0, 1)' },
    },
  },
  plugins: [],
};
