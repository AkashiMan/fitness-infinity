const SCHEME_KEY = "fi-color-scheme";

export function applyColorScheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  localStorage.setItem(SCHEME_KEY, dark ? "dark" : "light");
}

export function clearColorScheme() {
  document.documentElement.classList.remove("dark");
  localStorage.removeItem(SCHEME_KEY);
}
