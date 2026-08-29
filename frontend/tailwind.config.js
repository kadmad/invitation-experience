/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Semantic theme tokens — CSS variables defined in src/index.css
        // (:root for light, .dark for dark). Use these instead of raw
        // bg-white/text-slate-*/border-slate-* so components respond to
        // the theme toggle automatically.
        page: 'rgb(var(--c-page) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        'surface-alt': 'rgb(var(--c-surface-alt) / <alpha-value>)',
        ink: 'rgb(var(--c-ink) / <alpha-value>)',
        'ink-muted': 'rgb(var(--c-ink-muted) / <alpha-value>)',
        edge: 'rgb(var(--c-edge) / <alpha-value>)',
        primary: {
          50: '#eef2fe',
          100: '#dfe7fd',
          200: '#c5d2fc',
          300: '#a3b8f9',
          400: '#7f9af5',
          500: '#4f6ef7',
          600: '#3b54e0',
          700: '#2f43c4',
          800: '#2a399f',
          900: '#27347e',
          950: '#1a204d',
        },
        accent: {
          50: '#ecfdf7',
          100: '#d1fae9',
          200: '#a7f3d7',
          300: '#6ee7bf',
          400: '#34d5a3',
          500: '#0dcfa6',
          600: '#04a882',
          700: '#03876b',
          800: '#056a56',
          900: '#055748',
          950: '#02312a',
        },
        // Landing-page gold/ink palette — used on all audience-facing screens
        // (nav, footer, storefront, editor) so buttons/links match the hero theme.
        brand: {
          50: '#F6EFE1',
          100: '#F1E4CC',
          200: '#E9D6B0',
          300: '#DCC28A',
          400: '#C9A15E',
          500: '#B98D4C',
          600: '#8B6F47',
          700: '#6B5738',
          800: '#4A3B26',
          900: '#3A322B',
          950: '#2A2420',
        },
        // Storefront palette — the register Indian invitations actually use:
        // a warm ivory ground, marigold and deep rose, closed with a wine red.
        // It follows the way these palettes are built — one primary, one or two
        // accents, one metallic — rather than a generic product gradient. Only
        // the customer tree sees these (they live under .theme-invite); the
        // admin console keeps the page/surface/ink + primary/accent tokens
        // above unchanged.
        lumen: {
          page: '#FDFAF6',     // warm ivory, the page ground
          surface: '#FFFFFF',  // cards / raised panels
          veil: '#F8F1E9',     // tinted alt surface
          line: '#EADFD1',     // hairline rule
          muted: '#7C6A5E',    // secondary text
          ink: '#2B1A18',      // near-black, warmed towards maroon
        },
        // The primary accent: kumkum rose. Deep enough to read as a wedding
        // colour rather than a hot pink, and legible as text from 500 down.
        // Lightness ordering matches the scale it replaced, so every existing
        // shade choice keeps its contrast.
        aurora: {
          50: '#FFF2F4',
          100: '#FFE2E7',
          200: '#F9C4CE',
          300: '#EF97AB',
          400: '#E06682',
          500: '#C93A5E',
          600: '#AC2749',
          700: '#8B1D3B',
          800: '#6E1730',
          900: '#571328',
          950: '#330A17',
        },
        // The gradient's deep end, and the jewel tone beside the rose. Wine —
        // maroon with enough depth to sit under gold without muddying.
        wine: {
          50: '#FAF0F1',
          100: '#F2DCE0',
          200: '#E0B9C1',
          300: '#C88C9B',
          400: '#A85A70',
          500: '#8A2F4C',
          600: '#711F3C',
          700: '#5A1730',
          800: '#471326',
          900: '#3A1020',
        },
        // The gradient's warm end. Marigold — the one colour every Indian
        // celebration already owns.
        saffron: {
          100: '#FFF3D9',
          200: '#FFE3AE',
          300: '#FBCC72',
          400: '#F5AE33',
          500: '#E8900C',
          600: '#BE710A',
        },
        // The metallic. Used as a hairline and a rule, never as a fill — real
        // gold on a screen is a thin line catching light, not a yellow block.
        leaf: {
          200: '#E7D2A4',
          300: '#D8BC7C',
          400: '#C9A227',
          500: '#A8871F',
        },
      },
      fontFamily: {
        // Resolved through a variable so the storefront can use its own text
        // face without the admin console following it: --font-ui is Inter at
        // :root and Jost inside .theme-invite (see index.css). Every existing
        // `font-sans` utility picks the right one automatically.
        sans: ['var(--font-ui)', 'Inter', 'system-ui', 'sans-serif'],
        // Display face for storefront headlines. Roman inscriptional capitals —
        // the register Indian wedding stationery is actually set in. Single
        // weight by design: `.inv-display` must not ask for a bold, or the
        // browser synthesises one and the letterforms smear.
        display: ['Marcellus', 'Georgia', 'serif'],
      },
      letterSpacing: {
        'micro': '0.16em',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideDown: {
          '0%': { opacity: '0', transform: 'translateY(-10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        fadeOut: {
          '0%': { opacity: '1' },
          '100%': { opacity: '0' },
        },
        scaleOut: {
          '0%': { opacity: '1', transform: 'scale(1)' },
          '100%': { opacity: '0', transform: 'scale(0.95)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        twinkle: {
          '0%, 100%': { opacity: '0.15', transform: 'scale(0.8)' },
          '50%': { opacity: '1', transform: 'scale(1)' },
        },
        sliceIn: {
          '0%': { transform: 'scaleX(0)' },
          '100%': { transform: 'scaleX(1)' },
        },
        // --- storefront motion ---
        curtainUp: {
          '0%': { opacity: '0', transform: 'translateY(28px)', filter: 'blur(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)', filter: 'blur(0)' },
        },
        maskReveal: {
          '0%': { clipPath: 'inset(0 0 100% 0)' },
          '100%': { clipPath: 'inset(0 0 0 0)' },
        },
        accentPulse: {
          '0%, 100%': { opacity: '0.5' },
          '50%': { opacity: '1' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        // --- living background ---
        // Three blobs on different periods and directions, so the field never
        // visibly repeats. Transform-only: this runs on the compositor.
        drift: {
          '0%, 100%': { transform: 'translate3d(0,0,0) scale(1)' },
          '33%':      { transform: 'translate3d(6%, -5%, 0) scale(1.12)' },
          '66%':      { transform: 'translate3d(-5%, 4%, 0) scale(0.94)' },
        },
        driftAlt: {
          '0%, 100%': { transform: 'translate3d(0,0,0) scale(1.05)' },
          '50%':      { transform: 'translate3d(-7%, 6%, 0) scale(0.9)' },
        },
        // Slides a gradient across its own box — the sheen on the primary CTA.
        gradientPan: {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%':      { backgroundPosition: '100% 50%' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%':      { transform: 'translateY(-7px)' },
        },
        // The ring that says "this line is yours to type in", shown only while
        // a field is open.
        ringPulse: {
          '0%, 100%': { boxShadow: '0 0 0 2px rgba(238,61,130,0.85), 0 0 0 7px rgba(238,61,130,0.14)' },
          '50%':      { boxShadow: '0 0 0 2px rgba(238,61,130,0.85), 0 0 0 11px rgba(238,61,130,0)' },
        },
        caretBlink: {
          '0%, 45%': { opacity: '1' },
          '55%, 100%': { opacity: '0' },
        },
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'slide-down': 'slideDown 0.25s ease-out',
        'scale-in': 'scaleIn 0.2s ease-out',
        'fade-out': 'fadeOut 0.2s ease-out forwards',
        'scale-out': 'scaleOut 0.2s ease-out forwards',
        'shimmer': 'shimmer 1.5s ease-in-out infinite',
        'shimmer-slow': 'shimmer 3.5s linear infinite',
        'twinkle': 'twinkle 2.4s ease-in-out infinite',
        'slice-in': 'sliceIn 280ms ease-out forwards',
        'curtain-up': 'curtainUp 700ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'mask-reveal': 'maskReveal 900ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'accent-pulse': 'accentPulse 2.6s ease-in-out infinite',
        'marquee': 'marquee 38s linear infinite',
        'caret': 'caretBlink 1.1s steps(1) infinite',
        'drift': 'drift 26s ease-in-out infinite',
        'drift-alt': 'driftAlt 34s ease-in-out infinite',
        'drift-slow': 'drift 44s ease-in-out infinite reverse',
        'gradient-pan': 'gradientPan 6s ease infinite',
        'float': 'float 5.5s ease-in-out infinite',
        'ring-pulse': 'ringPulse 2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
