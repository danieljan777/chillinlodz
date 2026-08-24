import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  /**
   * Globalne wykluczenia.
   *
   * Flat config ESLint 9 ignoruje domyślnie TYLKO `node_modules/` i `.git/`.
   * Nie ma już `.eslintignore`, a `eslint-config-next` nie dokłada własnych
   * wykluczeń, więc `eslint .` wchodził do `.next/` i zgłaszał błędy
   * w wygenerowanym runtimie Webpacka (`no-assign-module-variable`).
   * To nie jest nasz kod — nie lintujemy go.
   *
   * Obiekt zawierający WYŁĄCZNIE klucz `ignores` działa jako wykluczenie
   * globalne dla całego przebiegu — musi być pierwszy w tablicy.
   */
  {
    ignores: [
      ".next/**",       // build Next.js
      "out/**",         // next export
      "build/**",
      "coverage/**",
      "tmp/**",         // katalog roboczy (gitignorowany)
      "next-env.d.ts",  // plik generowany przez Next.js
    ],
  },

  ...compat.extends("next/core-web-vitals"),
];

export default eslintConfig;
