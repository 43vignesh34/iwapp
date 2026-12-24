/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Google OAuth client ID. Not a secret: Google's button needs it in the browser. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** 'true' shows the test-account sign-in in a production build (e2e/CI only). */
  readonly VITE_TEST_SIGN_IN?: string;
  /** Grafana Faro collector URL (Grafana Cloud → Frontend Observability). Unset = Faro off. */
  readonly VITE_FARO_URL?: string;
  /** Faro environment label, e.g. 'staging' or 'production'. */
  readonly VITE_FARO_ENV?: string;
  /** The deployed version (the git SHA), shown in Faro. */
  readonly VITE_APP_VERSION?: string;
}
