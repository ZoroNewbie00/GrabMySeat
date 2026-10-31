# GrabMySeat Load Test Report

**Date**: 2026-10-29

| Route | n | OK | RPS | p95 | max |
|---|---|---|---|---|---|
| `GET /movies` | 20 | 100% | 1818/s | 3.0ms | 3.0ms |
| `GET /cities` | 20 | 60% | 4000/s | 1.4ms | 1.4ms |
| `GET /shows` | 20 | 0% | 5000/s | 0.8ms | 0.8ms |
| `GET /food` | 20 | 0% | 10000/s | 0.6ms | 0.6ms |
| `GET /shows/1/seats` | 6 | 0% | 6000/s | 0.2ms | 0.2ms |
| `GET /auth/me` | 20 | 100% | 5000/s | 1.0ms | 1.0ms |
| `GET /auth/sessions` | 20 | 100% | 3333/s | 1.6ms | 1.6ms |
| `GET /bookings` | 20 | 100% | 2500/s | 1.6ms | 1.6ms |
| `GET /bookings/pending` | 20 | 100% | 2857/s | 1.3ms | 1.3ms |
| `GET /admin/coupons` | 20 | 100% | 3333/s | 1.3ms | 1.3ms |
| `GET /admin/movies` | 20 | 100% | 3333/s | 1.2ms | 1.2ms |
| `GET /admin/theatres` | 20 | 100% | 3333/s | 1.0ms | 1.0ms |
| `GET /admin/shows` | 20 | 100% | 2000/s | 3.3ms | 3.3ms |
| `GET /admin/analytics/daily-summary` | 20 | 100% | 2500/s | 1.8ms | 1.8ms |
| `GET /admin/analytics/occupancy` | 10 | 100% | 12/s | 163.6ms | 163.6ms |
| `GET /admin/analytics/top-movies` | 20 | 100% | 3333/s | 1.6ms | 1.6ms |
| `GET /admin/audit` | 20 | 100% | 3333/s | 1.7ms | 1.7ms |
| `GET /admin/audit/verify` | 20 | 100% | 3333/s | 1.2ms | 1.2ms |
| `POST /admin/analytics/daily-summary/refresh` | 3 | 100% | 200/s | 6.2ms | 6.2ms |
