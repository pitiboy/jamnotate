// Test-only entry: exposes the highlight layer to Playwright tests.
import { createHighlightLayer } from '../../../src/ui/highlights';

(window as unknown as Record<string, unknown>).__jamnotateHighlights = { createHighlightLayer };
