import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = process.cwd();
const sourceRoot = path.join(root, 'src');
const frenchFile = path.join(sourceRoot, 'i18n/fr.json');
const englishFile = path.join(sourceRoot, 'i18n/en.json');
const tsconfigFile = path.join(root, 'tsconfig.json');
const french = JSON.parse(fs.readFileSync(frenchFile, 'utf8'));
const english = JSON.parse(fs.readFileSync(englishFile, 'utf8'));
const config = ts.readConfigFile(tsconfigFile, ts.sys.readFile);

if (config.error) {
  throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
}

const parsedConfig = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
const sourceFiles = [];

function visitFiles(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      visitFiles(file);
    } else if (/\.(tsx?|jsx?)$/.test(entry.name) && !/\.test\.[^.]+$/.test(entry.name)) {
      sourceFiles.push(file);
    }
  }
}

visitFiles(sourceRoot);
const program = ts.createProgram({ rootNames: sourceFiles, options: parsedConfig.options });
const checker = program.getTypeChecker();
const references = [];
const unresolved = [];

function flattenTranslations(value, prefix = '', result = new Set()) {
  for (const [key, child] of Object.entries(value ?? {})) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'string') result.add(fullKey);
    else if (child && typeof child === 'object' && !Array.isArray(child)) {
      flattenTranslations(child, fullKey, result);
    }
  }
  return result;
}

const frenchKeys = flattenTranslations(french);
const englishKeys = flattenTranslations(english);
const localeErrors = [];

function sorted(values) {
  return [...values].sort();
}

for (const key of sorted(new Set([...frenchKeys, ...englishKeys]))) {
  if (!frenchKeys.has(key)) localeErrors.push(`English-only key: ${key}`);
  else if (!englishKeys.has(key)) localeErrors.push(`Missing English key: ${key}`);
}

function getTranslation(value, key) {
  return key.split('.').reduce((current, part) => current?.[part], value);
}

function placeholders(value) {
  return sorted([...value.matchAll(/{{\s*([^{}]+?)\s*}}/g)].map((match) => match[1]));
}

for (const key of sorted(new Set([...frenchKeys].filter((item) => englishKeys.has(item))))) {
  const frPlaceholders = placeholders(getTranslation(french, key));
  const enPlaceholders = placeholders(getTranslation(english, key));
  if (JSON.stringify(frPlaceholders) !== JSON.stringify(enPlaceholders)) {
    localeErrors.push(`Placeholder mismatch: ${key} (fr: ${frPlaceholders.join(', ') || 'none'}; en: ${enPlaceholders.join(', ') || 'none'})`);
  }
}

for (const key of sorted(new Set([...frenchKeys, ...englishKeys]))) {
  if (/_one$/.test(key) && ![...frenchKeys, ...englishKeys].includes(key.replace(/_one$/, '_other'))) {
    localeErrors.push(`Missing _other plural form for: ${key.replace(/_one$/, '')}`);
  } else if (/_other$/.test(key) && ![...frenchKeys, ...englishKeys].includes(key.replace(/_other$/, '_one'))) {
    localeErrors.push(`Missing _one plural form for: ${key.replace(/_other$/, '')}`);
  }
}

function unique(values) {
  return [...new Set(values)];
}

function literalValuesFromType(type) {
  if (!type) return [];
  const members = type.isUnion() ? type.types : [type];
  const values = [];
  for (const member of members) {
    if (member.flags & ts.TypeFlags.StringLiteral) values.push(member.value);
    else if (member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Never)) continue;
    else return [];
  }
  return unique(values);
}

function declarationInitializer(symbol) {
  const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
  if (declaration && ts.isVariableDeclaration(declaration)) return declaration.initializer;
  if (declaration && ts.isPropertyDeclaration(declaration)) return declaration.initializer;
  if (declaration && ts.isPropertyAssignment(declaration)) return declaration.initializer;
  return undefined;
}

function setterValues(identifier, file, seen) {
  const setter = `set${identifier[0]?.toUpperCase() ?? ''}${identifier.slice(1)}`;
  const values = [];

  function walk(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === setter && node.arguments[0]) {
      values.push(...getValues(node.arguments[0], file, seen));
    }
    ts.forEachChild(node, walk);
  }

  walk(file);
  return unique(values);
}

