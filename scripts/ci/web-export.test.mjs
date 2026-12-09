import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateWebExport } from './check-web-export.mjs';

let exportDirectory = '';

function createExport(html) {
  exportDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mon-combi-web-export-'));
  fs.mkdirSync(path.join(exportDirectory, '_expo', 'static'), { recursive: true });
  fs.writeFileSync(path.join(exportDirectory, 'index.html'), html);
  fs.writeFileSync(path.join(exportDirectory, '404.html'), html);
  fs.writeFileSync(path.join(exportDirectory, '.nojekyll'), '');
  return exportDirectory;
}

afterEach(() => {
  if (exportDirectory) fs.rmSync(exportDirectory, { recursive: true, force: true });
  exportDirectory = '';
});

describe('static web export validation', () => {
  it('accepts asset URLs beneath the configured base path', () => {
    const directory = createExport(
      '<link href="/mon-combi/_expo/static/css/app.css"><script src="/mon-combi/assets/app.js"></script>',
    );

    expect(validateWebExport(directory, '/mon-combi/')).toEqual({
      basePath: '/mon-combi',
      missingPaths: [],
      offendingUrls: [],
    });
  });

  it('reports unprefixed asset URLs in every generated HTML file', () => {
    const directory = createExport('<link href="/_expo/static/css/app.css">');
    const routeDirectory = path.join(directory, 'driver');
    fs.mkdirSync(routeDirectory);
    fs.writeFileSync(path.join(routeDirectory, 'index.html'), '<img src="/mon-combi-old/assets/logo.png">');

    const result = validateWebExport(directory, '/mon-combi');
    expect(result.offendingUrls).toEqual([
      { file: '404.html', url: '/_expo/static/css/app.css' },
      { file: 'driver/index.html', url: '/mon-combi-old/assets/logo.png' },
      { file: 'index.html', url: '/_expo/static/css/app.css' },
    ]);
  });
});
