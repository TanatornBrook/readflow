# ReadFlow

A small, vanilla-JavaScript reading helper that adds two features to any article page:

1. **Reading-position save & resume** &mdash; remembers the paragraph you scrolled to, and offers a one-click jump back on your next visit.
2. **Inline text highlighting** &mdash; select any text in an article to save a yellow highlight that persists across page reloads.

Built for **SIT774 Web Technologies and Development &mdash; Task 10.3HD**.

## Live demo

Open `index.html` in any modern browser, click into either sample article, scroll part-way down, then reload &mdash; you'll see the resume banner. Select any sentence in the article body to try the highlight popover.

## Project structure

```
.
├── index.html        # Homepage with the article list
├── article.html      # Sample article #1 ("Why slow reading still matters")
├── article-2.html    # Sample article #2 ("A short history of the bookmark")
├── tutorial.html     # Step-by-step wiki on how the features were built
├── css/
│   └── readflow.css  # Custom styles on top of Bootstrap 5
├── js/
│   └── readflow.js   # The whole library, in one IIFE
└── vendor/
    └── bootstrap/    # Bootstrap 5.3.3 (bundled locally so the site
                      # works offline and without any CDN dependency)
```

## How it works (short version)

| Feature | Key web APIs used |
|---|---|
| Position tracking | `IntersectionObserver` for cheap viewport detection, `localStorage` for persistence, a small debounce helper to avoid storage spam |
| Resume banner | DOM creation + `scrollIntoView`, respecting `prefers-reduced-motion` |
| Highlight popover | `window.getSelection()` and the `Range` API |
| Highlight save/restore | Character offsets within the paragraph, calculated with `TreeWalker`. Sorting back-to-front on restore so earlier wraps don't shift later offsets |
| Highlight remove | Event delegation on the article + `node.normalize()` to merge split text nodes |

The full step-by-step explanation is on the **Tutorial** page of the site (`tutorial.html`).

## Running locally

No build step. Either open `index.html` directly in a browser, or serve the folder with any static server &mdash; for example:

```bash
# If you have Node installed
npx http-server .

# Or with Python 3
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Browser support

All features rely on widely-supported, standardised APIs:
- `IntersectionObserver` (all modern browsers)
- `localStorage` (universal)
- `Range` and `Selection` APIs (universal)
- `TreeWalker` (universal)

No polyfills are needed for any browser from the last 5 years.

## Privacy

Everything is local. No data leaves the browser. No tracking, no analytics, no sign-in.

## Licence

This is a student submission for SIT774. Treat the code as MIT-licensed for any educational reuse.
