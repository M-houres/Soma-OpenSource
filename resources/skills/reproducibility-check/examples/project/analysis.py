#!/usr/bin/env python3
"""Deterministic example used by the reproducibility-check smoke test."""

import csv
import json
import random
from pathlib import Path


def main() -> None:
    root = Path(__file__).resolve().parent
    rows = list(csv.DictReader((root / "data" / "input.csv").open(encoding="utf-8")))
    values = [float(row["value"]) for row in rows]
    sample = random.Random(42).sample(values, k=min(3, len(values)))
    output = root / "outputs"
    output.mkdir(exist_ok=True)
    (output / "metrics.json").write_text(
        json.dumps(
            {
                "n": len(values),
                "mean": sum(values) / len(values),
                "sample": sample,
            },
            indent=2,
            sort_keys=True,
        )
        + "\n",
        encoding="utf-8",
    )
    with (output / "predictions.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["value", "squared"])
        for value in values:
            writer.writerow([value, value * value])


if __name__ == "__main__":
    main()