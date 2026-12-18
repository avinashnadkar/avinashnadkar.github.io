// Source for assets/scene.js, the lazily loaded three.js bundle used by the intro and the free ride.
// Rebuild: npx esbuild src/scene.js --bundle --minify --format=esm --legal-comments=eof --outfile=assets/scene.js
export { createWorld } from './world.js';
