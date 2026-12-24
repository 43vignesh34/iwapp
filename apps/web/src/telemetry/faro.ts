import { scrub } from './scrub';

/**
 * Grafana Faro (spec §9, M1 B6): browser errors, Core Web Vitals and route timings, plus a W3C
 * `traceparent` on our own /api calls so one trace runs from the screen to the database.
 *
 * - Off unless VITE_FARO_URL is set (local dev, tests and CI send nothing).
 * - Loaded with a dynamic import, so it never weighs on the first page load.
 * - No personal data: no user identity is set, console capture is off, and every URL loses
 *   its query string before sending (a search can hold a phone number).
 */
export function startFaro(): void {
  const url = import.meta.env.VITE_FARO_URL;
  if (!url) return;
  void Promise.all([import('@grafana/faro-web-sdk'), import('@grafana/faro-web-tracing')]).then(
    ([sdk, tracing]) => {
      sdk.initializeFaro({
        url,
        app: {
          name: 'iwapp-web',
          environment: import.meta.env.VITE_FARO_ENV ?? 'staging',
          version: import.meta.env.VITE_APP_VERSION ?? 'dev',
        },
        instrumentations: [
          ...sdk.getWebInstrumentations({ captureConsole: false }),
          new tracing.TracingInstrumentation(),
        ],
        beforeSend: (item) => scrub(item),
      });
    },
  );
}
