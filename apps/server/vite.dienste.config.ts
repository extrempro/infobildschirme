// Bundles the services that run outside SvelteKit (worker, gateway, CA tool) for the
// container image. Workspace packages (TypeScript sources) are bundled in; everything
// from node_modules stays external.
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: true,
    outDir: 'build-dienste',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    rollupOptions: {
      input: {
        worker: 'src/worker.ts',
        gateway: 'src/gateway.ts',
        'ca-cli': 'src/ca-cli.ts',
        'update-cli': 'src/update-cli.ts',
        'sicherung-cli': 'src/sicherung-cli.ts',
      },
      output: { format: 'es', entryFileNames: '[name].js' },
    },
  },
  ssr: { noExternal: [/^@infobildschirme\//] },
});
