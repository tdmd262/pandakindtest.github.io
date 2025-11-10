
// This file provides TypeScript definitions for the global `gapi` and `google`
// objects introduced by the Google API and Identity Services scripts.
declare global {
  interface Window {
    gapi: any;
    google: any;
  }
}

// This export statement is necessary to make this file a module.
export {};
