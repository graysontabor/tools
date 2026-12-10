// Node shims so the browser modules can be exercised in tests. Run `npm install` first.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
globalThis.JSZip = require('jszip');
globalThis.Diff = require('diff');
globalThis.DOMParser = require('@xmldom/xmldom').DOMParser;
