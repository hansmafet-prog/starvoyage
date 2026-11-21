import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function parseEnvironment(content) {
  const values = {};
  String(content || '').split(/\r?\n/).forEach((line) => {
    const normalized = line.trim();
    if (!normalized || normalized.startsWith('#')) return;
    const match = normalized.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) return;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[match[1]] = value;
  });
  return values;
}

export function loadEnvironment(filePath = fileURLToPath(new URL('../../.env', import.meta.url))) {
  let content;
  try {
    content = readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  const values = parseEnvironment(content);
  Object.entries(values).forEach(([key, value]) => {
    if (process.env[key] === undefined) process.env[key] = value;
  });
}