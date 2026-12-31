# Reproducibility check example

```bash
python scripts/reproducibility_check.py \
  --project examples/project \
  --command "python analysis.py" \
  --outputs outputs/metrics.json \
  --outputs outputs/predictions.csv \
  --inputs data/input.csv \
  --environment requirements.txt \
  --seed 42 \
  --out /tmp/repro-report.json
```

`repro.json` is a human-readable manifest; pass the same values on the CLI.