import { resolveLocale, translator, type Locale } from '../i18n';

const key = 'mixology.language';

export function initialPreference(): string {
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'en' || saved === 'ja' || saved === 'zh-CN') return saved;
  } catch { /* Private browsing may disable storage. */ }
  return '';
}

export function browserLocale(preference: string) {
  return resolveLocale(navigator.languages?.length ? navigator.languages : [navigator.language], preference);
}

// Capture only the original static shell before any recipe or visitor input is rendered.
export function bindLanguage(root: HTMLElement, preference: string, onChange: (locale: Locale) => void) {
  const select = root.querySelector<HTMLSelectElement>('#language')!;
  const code = root.querySelector<HTMLElement>('#language-code')!;
  const bindings: ((t: ReturnType<typeof translator>) => void)[] = [];
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const target = node;
    const original = target.textContent!.trim();
    if (/[一-龥]/.test(original) && !target.parentElement?.matches('option[lang]')) {
      bindings.push(t => { target.textContent = t(original); });
    }
  }
  for (const el of root.querySelectorAll('[title],[aria-label],[alt],[placeholder]')) {
    for (const attr of ['title','aria-label','alt','placeholder']) {
      const value = el.getAttribute(attr);
      if (value) bindings.push(t => el.setAttribute(attr, t(value)));
    }
  }

  function apply(locale: Locale) {
    const t = translator(locale);
    document.documentElement.lang = locale;
    document.title = 'Mixology Bar · ' + t('3D 自由调酒实验室');
    code.textContent = { 'zh-CN': '中', en: 'EN', ja: '日' }[locale];
    bindings.forEach(update => update(t));
  }
  select.value = preference;
  apply(browserLocale(preference));
  select.addEventListener('change', () => {
    try {
      if (select.value) localStorage.setItem(key, select.value);
      else localStorage.removeItem(key);
    } catch { /* Apply for this visit even without storage. */ }
    const locale = browserLocale(select.value);
    apply(locale);
    onChange(locale);
  });
}
