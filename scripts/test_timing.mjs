const BASE = 'http://localhost:8080/api';

async function main() {
  const loginRes = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@grabmyseat.test', password: 'Passw0rd!demo' }),
  }).then(r => r.json());

  const token = loginRes.access_token;
  const authHeaders = { Authorization: `Bearer ${token}` };

  for (const ep of ['/admin/integrity', '/admin/analytics/occupancy']) {
    const t0 = Date.now();
    try {
      process.stdout.write(`Fetching GET ${ep}... `);
      const res = await fetch(`${BASE}${ep}`, {
        method: 'GET',
        headers: authHeaders,
        signal: AbortSignal.timeout(30000),
      });
      const json = await res.json();
      console.log(`${res.status} (${Date.now() - t0}ms):`, JSON.stringify(json).slice(0, 100));
    } catch (err) {
      console.log(`ERROR (${Date.now() - t0}ms): ${err.message}`);
    }
  }
}

main().catch(console.error);
