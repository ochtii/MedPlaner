/** Hash-Router: direkte Links funktionieren auf GitHub Pages ohne Server. */
import { useEffect, useState } from 'react';

export interface Route {
  parts: string[];
  query: URLSearchParams;
}

function read(): Route {
  const [path = '', query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(query) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}

export const href = (path: string): string => `#/${path}`;

export function navigate(path: string, replace = false): void {
  if (replace) {
    history.replaceState(null, '', href(path));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else location.hash = href(path);
}
