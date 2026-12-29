// The backend, cloned next to this folder: under the name of its repository, or under the short one.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const here = resolve(import.meta.dirname, '..');
export const backend = [process.env.BAQALA_API, '../Quick-Commerce-Grocery-BE', '../baqala-api']
  .filter(Boolean)
  .map((path) => resolve(here, path))
  .find(existsSync);
