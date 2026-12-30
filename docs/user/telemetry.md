# Product usage data and diagnostics

Yamare ships with product analytics off and no collection destination. The built-in telemetry settings do not enable a product event upload on their own. A custom build or managed environment can supply its own endpoint. Check the configuration of each host you connect to.

Yamare disables upstream agent feedback reports, including the feedback tool and its automatic prompts.

Provider requests, login, releases and external tools still use their respective services. [Data and privacy](./privacy.md) covers project content and local storage. Debug logs and exported support bundles may contain sensitive details. Inspect them before sharing.

## Export diagnostics to your own OpenTelemetry receiver

This optional feature sends traces, metrics and logs to a receiver that you run. Its settings are independent of the product usage setting.

Open **Settings → Maintenance → Diagnostics** (per environment), enter OTLP HTTP endpoints (for example `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to check the connection.

`T3CODE_OTLP_*_URL` and the standard `OTEL_EXPORTER_OTLP_*` variables override saved settings. For auth and protobuf, use `T3CODE_OTLP_HEADERS` / `T3CODE_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents.

Saved endpoints are sent without headers. For a receiver that needs auth headers, set its endpoint with `T3CODE_OTLP_*_URL` plus `T3CODE_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
