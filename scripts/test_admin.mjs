const BASE = 'http://localhost:8080/api';

async function main() {
  const loginRes = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@grabmyseat.test', password: 'Passw0rd!demo' }),
  }).then(r => r.json());

  const token = loginRes.access_token;
  console.log('Logged in as admin.');

  const authHeaders = { Authorization: `Bearer ${token}` };

  const endpoints = [
    ['GET', '/admin/integrity'],
    ['GET', '/admin/audit?limit=10'],
    ['GET', '/admin/audit/verify'],
    ['GET', '/admin/revenue/theatres'],
    ['GET', '/admin/analytics/daily-summary'],
    ['GET', '/admin/analytics/top-movies'],
    ['GET', '/admin/analytics/occupancy'],
    ['GET', '/admin/analytics/occupancy/theatres'],
    ['GET', '/admin/analytics/coupons'],
    ['GET', '/admin/analytics/food'],
    ['GET', '/admin/analytics/refunds'],
    ['GET', '/admin/activity'],
    ['GET', '/admin/alerts/no-shows'],
    ['GET', '/admin/customers/inactive'],
    ['GET', '/admin/movies'],
    ['GET', '/admin/theatres'],
    ['GET', '/admin/shows'],
    ['GET', '/admin/coupons'],
    ['GET', '/admin/food'],
    ['GET', '/auth/sessions'],
  ];

  for (const [method, ep] of endpoints) {
    try {
      process.stdout.write(`Fetching ${method} ${ep}... `);
      const res = await fetch(`${BASE}${ep}`, {
        method,
        headers: authHeaders,
        signal: AbortSignal.timeout(6000),
      });
      const json = await res.json();
      console.log(`${res.status}:`, Array.isArray(json) ? `Array(${json.length})` : JSON.stringify(json).slice(0, 80));
    } catch (err) {
      console.log(`ERROR: ${err.message}`);
    }
  }
}

main().catch(console.error);
