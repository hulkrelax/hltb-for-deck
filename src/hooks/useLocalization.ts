import { useState } from 'react';
import languages from '../languages';

function getCurrentLanguage(): keyof typeof languages {
    const steamLang = window.LocalizationManager.m_rgLocalesToUse[0];
    const lang = steamLang.replace(/-([a-z])/g, (_, letter: string) =>
        letter.toUpperCase()
    ) as keyof typeof languages;
    return languages[lang] ? lang : 'en';
}

export default function useLocalization() {
    const [lang] = useState(getCurrentLanguage());
    return function (key: keyof typeof languages['en']): string {
        /*
          Widened to a string map for the lookup only.

          `key` stays typed against en.json, so callers still get completion and
          a typo is still a compile error. But a key added to en.json does not
          exist on the other 26 translation files, and indexing the union of
          their shapes would therefore fail to compile -- even though the
          fallback below is exactly the intended behaviour. Translating a new
          string is a follow-up, not a prerequisite for shipping it.
        */
        const table = languages[lang] as Record<string, string> | undefined;
        const fallback = languages.en as Record<string, string>;
        if (table?.[key]?.length) {
            return table[key];
        } else if (fallback?.[key]?.length) {
            return fallback[key];
        } else {
            return key;
        }
    };
}
