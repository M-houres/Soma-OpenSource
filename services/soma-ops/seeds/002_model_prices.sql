-- Initial launch price for the only upstream enabled in the first release.
-- The upstream list price varies between peak and off-peak hours. The point
-- rates below are base rates before the internal markup is applied. Runtime
-- settlement and the public catalog both apply cost_multiplier_bps exactly
-- once. This default uses peak USD rates so a static price does not sell below
-- cost during normal weekday usage. Operators can update the row through the
-- admin console without shipping a desktop release; repeated seeds never
-- overwrite it.
--
-- Source: https://api-docs.deepseek.com/quick_start/pricing (captured 2026-10-23)
-- USD/CNY: 6.688225 (exchangerate-api.com snapshot 2026-10-23)
-- Multiplier: 3.0x, represented internally as 30000 basis points.

INSERT INTO model_prices (
  model_key,
  display_name,
  input_points_per_million,
  cached_input_points_per_million,
  output_points_per_million,
  provider_input_cost_micros_per_million,
  provider_cached_input_cost_micros_per_million,
  provider_output_cost_micros_per_million,
  cost_multiplier_bps,
  is_active,
  effective_at,
  metadata
) VALUES (
  'deepseek-flash',
  'DeepSeek Flash',
  2007,
  40,
  8026,
  2006468,
  40129,
  8025870,
  30000,
  true,
  now(),
  '{"provider":"deepseek","pricingBasis":"peak-list-price","fxUsdCny":6.688225,"fxCapturedAt":"2026-10-23","pricingSource":"https://api-docs.deepseek.com/quick_start/pricing","contextWindow":1000000,"maxOutputTokens":384000,"supportsImageInput":true,"supportsToolCalls":true,"supportsStreaming":true,"capabilitiesSource":"https://api-docs.deepseek.com/quick_start/pricing","capabilitiesCapturedAt":"2026-11-02"}'::jsonb
)
ON CONFLICT (model_key) DO NOTHING;
