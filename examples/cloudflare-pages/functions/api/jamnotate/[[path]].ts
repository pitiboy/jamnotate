// Copy this file to `functions/api/jamnotate/[[path]].ts` in your Pages project.
// `jamnotate-gateway.mjs` is the bundled adapter from the jamnotate release (dist/gateway/cloudflare.mjs);
// copy it next to the functions directory, or import from the npm package if you use one.
import { createPagesHandler } from '../../../jamnotate-gateway.mjs';

export const onRequest = createPagesHandler();
