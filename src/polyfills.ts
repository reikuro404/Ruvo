// Must be imported first (index.ts). Gives Hermes the web APIs youtubei.js expects.
import 'react-native-get-random-values';
import 'react-native-url-polyfill/auto';
import 'event-target-polyfill';
import 'web-streams-polyfill/polyfill';

const g: any = globalThis;
if (typeof g.TextDecoder === 'undefined' || typeof g.TextEncoder === 'undefined') {
  const te = require('text-encoding');
  if (typeof g.TextDecoder === 'undefined') g.TextDecoder = te.TextDecoder;
  if (typeof g.TextEncoder === 'undefined') g.TextEncoder = te.TextEncoder;
}
if (typeof g.CustomEvent === 'undefined') {
  g.CustomEvent = class CustomEvent extends (g.Event || Object) {
    detail: any;
    constructor(type: string, params: any = {}) {
      super(type, params);
      this.detail = params.detail;
    }
  };
}
