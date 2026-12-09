import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));

export function normalizeBasePath(value) {
  const segments = String(value ?? '').trim().split('/').filter(Boolean);
  return segments.length ? `/${segments.join('/')}` : '/';
}

function listHtmlFiles(directory) {
  const htmlFiles = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) htmlFiles.push(...listHtmlFiles(entryPath));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) htmlFiles.push(entryPath);
  }
  return htmlFiles.sort((left, right) => left.localeCompare(right));
}

function getUrlPathname(value) {
  try {
    return new URL(value, 'https://web-export.invalid').pathname;
  } catch {
    return value.split(/[?#]/, 1)[0];
  }
}

function isWithinBasePath(urlPath, basePath) {
  if (basePath === '/') return urlPath.startsWith('/');
  return urlPath === basePath || urlPath.startsWith(`${basePath}/`);
}

export function validateWebExport(exportDirectory, rawBasePath) {
  const basePath = normalizeBasePath(rawBasePath);
  const requiredFiles = ['index.html', '404.html', '.nojekyll'];
  const missingPaths = requiredFiles.filter((relativePath) => {
    const filePath = path.join(exportDirectory, relativePath);
    return !fs.existsSync(filePath) || !fs.statSync(filePath).isFile();
  });
  const expoAssetsDirectory = path.join(exportDirectory, '_expo');
  if (!fs.existsSync(expoAssetsDirectory) || !fs.statSync(expoAssetsDirectory).isDirectory()) {
    missingPaths.push('_expo');
  }
  const offendingUrls = [];

  if (fs.existsSync(exportDirectory) && fs.statSync(exportDirectory).isDirectory()) {
    const relevantAssetPath = /(?:^|\/)(?:_expo|assets)(?:\/|$)/i;
    for (const htmlFile of listHtmlFiles(exportDirectory)) {
      const html = fs.readFileSync(htmlFile, 'utf8');
      const attributePattern = /\b(?:src|href)\s*=\s*(["'])(.*?)\1/gi;
      for (const match of html.matchAll(attributePattern)) {
        const url = match[2].trim();
        const urlPath = getUrlPathname(url);
        if (relevantAssetPath.test(urlPath) && !isWithinBasePath(urlPath, basePath)) {
          offendingUrls.push({
            file: path.relative(exportDirectory, htmlFile),
            url,
          });
        }
      }
    }
  } else {
    missingPaths.unshift('.');
  }

  return { basePath, missingPaths, offendingUrls };
}

function printReport(exportDirectory, basePath) {
  const result = validateWebExport(exportDirectory, basePath);
  if (result.missingPaths.length || result.offendingUrls.length) {
    console.error(`Web export validation failed for ${exportDirectory} (base path: ${result.basePath})`);
    if (result.missingPaths.length) {
      console.error(`Missing required export paths: ${result.missingPaths.join(', ')}`);
    }
    if (result.offendingUrls.length) {
      console.error('First offending asset URLs:');
      for (const { file, url } of result.offendingUrls.slice(0, 5)) {
        console.error(`- ${file}: ${url}`);
      }
      if (result.offendingUrls.length > 5) {
        console.error(`- ... and ${result.offendingUrls.length - 5} more`);
      }
    }
    return false;
  }

  console.log(`Web export paths validated: base=${result.basePath}; directory=${exportDirectory}`);
  return true;
}

const args = process.argv.slice(2);
const selfTest = args[0] === '--self-test';
const exportDirectory = selfTest
  ? path.join(scriptDirectory, 'fixtures', 'web-export')
  : args[0];
const basePath = selfTest ? '/mon-combi' : args[1];

if (!exportDirectory || basePath === undefined) {
  console.error('Usage: node scripts/ci/check-web-export.mjs <export-directory> <base-path>');
  process.exitCode = 2;
} else if (!printReport(exportDirectory, basePath)) {
  process.exitCode = 1;
}
