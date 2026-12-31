-- The launch row originally stored final 3x user rates while also setting
-- cost_multiplier_bps to 30000, so settlement applied the markup twice. Store
-- base rates in the price columns and let the configured multiplier produce
-- the public and charged rates exactly once.

UPDATE model_prices
SET input_points_per_million = 2007,
    cached_input_points_per_million = 40,
    output_points_per_million = 8026,
    metadata = metadata || jsonb_build_object(
      'markupBps', 30000,
      'pricingModel', 'base_points_then_markup',
      'correction', '016_model_price_base_rate_correction',
      'effectivePointsPerMillionAfterMarkup', jsonb_build_object(
        'input', 6021,
        'cachedInput', 120,
        'output', 24078
      )
    ),
    updated_at = now()
WHERE model_key = 'deepseek-flash'
  AND input_points_per_million = 6020
  AND cached_input_points_per_million = 121
  AND output_points_per_million = 24078
  AND cost_multiplier_bps = 30000;
