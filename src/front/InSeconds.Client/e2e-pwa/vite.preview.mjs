// Sert le site construit avec son service worker (configuration `e2e-pwa`) : `vite preview` lit les fichiers à chaque requête (une
// nouvelle version écrite dans la copie est donc servie) et relaie /api vers l'hôte de test (`E2E_API_PORT`).
const api = `http://localhost:${process.env['E2E_API_PORT'] ?? '5177'}`;

export default {
  build: { outDir: 'dist/e2e-pwa-site' },
  preview: { strictPort: true, proxy: { '/api': api, '/health': api } },
};
