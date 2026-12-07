"""Deterministic, bounded scientific job implementations.

This module runs in a separate worker process. It deliberately exposes a small
allowlist; never execute user-supplied Python or shell commands.
"""
from __future__ import annotations

import math
import random
import statistics
from typing import Any


def execute_job(job_type: str, payload: dict[str, Any]) -> dict[str, Any]:
    if job_type == "monte_carlo_pi":
        samples = int(payload.get("samples", 100_000))
        if not 1 <= samples <= 2_000_000:
            raise ValueError("samples must be between 1 and 2,000,000")
        seed = int(payload.get("seed", 42))
        rng = random.Random(seed)
        inside = sum(1 for _ in range(samples) if (lambda x, y: x*x + y*y <= 1)(rng.random(), rng.random()))
        estimate = 4.0 * inside / samples
        standard_error = 4.0 * math.sqrt((inside / samples) * (1 - inside / samples) / samples)
        return {
            "task": job_type,
            "samples": samples,
            "seed": seed,
            "hits": inside,
            "estimate": estimate,
            "standard_error": standard_error,
            "absolute_error": abs(estimate - math.pi),
            "reference_value": math.pi,
            "execution_engine": "python-worker",
            "scientific_note": "Demonstration benchmark only; not a nuclear-physics simulation.",
        }

    if job_type == "descriptive_statistics":
        values = payload.get("values")
        if not isinstance(values, list) or not 1 <= len(values) <= 100_000:
            raise ValueError("values must be a list containing 1 to 100,000 numbers")
        data = [float(x) for x in values]
        if not all(math.isfinite(x) for x in data):
            raise ValueError("values must all be finite numbers")
        return {
            "task": job_type,
            "count": len(data),
            "mean": statistics.fmean(data),
            "median": statistics.median(data),
            "minimum": min(data),
            "maximum": max(data),
            "sample_standard_deviation": statistics.stdev(data) if len(data) > 1 else None,
            "execution_engine": "python-worker",
        }

    raise ValueError(f"Unsupported job type: {job_type}")
