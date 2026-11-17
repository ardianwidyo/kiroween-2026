import type { Config } from 'tailwindcss';
import { COLORS, GLOW } from './src/theme/tokens';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ...COLORS,
    },
    extend: {
      fontFamily: {
        display: ['Cinzel', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        ectoplasm: GLOW.ectoplasm,
        blood: GLOW.blood,
        pumpkin: GLOW.pumpkin,
      },
    },
  },
  plugins: [],
};

export default config;
