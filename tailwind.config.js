/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F6F7F9',
        ink: { DEFAULT: '#0F2942', soft: '#1D3F63', side: '#0A1D31' },
        gold: { DEFAULT: '#0284C7', deep: '#0369A1', tint: '#F0F9FF', soft: '#BAE6FD', text: '#075985' },
        umber: '#78716C',
        stone: { line: '#E7E5E4', mid: '#D6D3D1', fill: '#F5F5F4', photo: '#F3F2EE' },
        sc: { low: '#F4F3F1', DEFAULT: '#EFEEEB', high: '#E9E8E5', top: '#E3E2E0' },
        muted: '#45464C',
        ok: { DEFAULT: '#047857', bg: '#ECFDF5', fg: '#047857' },
        low: { DEFAULT: '#D97706', bg: '#FFFBEB', fg: '#B45309' },
        out: { DEFAULT: '#E11D48', bg: '#FFF1F2', fg: '#BE123C' },
      },
      fontFamily: { sans: ['Amiri', '"Times New Roman"', 'serif'] },
      boxShadow: {
        card: '0 1px 3px rgba(17,24,39,0.04), 0 4px 12px rgba(17,24,39,0.03)',
        lift: '0 8px 24px rgba(17,24,39,0.08)',
        modal: '0 16px 36px rgba(17,24,39,0.16)',
      },
      borderRadius: { DEFAULT: '0.25rem' },
    },
  },
  plugins: [],
}
