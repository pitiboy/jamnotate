// Test-only entry: exposes the anchoring module to Playwright tests in a real browser.
import { createAnchor, resolveAnchor } from '../../../src/anchoring';

(window as unknown as Record<string, unknown>).__jamnotateAnchoring = { createAnchor, resolveAnchor };
