import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "biometric-crm",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-24",
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      VINEXT_KV_CACHE: bindings.kv({
        id: "e328fb6cf2af4dfe8515b44b4b678364",
      }),
      DB: bindings.d1({
        id: "4f5331a7-7cd4-49e9-9582-360f1f14ddc5",
        name: "biometric-crm-db",
      }),
    },
  }),
});
