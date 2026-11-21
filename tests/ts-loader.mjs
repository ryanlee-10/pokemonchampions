import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EXTENSIONS = ['.ts', '.tsx', '.mts', '/index.ts', '/index.tsx'];

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (
        context.parentURL &&
        (specifier.startsWith('./') || specifier.startsWith('../'))
      ) {
        const base = resolve(dirname(fileURLToPath(context.parentURL)), specifier);
        for (const ext of EXTENSIONS) {
          const candidate = base + ext;
          if (existsSync(candidate)) {
            return nextResolve(pathToFileURL(candidate).href, context);
          }
        }
      }
      throw err;
    }
  },
});
