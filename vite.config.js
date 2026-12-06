import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { syncFlags } from './scripts/sync-flags.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function ctfFlagsPlugin() {
  return {
    name: 'solar-destroyer-ctf-flags',
    configureServer(server) {
      // Block direct HTTP access to master flag config & generator script in dev mode
      server.middlewares.use((req, res, next) => {
        const url = req.url || '';
        if (url.startsWith('/flags.config') || url.startsWith('/scripts/')) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        next();
      });

      const configPath = path.resolve(__dirname, 'flags.config.mjs');
      server.watcher.add(configPath);
      server.watcher.on('change', async (changed) => {
        if (path.resolve(changed) === configPath) {
          try {
            await syncFlags();
            server.ws.send({ type: 'full-reload' });
          } catch (err) {
            console.error('[ctf-flags] Error syncing flags:', err);
          }
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [ctfFlagsPlugin()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        victory: path.resolve(__dirname, 'victory.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three-vendor';
          if (id.includes('saturnRingAlpha')) return 'saturn-ring-alpha';
          if (id.includes('saturnRingBeta')) return 'saturn-ring-beta';
        },
      },
    },
  },
});
