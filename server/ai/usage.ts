import type { AiUsageRecord, ModelPricingEstimate } from './types.ts';

export function estimateCostUsd(
  pricing: ModelPricingEstimate | undefined,
  inputUnits: number,
  outputUnits: number,
): number | null {
  if (!pricing) return null;
  const inputCost = (Math.max(0, inputUnits) / 1000) * pricing.inputUsdPer1kUnits;
  const outputCost = (Math.max(0, outputUnits) / 1000) * pricing.outputUsdPer1kUnits;
  return Number((inputCost + outputCost).toFixed(6));
}

/**
 * In-memory usage/cost/latency ledger for Phase 1 gateway telemetry.
 * Stores metadata counts only (never prompts, media bytes, or API keys).
 */
export class AiUsageLedger {
  private readonly records: AiUsageRecord[] = [];
  private readonly maxRecords: number;

  constructor(maxRecords = 500) {
    this.maxRecords = maxRecords;
  }

  record(entry: AiUsageRecord): void {
    this.records.push(entry);
    if (this.records.length > this.maxRecords) {
      this.records.splice(0, this.records.length - this.maxRecords);
    }
  }

  getSummary() {
    let totalRequests = 0;
    let succeeded = 0;
    let failed = 0;
    let totalLatencyMs = 0;
    let totalEstimatedCostUsd = 0;
    let hasCostData = false;

    for (const r of this.records) {
      totalRequests += 1;
      if (r.status === 'succeeded') succeeded += 1;
      else failed += 1;
      totalLatencyMs += r.latencyMs;
      if (r.estimatedCostUsd !== null) {
        totalEstimatedCostUsd += r.estimatedCostUsd;
        hasCostData = true;
      }
    }

    return {
      totalRequests,
      succeeded,
      failed,
      averageLatencyMs:
        totalRequests > 0 ? Math.round(totalLatencyMs / totalRequests) : 0,
      totalEstimatedCostUsd: hasCostData
        ? Number(totalEstimatedCostUsd.toFixed(6))
        : null,
      recent: this.records.slice(-10),
    };
  }
}
