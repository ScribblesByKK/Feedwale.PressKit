# Locales

One JSON file per language (English is `en.json`, served at `/`; the rest at `/<slug>/`). `build.mjs` renders
`site/index.template.html` once per file. Screenshots for the non-English pages are in `site/img/<slug>/` (1920x1080 WebP).

## Where the content came from

- **Headline, label, body text, bullets** for the screenshots and the six feature cards: `tools/store-assets/i18n/<lang>.json`
  in the Feedwale app repo (`netnewswire-windows`), the same strings used to render the Store screenshots.
- **Hero paragraph and meta description**: the Store listing's short description in that language
  (public catalog: `displaycatalog.mp.microsoft.com/v7.0/products?bigIds=9PK6146NBNNS&market=US&languages=<lang>`).
  The `zh-hans` listing still has an English short description, so that page uses the app's own Chinese text.
- **Screenshots**: `tools/store-assets/out/<lang>/3840x2160/*.png`, resized to 1920x1080 WebP.
- **Page chrome** (`ui`: nav, "or install with winget", button and viewer labels, language name): written for this site,
  not from the app. These are the strings most worth a native-speaker review.

The non-English pages have six cards built from the app's screenshot text (reader view, summaries, sync, themes, keyboard,
adaptive layout); the English page keeps its own six, including "No tracking". The privacy policy is English only.

## Language selection

`/` redirects (client-side, once) to the visitor's first supported system language. An explicit choice from the footer
language list is stored in `localStorage` (`fw-lang`) and wins over the system language. English system languages stay on `/`.
Traditional Chinese (`zh-TW`/`zh-HK`) and unsupported languages stay on English.
