/**
 * Real Runtime Metrics Collector (Zero fake or random numbers).
 * Tracks actual HTTP latency, throughput, error counts, intelligence engine calls,
 * duplicate rejections, and process memory/CPU usage.
 */

export class MetricsCollector {
  constructor() {
    this.startedAt = Date.now();
    this.totalRequests = 0;
    this.errorCount = 0;
    this.latenciesMs = [];
    this.intelligenceCalls = {
      contextDashboard: 0,
      preflight: 0,
      forecast: 0,
      anomalies: 0,
      categorize: 0,
      assistant: 0
    };
    this.rejections = {
      duplicateEvents: 0,
      duplicateTransactions: 0,
      insufficientFunds: 0
    };
  }

  recordRequest(durationMs, statusCode) {
    this.totalRequests += 1;
    if (statusCode >= 500) this.errorCount += 1;
    if (Number.isFinite(durationMs)) {
      this.latenciesMs.push(durationMs);
      if (this.latenciesMs.length > 500) {
        this.latenciesMs.shift();
      }
    }
  }

  recordIntelligence(key) {
    if (key in this.intelligenceCalls) {
      this.intelligenceCalls[key] += 1;
    }
  }

  recordRejection(key) {
    if (key in this.rejections) {
      this.rejections[key] += 1;
    }
  }

  snapshot() {
    const sorted = [...this.latenciesMs].sort((a, b) => a - b);
    const avgLatencyMs =
      sorted.length > 0
        ? Math.round((sorted.reduce((s, x) => s + x, 0) / sorted.length) * 100) / 100
        : 0;
    const p95LatencyMs =
      sorted.length > 0
        ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] * 100) / 100
        : 0;

    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const uptimeSec = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));

    return {
      uptimeSec,
      totalRequests: this.totalRequests,
      errorCount: this.errorCount,
      errorRatePct:
        this.totalRequests > 0 ? Math.round((this.errorCount / this.totalRequests) * 10000) / 100 : 0,
      avgLatencyMs,
      p95LatencyMs,
      requestsPerSec: Math.round((this.totalRequests / uptimeSec) * 100) / 100,
      memoryMb: {
        rss: Math.round((mem.rss / (1024 * 1024)) * 100) / 100,
        heapUsed: Math.round((mem.heapUsed / (1024 * 1024)) * 100) / 100,
        heapTotal: Math.round((mem.heapTotal / (1024 * 1024)) * 100) / 100
      },
      cpuMs: {
        user: Math.round((cpu.user / 1000) * 100) / 100,
        system: Math.round((cpu.system / 1000) * 100) / 100
      },
      intelligenceCalls: { ...this.intelligenceCalls },
      rejections: { ...this.rejections }
    };
  }
}