function getValues(node, file, seen = new Set()) {
  if (!node) return [];
  if (ts.isStringLiteralLike(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node)) {
    return getValues(node.expression, file, seen);
  }
  if (ts.isConditionalExpression(node)) {
    return unique([...getValues(node.whenTrue, file, seen), ...getValues(node.whenFalse, file, seen)]);
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = getValues(node.left, file, seen);
    const right = getValues(node.right, file, seen);
    return left.flatMap((first) => right.map((second) => first + second));
  }
  if (ts.isBinaryExpression(node)
    && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) {
    return unique([...getValues(node.left, file, seen), ...getValues(node.right, file, seen)]);
  }
  if (ts.isTemplateExpression(node)) {
    let values = [node.head.text];
    for (const span of node.templateSpans) {
      const substitutions = getValues(span.expression, file, seen);
      if (!substitutions.length) return [];
      values = values.flatMap((prefix) => substitutions.map((value) => prefix + value + span.literal.text));
      if (values.length > 500) return [];
    }
    return unique(values);
  }
  if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) {
    let typeValues = [];
    try {
      typeValues = literalValuesFromType(checker.getTypeAtLocation(node));
    } catch {
      typeValues = [];
    }
    if (typeValues.length) return typeValues;

    const symbol = checker.getSymbolAtLocation(node);
    const declaration = declarationInitializer(symbol);
    if (declaration && !seen.has(declaration)) {
      const nextSeen = new Set(seen);
      nextSeen.add(declaration);
      const initialized = getValues(declaration, file, nextSeen);
      const nonEmptyInitialized = initialized.filter(Boolean);
      if (nonEmptyInitialized.length) return nonEmptyInitialized;
    }
    if (ts.isIdentifier(node)) {
      const identifierKey = `identifier:${node.text}`;
      if (seen.has(identifierKey)) return [];
      const nextSeen = new Set(seen);
      nextSeen.add(identifierKey);
      return setterValues(node.text, file, nextSeen);
    }
  }
  return [];
}

function namespaceScope(identifier) {
  const symbol = checker.getSymbolAtLocation(identifier);
  const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
  if (!declaration || !ts.isBindingElement(declaration)) return { namespace: '', keyPrefix: '' };
  const variable = declaration.parent.parent;
  if (!ts.isVariableDeclaration(variable) || !variable.initializer || !ts.isCallExpression(variable.initializer)) {
    return { namespace: '', keyPrefix: '' };
  }
  const call = variable.initializer;
  if (!ts.isIdentifier(call.expression) || call.expression.text !== 'useTranslation') return { namespace: '', keyPrefix: '' };
  const namespace = call.arguments[0] ? getValues(call.arguments[0], declaration.getSourceFile())[0] ?? '' : '';
  const options = call.arguments[1];
  const keyPrefix = options && ts.isObjectLiteralExpression(options)
    ? options.properties.find((property) => ts.isPropertyAssignment(property)
      && property.name.getText() === 'keyPrefix')
      ?.initializer
    : undefined;
  return {
    namespace,
    keyPrefix: keyPrefix ? getValues(keyPrefix, declaration.getSourceFile())[0] ?? '' : '',
  };
}

function namespaceFromOptions(node) {
  if (!node || !ts.isObjectLiteralExpression(node)) return '';
  const property = node.properties.find((item) => ts.isPropertyAssignment(item) && item.name.getText() === 'ns');
  return property && ts.isPropertyAssignment(property)
    ? getValues(property.initializer, node.getSourceFile())[0] ?? ''
    : '';
}

function keyPrefixFromOptions(node) {
  if (!node || !ts.isObjectLiteralExpression(node)) return '';
  const property = node.properties.find((item) => ts.isPropertyAssignment(item) && item.name.getText() === 'keyPrefix');
  return property && ts.isPropertyAssignment(property)
    ? getValues(property.initializer, node.getSourceFile())[0] ?? ''
    : '';
}

