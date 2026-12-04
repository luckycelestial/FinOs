# FinOS Scalability Benchmark Report (10,00,000 Synthetic Transactions)

Generated at: 2026-12-04T22:44:11.880Z
Database: PostgreSQL 17.12 (`finos_bench` — **1,000,000** synthetic transactions across 20 profiles, **50,000** rows for `bench_target`)
Synthetic generation time: 74.04s

## 1. Scalability Benchmark Comparison

| Metric | Current (Full-Scan / Uncached) | Optimized (DB Pagination + Aggregates + Cached Context) |
| :--- | :--- | :--- |
| **Dashboard response time** | **3951.37 ms** (cold 50k row scan) | **96.77 ms** avg / **380.54 ms** p95 |
| **Database rows scanned (`EXPLAIN ANALYZE`)** | **50,000 rows** (377.224 ms) | **25 rows** (1332.495 ms) · Partitioned: **0 rows** (0.063 ms) |
| **API memory consumption (heap delta)** | **139.74 MB** (single full-scan call) | **-1.73 MB** (100 concurrent cached reads) |
| **CPU utilization** | **3815.5 ms** CPU (1 request) | **630.9 ms** CPU (100 requests) |
| **Concurrent request capacity** | ~0.3 req/s | **230.9 req/s** (Dashboard) · **6.3 req/s** (Paginated History) |
| **Estimated compute cost / 1,000 requests** | $0.1976 | **$0.0048** |

## 2. Implemented P0 / P1 / P2 Engineering Controls

- **P0 — DB-Level Pagination & Filtering:** `queryTransactionsPaginated` uses composite indexes + `LIMIT/OFFSET` + `COUNT(*) OVER()`.
- **P0 — Daily & Monthly Aggregation Tables:** `finos_daily_aggregates` and `finos_monthly_aggregates` updated incrementally.
- **P0 — Incremental Event Processing:** `appendTransactionIncremental` writes single rows + aggregates + outbox atomically.
- **P1 — Transactional Outbox:** `finos_outbox` drained via `FOR UPDATE SKIP LOCKED` (processed=0, remaining=0).
- **P1 — Cached Financial Context:** Two-tier LRU + `finos_context_cache` with mutation invalidation.
- **P1 — Data Minimization Policy:** Pruned 0 expired telemetry events & purged 0 old outbox entries.
- **P2 — Time-Based Partitioning:** `finos_transactions_partitioned` (`PARTITION BY RANGE (timestamp)`).
- **P2 — Archival & ClickHouse Export:** Exported 500 cold rows to compressed `.jsonl.gz` + generated ClickHouse `MergeTree` DDL.
