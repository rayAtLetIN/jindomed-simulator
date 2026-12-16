export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        jindo: {
          navy: '#043070',
          blue: '#2074D0',
          sky: '#EBF4FF',
          slate: '#DCDFDE',
          alert: '#D3262B',
        },
        jm: {
          bg: 'var(--jm-bg)',
          bg2: 'var(--jm-bg2)',
          surface: 'var(--jm-surface)',
          card: 'var(--jm-card)',
          cardMuted: 'var(--jm-card-muted)',
          border: 'var(--jm-border)',
          text: 'var(--jm-text)',
          textSub: 'var(--jm-text-sub)',
          textMuted: 'var(--jm-text-muted)',
          primary: 'var(--jm-primary)',
          accent: 'var(--jm-accent)',
          accentSoft: 'var(--jm-accent-soft)',
          pill: 'var(--jm-pill)',
        },
      },
    },
  },
  plugins: [],
};
