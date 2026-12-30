import { useCallback, useEffect, useState } from 'react';

function currentPath(): string {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash || hash === '/') return '/';
  return hash.startsWith('/') ? hash : `/${hash}`;
}

/** 极简 hash 路由：'/' 表示工具台，'/compress' 等表示工具页，'/about' 表示关于页，'/license' 表示开源许可页。 */
export function useRoute(): [string, (path: string) => void] {
  const [path, setPath] = useState<string>(currentPath);

  useEffect(() => {
    const onChange = () => setPath(currentPath());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((next: string) => {
    const target = next.startsWith('/') ? next : `/${next}`;
    if (currentPath() === target) return;
    window.location.hash = target;
  }, []);

  return [path, navigate];
}
