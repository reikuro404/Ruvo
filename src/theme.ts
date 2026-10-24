import { useSettings, ThemeName } from './store/settings';

export type Theme = {
  name: ThemeName;
  bg: string;
  surface: string;
  card: string;
  border: string;
  text: string;
  sub: string;
  faint: string;
  accent: string;
  accent2: string;
  danger: string;
};

const base = { text: '#FFFFFF', sub: '#A6A6BE', faint: '#6B6B80', accent: '#8B5CF6', accent2: '#22D3EE', danger: '#F43F5E' };

export const themes: Record<ThemeName, Theme> = {
  dark: { name: 'dark', bg: '#0B0B12', surface: '#13131D', card: '#1C1C29', border: '#26263A', ...base },
  amoled: { name: 'amoled', bg: '#000000', surface: '#000000', card: '#0E0E12', border: '#1A1A22', ...base },
};

export function useTheme(): Theme {
  const name = useSettings((s) => s.theme);
  return themes[name] ?? themes.dark;
}

export const gradient = ['#7C3AED', '#06B6D4'] as const;
