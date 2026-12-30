import { buildSync } from 'esbuild';
import { defineConfig, type Plugin } from 'vite';

const bundleWorklet = () => buildSync({ entryPoints: ['src/worklet.ts'], bundle: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8' }).outputFiles[0].text;

/** 音声スレッド用のコードを文字列として読み込めるようにする */
const worklet = (): Plugin => ({
  name: 'worklet',
  resolveId: (id) => (id === 'virtual:worklet' ? '\0worklet' : null),
  load: (id) => (id === '\0worklet' ? `export default ${JSON.stringify(bundleWorklet())}` : null),
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'worklet.js', source: bundleWorklet() }); },
});
/** JSとCSSをindex.htmlに埋め込み、1ファイルで開けるようにする */
const single = (): Plugin => ({
  name: 'single-file', enforce: 'post',
  generateBundle(_o, bundle) {
    const html = bundle['index.html'];
    if (html?.type !== 'asset') return;
    let s = String(html.source);
    for (const [name, f] of Object.entries(bundle)) {
      if (f.type === 'chunk') {
        s = s.replace(new RegExp(`<script[^>]*src="[^"]*${name}"[^>]*></script>`), '')
          .replace('</body>', () => `<script type="module">\n${f.code.replace(/<\/script/g, '<\\/script')}</script>\n</body>`);
      } else if (name.endsWith('.css')) s = s.replace(new RegExp(`<link[^>]*href="[^"]*${name}"[^>]*>`), () => `<style>\n${f.source}</style>`);
      else continue;
      delete bundle[name];
    }
    html.source = s;
  },
});
export default defineConfig({
  base: './',
  plugins: [worklet(), single()],
  build: { minify: false, cssMinify: false, assetsInlineLimit: 1_000_000, modulePreload: false, target: 'es2022' },
});
