import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const workflowsDirectory = path.resolve('.github/workflows');
const workflowFiles = fs.readdirSync(workflowsDirectory)
  .filter((file) => /\.(?:yml|yaml)$/i.test(file))
  .sort();
let failed = false;

for (const file of workflowFiles) {
  const workflowPath = path.join(workflowsDirectory, file);
  try {
    yaml.load(fs.readFileSync(workflowPath, 'utf8'), { filename: workflowPath });
    console.log(`PASS: ${path.relative(process.cwd(), workflowPath)}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL: ${path.relative(process.cwd(), workflowPath)} | ${error.message}`);
  }
}

if (failed) process.exitCode = 1;
