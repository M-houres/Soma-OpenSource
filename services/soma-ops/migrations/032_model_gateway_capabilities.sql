-- Publish the capabilities of the currently enabled upstream model so desktop clients can choose
-- context, output and multimodal behavior from the catalog instead of guessing.
-- Source: https://api-docs.deepseek.com/quick_start/pricing (captured 2026-11-02)
-- Existing operator overrides win because the current metadata is merged on the right.

UPDATE model_prices
SET metadata = jsonb_build_object(
      'contextWindow', 1000000,
      -- The upstream advertises 384K, but the gateway currently enforces a 32K output cap.
      -- Publish the enforceable number so clients do not request a limit we will reject.
      'maxOutputTokens', 32768,
      'supportsImageInput', true,
      'supportsToolCalls', true,
      'supportsStreaming', true,
      'capabilitiesSource', 'https://api-docs.deepseek.com/quick_start/pricing',
      'capabilitiesCapturedAt', '2026-11-02'
    ) || metadata,
    updated_at = now()
WHERE model_key = 'deepseek-flash';
