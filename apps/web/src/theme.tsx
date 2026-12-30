import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Theme = 'light' | 'dark' | 'glass' | 'neumorphism';

export const THEMES: Theme[] = ['light', 'dark', 'glass', 'neumorphism'];

const THEME_COLOR: Record<Theme, string> = {
  light: '#14213d',
  dark: '#0b111e',
  glass: '#e7edf8',
  neumorphism: '#e6ebf2',
};

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark' || value === 'glass' || value === 'neumorphism';
}

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = 'oradraw.theme';

function detectTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isTheme(saved)) return saved;
  } catch {
    // ignore
  }
  return 'glass';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(detectTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    delete root.dataset.glass;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLOR[theme]);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(
    () => setTheme((prev) => THEMES[(THEMES.indexOf(prev) + 1) % THEMES.length]),
    [],
  );
  const value = useMemo(() => ({ theme, setTheme, toggleTheme }), [theme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme 必须在 ThemeProvider 内使用');
  return ctx;
}
