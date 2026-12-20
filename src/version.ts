declare const __JAMNOTATE_VERSION__: string | undefined;

/** Library version, injected at build time. */
export const VERSION: string =
  typeof __JAMNOTATE_VERSION__ === 'string' ? __JAMNOTATE_VERSION__ : '0.0.0-dev';