function jsxAttributeValue(attributes, name) {
  const attribute = attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === name);
  if (!attribute || !ts.isJsxAttribute(attribute) || !attribute.initializer) return '';
  const value = ts.isJsxExpression(attribute.initializer) ? attribute.initializer.expression : attribute.initializer;
  return value ? getValues(value, attribute.getSourceFile())[0] ?? '' : '';
}

function sourceScreen(file) {
  const relative = path.relative(root, file).split(path.sep).join('/');
  if (relative.startsWith('src/app/')) {
    const route = relative.slice('src/app/'.length).replace(/\.(tsx?|jsx?)$/, '').replace(/\/index$/, '');
    return `/${route || ''}`;
  }
  if (relative.endsWith('/features/driver/DriverMapExperience.tsx')) return '/driver/map';
  if (relative.endsWith('/features/driver/TripOperations.tsx')) return '/driver/trip/[id]';
  if (relative.endsWith('/features/map/MapExperience.tsx')) return 'Passenger map screens';
  if (relative.endsWith('/components/AccountSettings.tsx')) return 'Passenger and driver settings';
  return relative.replace(/^src\//, 'Shared: ');
}

function addReference(key, node, file, kind, namespace = '', keyPrefix = '', plural = false) {
  if (typeof key !== 'string' || !key.trim()) return;
  const namespacedKey = key.includes(':') ? key.slice(key.indexOf(':') + 1) : key;
  const explicitNamespace = key.includes(':') ? key.slice(0, key.indexOf(':')) : namespace;
  const effectiveKey = [explicitNamespace, keyPrefix, namespacedKey].filter(Boolean).join('.');
  references.push({
    key: effectiveKey,
    file: path.relative(root, file).split(path.sep).join('/'),
    screen: sourceScreen(file),
    line: node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1,
    kind,
    plural,
  });
}

function addExpression(node, source, kind, namespace = '', keyPrefix = '', plural = false) {
  const values = getValues(node, source);
  if (values.length) {
    values.forEach((value) => addReference(value, node, source.fileName, kind, namespace, keyPrefix, plural));
    return;
  }
  if (ts.isTemplateExpression(node)) {
    const fragments = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
    const escaped = fragments.map((fragment) => fragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = new RegExp(`^${escaped.map((part, index) => index < escaped.length - 1 ? `${part}.*` : part).join('')}$`);
    const matchingKeys = [...frenchKeys].filter((key) => pattern.test(key));
    if (matchingKeys.length) {
      matchingKeys.forEach((key) => addReference(key, node, source.fileName, kind, namespace, keyPrefix, plural));
      return;
    }
  }
  const symbol = checker.getSymbolAtLocation(node);
  const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
  if (declaration && ts.isBindingElement(declaration)
    && ts.isParameter(declaration.parent.parent)) return;
  unresolved.push({
    expression: node.getText(source),
    file: path.relative(root, source.fileName).split(path.sep).join('/'),
    screen: sourceScreen(source.fileName),
    line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
  });
}

function isTranslationCall(node) {
  if (!ts.isCallExpression(node)) return false;
  if (ts.isIdentifier(node.expression)) return node.expression.text === 't';
  return ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 't';
}

function hasCountOption(options) {
  return Boolean(options && ts.isObjectLiteralExpression(options)
    && options.properties.some((property) => ts.isPropertyAssignment(property)
      && property.name.getText() === 'count'));
}

function hasPluralTranslation(key) {
  return frenchKeys.has(`${key}_one`) && frenchKeys.has(`${key}_other`);
}

function hasTranslation(reference) {
  return frenchKeys.has(reference.key) || (reference.plural && hasPluralTranslation(reference.key));
}

function visit(node, source) {
  if (isTranslationCall(node) && node.arguments[0]) {
    const expression = node.arguments[0];
    const scope = ts.isIdentifier(node.expression) ? namespaceScope(node.expression) : { namespace: '', keyPrefix: '' };
    const options = node.arguments[1];
    const explicitNamespace = namespaceFromOptions(options) || scope.namespace;
    addExpression(expression, source, 'translation call', explicitNamespace, keyPrefixFromOptions(options) || scope.keyPrefix, hasCountOption(options));
  }

  if (ts.isJsxAttribute(node)) {
    const name = node.name.getText(source);
    const isTranslationKeyProp = name === 'i18nKey' || /(?:Label|Title|Description|Message|Caption|Placeholder|Accessibility)Key$/.test(name);
    const initializer = node.initializer;
    if (isTranslationKeyProp && initializer) {
      const expression = ts.isJsxExpression(initializer) ? initializer.expression : initializer;
      if (expression) {
        const attributes = node.parent;
        const namespace = ts.isJsxAttributes(attributes) ? jsxAttributeValue(attributes, 'ns') || jsxAttributeValue(attributes, 'namespace') : '';
        const keyPrefix = ts.isJsxAttributes(attributes) ? jsxAttributeValue(attributes, 'keyPrefix') : '';
        const plural = ts.isJsxAttributes(attributes) && attributes.properties.some((property) =>
          ts.isJsxAttribute(property) && property.name.getText() === 'count');
        addExpression(expression, source, `prop ${name}`, namespace, keyPrefix, plural);
      }
    } else if (initializer && ts.isStringLiteral(initializer)
      && /^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+$/.test(initializer.text)) {
      const attributes = node.parent;
      const plural = ts.isJsxAttributes(attributes) && attributes.properties.some((property) =>
        ts.isJsxAttribute(property) && property.name.getText() === 'count');
      addExpression(initializer, source, `dotted prop ${name}`, '', '', plural);
    }
  }

  ts.forEachChild(node, (child) => visit(child, source));
}

for (const file of sourceFiles) {
  const source = program.getSourceFile(file);
  if (source) visit(source, source);
}

const usedKeys = new Set();
for (const reference of references) {
  if (reference.plural && hasPluralTranslation(reference.key)) {
    usedKeys.add(`${reference.key}_one`);
    usedKeys.add(`${reference.key}_other`);
  } else {
    usedKeys.add(reference.key);
  }
}
const groupedMissing = new Map();
for (const reference of references) {
  if (hasTranslation(reference)) continue;
  const group = groupedMissing.get(reference.screen) ?? new Map();
  const occurrences = group.get(reference.key) ?? [];
  occurrences.push(reference);
  group.set(reference.key, occurrences);
  groupedMissing.set(reference.screen, group);
}

function suggestionsFor(key) {
  const leaf = key.split('.').at(-1);
  const sameLeaf = [...frenchKeys].filter((candidate) => candidate.split('.').at(-1) === leaf);
  return sameLeaf.slice(0, 5);
}

console.log(`French i18n audit: ${sourceFiles.length} source files, ${frenchKeys.size} French strings, ${references.length} resolved references`);
console.log(`English/French parity: ${localeErrors.length ? 'failed' : 'passed'}`);
for (const error of localeErrors) console.log(`  ${error}`);
console.log('\nMissing keys by screen:');
if (!groupedMissing.size) console.log('  None');
for (const [screen, keys] of groupedMissing) {
  console.log(`\n  ${screen}`);
  for (const [key, occurrences] of keys) {
    const lines = unique(occurrences.map((item) => `${item.file}:${item.line}`)).join(', ');
    console.log(`    ${key} — ${lines}`);
  }
}

const wrongNesting = [...groupedMissing.values()].flatMap((keys) => [...keys.keys()])
  .map((key) => ({ key, suggestions: suggestionsFor(key) }))
  .filter((item) => item.suggestions.length);
console.log('\nPossible wrong nesting or namespace:');
if (!wrongNesting.length) console.log('  None');
for (const item of wrongNesting) console.log(`  ${item.key} -> ${item.suggestions.join(', ')}`);

console.log('\nUnresolved dynamic references:');
if (!unresolved.length) console.log('  None');
for (const item of unresolved) console.log(`  ${item.screen}: ${item.expression} (${item.file}:${item.line})`);

const unusedKeys = [...frenchKeys].filter((key) => !usedKeys.has(key)).sort();
console.log(`\nUnused French keys (${unusedKeys.length}):`);
for (const key of unusedKeys) console.log(`  ${key}`);

if (groupedMissing.size || unresolved.length || localeErrors.length) process.exitCode = 1;
