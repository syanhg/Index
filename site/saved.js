// Favorites and recently opened documents, kept in this browser only.
const KEY = 'index:saved';
const KEEP = 20;

const list = (value) => (Array.isArray(value) ? value.filter((path) => typeof path === 'string') : []);

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
    return { favorites: list(saved.favorites), recent: list(saved.recent) };
  } catch {
    return { favorites: [], recent: [] };
  }
}

export let saved = read();

function write(changes) {
  saved = { ...saved, ...changes };
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private window: lasts until it closes */ }
}

export const isFavorite = (path) => saved.favorites.includes(path);

export const toggleFavorite = (path) => write({
  favorites: isFavorite(path) ? saved.favorites.filter((p) => p !== path) : [...saved.favorites, path],
});

export const remember = (path) => write({ recent: [path, ...saved.recent.filter((p) => p !== path)].slice(0, KEEP) });

export const clearRecent = () => write({ recent: [] });

/** Calls back when another tab changes the lists. */
export const onChange = (callback) => addEventListener('storage', (e) => {
  if (e.key !== KEY && e.key !== null) return;
  saved = read();
  callback();
});
