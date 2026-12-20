import { VERSION } from './version';

export interface JamNotateApi {
  readonly version: string;
}

export const JamNotate: JamNotateApi = { version: VERSION };

if (typeof window !== 'undefined') {
  (window as unknown as { JamNotate: JamNotateApi }).JamNotate = JamNotate;
}
