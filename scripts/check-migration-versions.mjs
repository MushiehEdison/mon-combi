import fs from 'node:fs';
import path from 'node:path';

const migrationsDirectory = path.join(process.cwd(), 'supabase', 'migrations');
const files = fs.readdirSync(migrationsDirectory).filter((file) => file.endsWith('.sql'));
const filesByVersion = new Map();

for (const file of files) {
  const version = file.match(/^(\d+)_/)?.[1];
  if (!version) continue;
  const matchingFiles = filesByVersion.get(version) ?? [];
  matchingFiles.push(file);
  filesByVersion.set(version, matchingFiles);
}

const duplicates = [...filesByVersion.entries()].filter(([, matchingFiles]) => matchingFiles.length > 1);
if (duplicates.length) {
  console.error('Duplicate Supabase migration version numbers:');
  for (const [version, matchingFiles] of duplicates) {
    console.error(`- ${version}: ${matchingFiles.join(', ')}`);
  }
  process.exitCode = 1;
} else {
  console.log(`Migration version check passed (${files.length} files).`);
}
