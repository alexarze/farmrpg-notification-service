import { getPageDefinition, type PageId } from './pages/registry.js';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderPage(options: {
  pageId: PageId;
  initialData?: unknown;
  title?: string;
}): string {
  const page = getPageDefinition(options.pageId);
  const initialDataJson = JSON.stringify(
    options.initialData ?? null,
  ).replaceAll('<', '\\u003c');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(options.title ?? page.title)}</title>
    <link rel="icon" href="/assets/farmrpg-emblem.png" />
  </head>
  <body>
    <div id="root"></div>
    <script>window.__INITIAL_DATA__ = ${initialDataJson};</script>
    <script type="module" src="/assets/${page.scriptName}.js"></script>
  </body>
</html>`;
}