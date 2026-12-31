-- Upstream cost rates are stored beside user-facing point prices so every
-- settled call can produce an immutable supplier-cost event without relying
-- on a manual reconciliation step.

ALTER TABLE model_prices
  ADD COLUMN provider_input_cost_micros_per_million BIGINT,
  ADD COLUMN provider_cached_input_cost_micros_per_million BIGINT,
  ADD COLUMN provider_output_cost_micros_per_million BIGINT,
  ADD CONSTRAINT model_prices_provider_cost_rates_check CHECK (
    (
      provider_input_cost_micros_per_million IS NULL
      AND provider_cached_input_cost_micros_per_million IS NULL
      AND provider_output_cost_micros_per_million IS NULL
    )
    OR (
      provider_input_cost_micros_per_million >= 0
      AND provider_cached_input_cost_micros_per_million >= 0
      AND provider_output_cost_micros_per_million >= 0
    )
  );
