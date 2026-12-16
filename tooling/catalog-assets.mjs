import { readFileSync, readdirSync } from 'node:fs';
import { resolve, relative } from 'node:path';

/** Emit catalog files through Vite so adapter-node's immutable asset caching applies.
 * @returns {import('vite').Plugin}
 */
export function catalogAssets() {
  const virtualId = 'virtual:catalog-assets';
  let root = '', building = false;

  /**
   * @param {string} dir
   * @param {string[]} exts
   * @returns {string[]}
   */
  function getFiles(dir, exts) {
    const results = [];
    const list = readdirSync(dir, { withFileTypes: true });
    for (const entry of list) {
      const fullPath = resolve(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...getFiles(fullPath, exts));
      } else if (entry.isFile() && exts.some((/** @type {string} */ ext) => entry.name.toLowerCase().endsWith(ext))) {
        results.push(fullPath);
      }
    }
    return results;
  }

  return {
    name: 'catalog-assets',
    configResolved(config) {
      root = config.root;
      building = config.command === 'build';
    },
    resolveId(id) { if (id === virtualId) return '\0' + virtualId; },
    resolveFileUrl: {
      order: 'pre',
      handler({ moduleId, fileName }) {
        if (moduleId === '\0' + virtualId) return JSON.stringify('/' + fileName);
      },
    },
    load(id) {
      if (id !== '\0' + virtualId) return;
      const entries = [];
      for (const directory of ['models', 'textures']) {
        const dirPath = resolve(root, 'static', directory);
        const files = getFiles(dirPath, ['.glb', '.jpg', '.jpeg', '.png', '.webp']);
        for (const fullPath of files) {
          this.addWatchFile(fullPath);
          const relPath = relative(dirPath, fullPath).replace(/\\/g, '/');
          const key = `/${directory}/${relPath}`;
          const fileName = fullPath.split(/[\\/]/).pop();
          const url = building
            ? `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: 'asset', name: fileName, source: readFileSync(fullPath) })}`
            : JSON.stringify(key);
          entries.push(`${JSON.stringify(key)}: ${url}`);
        }
      }
      return `export default {${entries.join(',\n')}};`;
    },
  };
}