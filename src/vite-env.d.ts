/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Backend base URL including the /api prefix, e.g. http://127.0.0.1:8000/api. Defaults to the dev proxy "/api". */
  readonly VITE_API_URL?: string;
}
