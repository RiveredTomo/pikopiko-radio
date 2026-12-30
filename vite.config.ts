import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** 電波のない場所でも開けるように、全ファイルを端末に保存しておく仕組み(sw.js)を作る */
const offline = (): Plugin => ({
  name: 'offline', enforce: 'post', apply: 'build',
  generateBundle(_o, bundle) {
    const pub = readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !f.name.startsWith('.'))
      .map((f) => `${f.parentPath}/${f.name}`.replace(/^public\//, ''));
    const h = createHash('sha256');
    for (const [name, f] of Object.entries(bundle)) h.update(name).update(f.type === 'chunk' ? f.code : f.source);
    for (const f of pub) h.update(f).update(readFileSync(`public/${f}`));
    const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html'), ...pub];
    const source = readFileSync('src/sw.js', 'utf8').replace('__VERSION__', h.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});
export default defineConfig({
  base: './',
  plugins: [offline()],
  worker: { format: 'es' },
  build: { target: 'es2022', modulePreload: false },
});
