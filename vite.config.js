import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// Depois do build, escreve no sw.js a lista de arquivos do app (para guardar
// tudo no aparelho na instalação) e um carimbo da versão.
function swPrecache() {
  let outDir = 'dist';
  return {
    name: 'tropeiros-sw-precache',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const sw = join(outDir, 'sw.js');
      if (!existsSync(sw)) return;
      const listar = (pasta, base) => existsSync(pasta)
        ? readdirSync(pasta, { withFileTypes: true }).flatMap((d) => d.isDirectory()
          ? listar(join(pasta, d.name), `${base}${d.name}/`)
          : [`${base}${d.name}`])
        : [];
      const arquivos = ['/', '/index.html', '/manifest.json', ...listar(join(outDir, 'assets'), '/assets/'), ...listar(join(outDir, 'img'), '/img/')];
      const build = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
      const txt = readFileSync(sw, 'utf8')
        .replace("'__BUILD__'", JSON.stringify(build))
        .replace('/* lista do build */ __PRECACHE__', JSON.stringify(arquivos));
      writeFileSync(sw, txt);
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [react(), swPrecache()],
});
