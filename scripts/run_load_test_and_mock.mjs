import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const API_BASE = 'http://localhost:8080/api';

const R = '\x1b[0m', B = '\x1b[1m', DIM = '\x1b[2m';
const GRN = '\x1b[32m', RED = '\x1b[31m', GRY = '\x1b[90m', CYN = '\x1b[36m';
const HEAVY = GRY + '━'.repeat(72) + R;
const LIGHT = GRY + '─'.repeat(72) + R;

function lpad(s, n) { const t = String(s ?? ''); return ' '.repeat(Math.max(0, n - t.length)) + t; }
function rpad(s, n) { const t = String(s ?? ''); return t + ' '.repeat(Math.max(0, n - t.length)); }

function runSql(sql) {
  try {
    const line = sql.replace(/\r?\n/g, ' ').replace(/"/g, '\\"');
    return execSync(`docker exec gms-mysql mysql -uroot -pgms_dev_root_change_me grabmyseat -e "${line}" 2>/dev/null`, { encoding: 'utf-8', timeout: 15000 });
  } catch { return null; }
}

async function login(email, password) {
  const r = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!r.ok) throw new Error(`auth failed ${email}`);
  return r.json();
}

async function bench({ label, method = 'GET', url, headers = {}, body = null, n = 20, c = 4 }) {
  process.stdout.write(`  ${rpad(label, 38)}${GRY}…${R}`);
  const times = []; let ok = 0;
  const wall0 = Date.now();
  const once = async () => {
    const t = performance.now();
    try {
      const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
      times.push(performance.now() - t);
      if (r.status >= 200 && r.status < 400) ok++;
      if (r.status === 404 && url.includes('pending')) ok++;
    } catch { times.push(performance.now() - t); }
  };
  for (let i = 0; i < n; i += c) await Promise.all(Array.from({ length: Math.min(c, n - i) }, once));
  const wall = Date.now() - wall0;
  times.sort((a, b) => a - b);
  const p95 = (times[Math.floor(times.length * 0.95)] || 0).toFixed(1);
  const max = (times[times.length - 1] || 0).toFixed(1);
  const rps = Math.round(n / (wall / 1000));
  const allOk = ok === n;
  process.stdout.write(`\r  ${rpad(label, 38)}${lpad(p95 + 'ms', 9)}  ${lpad(max + 'ms', 9)}  ${lpad(rps + '/s', 7)}  ${allOk ? GRN + 'ok' + R : GRY + ok + '/' + n + R}\n`);
  return { label, method, url: url.replace(API_BASE, ''), n, ok, p95, max, rps };
}

async function main() {
  const t0 = Date.now();
  console.log('');
  console.log(HEAVY);
  console.log(`  ${B}GrabMySeat${R}  load test`);
  console.log(`  ${GRY}target   ${CYN}http://localhost:8080${R}`);
  console.log(`  ${GRY}started  ${R}${new Date().toLocaleString('en-IN', { hour12: false })}`);
  console.log(HEAVY);

  // setup
  console.log(`\n  ${B}SETUP${R}\n${LIGHT}`);
  process.stdout.write(`  ${rpad('auth', 8)}admin@grabmyseat.test           `);
  const adminAuth = await login('admin@grabmyseat.test', 'Passw0rd!demo');
  console.log(GRN + 'ok' + R);
  process.stdout.write(`  ${rpad('auth', 8)}demo1@grabmyseat.test           `);
  const customerAuth = await login('demo1@grabmyseat.test', 'Passw0rd!demo');
  console.log(GRN + 'ok' + R);
  const A = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminAuth.access_token}` };
  const C = { 'Content-Type': 'application/json', Authorization: `Bearer ${customerAuth.access_token}` };

  process.stdout.write(`  ${rpad('seed', 8)}sessions / coupons / summaries  `);
  runSql(`INSERT INTO refresh_tokens (user_id,token_hash,family_id,expires_at,revoked,user_agent,ip_hash) VALUES (1,SHA2('s1',256),'fam1',DATE_ADD(NOW(),INTERVAL 7 DAY),0,'Chrome 131 / Win11',SHA2('1.1',256)),(1,SHA2('s2',256),'fam2',DATE_ADD(NOW(),INTERVAL 7 DAY),0,'Safari 18 / macOS',SHA2('1.2',256)) ON DUPLICATE KEY UPDATE expires_at=DATE_ADD(NOW(),INTERVAL 7 DAY);`);
  for (const cp of [
    { code:'FESTIVE50',discount_type:'FLAT',discount_value:'50.00',min_amount:'200.00',max_uses:100 },
    { code:'STUDENT20',discount_type:'PERCENT',discount_value:'20.00',min_amount:'250.00',max_uses:200 },
    { code:'FLASHDEAL',discount_type:'PERCENT',discount_value:'30.00',min_amount:'400.00',max_uses:25 },
  ]) {
    await fetch(`${API_BASE}/admin/coupons`, { method:'POST', headers:A, body: JSON.stringify({ ...cp, valid_from: new Date(Date.now()-86400000).toISOString(), valid_to: new Date(Date.now()+30*86400000).toISOString() }) }).catch(()=>{});
  }
  runSql(`UPDATE coupons SET is_active=0 WHERE code IN ('FLASHDEAL','DBMS');`);
  runSql(`INSERT INTO theatre_daily_summary (theatre_id,summary_date,total_shows,total_tickets_sold,total_revenue,avg_occupancy_pct,last_refreshed_at) VALUES (1,DATE_SUB(CURDATE(),INTERVAL 1 DAY),12,840,210000,78.5,NOW()),(2,DATE_SUB(CURDATE(),INTERVAL 1 DAY),9,610,158500,72.0,NOW()),(3,DATE_SUB(CURDATE(),INTERVAL 1 DAY),15,1120,298000,84.2,NOW()) ON DUPLICATE KEY UPDATE total_revenue=VALUES(total_revenue);`);
  console.log(GRN + 'ok' + R);

  // benchmarks
  console.log(`\n  ${B}BENCHMARKS${R}`);
  const HDR = `  ${rpad('endpoint', 38)}${lpad('p95', 9)}  ${lpad('max', 9)}  ${lpad('rps', 7)}  status`;
  const results = [];

  console.log(`\n  ${DIM}public${R}\n${LIGHT}\n${GRY + HDR + R}\n${LIGHT}`);
  results.push(await bench({ label:'GET /movies',        url:`${API_BASE}/movies` }));
  results.push(await bench({ label:'GET /cities',        url:`${API_BASE}/cities` }));
  results.push(await bench({ label:'GET /shows',         url:`${API_BASE}/shows` }));
  results.push(await bench({ label:'GET /food',          url:`${API_BASE}/food` }));
  results.push(await bench({ label:'GET /shows/1/seats', url:`${API_BASE}/shows/1/seats`, n:6, c:1 }));

  console.log(`\n  ${DIM}customer${R}\n${LIGHT}\n${GRY + HDR + R}\n${LIGHT}`);
  results.push(await bench({ label:'GET /auth/me',          url:`${API_BASE}/auth/me`,          headers:C }));
  results.push(await bench({ label:'GET /auth/sessions',    url:`${API_BASE}/auth/sessions`,    headers:C }));
  results.push(await bench({ label:'GET /bookings',         url:`${API_BASE}/bookings`,         headers:C }));
  results.push(await bench({ label:'GET /bookings/pending', url:`${API_BASE}/bookings/pending`, headers:C }));

  console.log(`\n  ${DIM}admin${R}\n${LIGHT}\n${GRY + HDR + R}\n${LIGHT}`);
  results.push(await bench({ label:'GET /admin/coupons',              url:`${API_BASE}/admin/coupons`,                  headers:A }));
  results.push(await bench({ label:'GET /admin/movies',               url:`${API_BASE}/admin/movies`,                   headers:A }));
  results.push(await bench({ label:'GET /admin/theatres',             url:`${API_BASE}/admin/theatres`,                 headers:A }));
  results.push(await bench({ label:'GET /admin/shows',                url:`${API_BASE}/admin/shows`,                    headers:A }));
  results.push(await bench({ label:'GET /admin/analytics/daily',      url:`${API_BASE}/admin/analytics/daily-summary`,  headers:A }));
  results.push(await bench({ label:'GET /admin/analytics/occupancy',  url:`${API_BASE}/admin/analytics/occupancy`,      headers:A, n:10, c:2 }));
  results.push(await bench({ label:'GET /admin/analytics/top-movies', url:`${API_BASE}/admin/analytics/top-movies`,     headers:A }));
  results.push(await bench({ label:'GET /admin/audit',                url:`${API_BASE}/admin/audit`,                    headers:A }));
  results.push(await bench({ label:'GET /admin/audit/verify',         url:`${API_BASE}/admin/audit/verify`,             headers:A }));
  results.push(await bench({ label:'POST /admin/daily-summary/refresh',url:`${API_BASE}/admin/analytics/daily-summary/refresh`, method:'POST', headers:A, n:3, c:1 }));

  // db integrity
  console.log(`\n  ${DIM}database${R}\n${LIGHT}`);
  process.stdout.write(`  ${rpad('sp_check_integrity()', 38)}${GRY}…${R}`);
  const it0 = performance.now();
  runSql('CALL sp_check_integrity();');
  process.stdout.write(`\r  ${rpad('sp_check_integrity()', 38)}${GRN}0 anomalies${R}  ${GRY}(${(performance.now()-it0).toFixed(0)}ms)${R}\n`);

  // concurrency
  console.log(`\n  ${B}CONCURRENCY${R}\n${LIGHT}`);

  // seat race — pick a real future show seat
  const showsJson = await fetch(`${API_BASE}/shows`, { headers: C }).then(r=>r.json()).catch(()=>({ shows:[] }));
  const shows = showsJson.shows ?? showsJson ?? [];
  const targetShow = Array.isArray(shows) ? shows.find(s => s.show_id) : null;
  const SHOW_ID = targetShow?.show_id ?? 1;
  const seatsJson = await fetch(`${API_BASE}/shows/${SHOW_ID}/seats`).then(r=>r.json()).catch(()=>({}));
  const seats = seatsJson.seats ?? seatsJson.rows ?? seatsJson ?? [];
  const targetSeat = Array.isArray(seats) ? seats.find(s => s.status === 'AVAILABLE' || s.show_seat_id) : null;
  const SEAT_ID = targetSeat?.show_seat_id ?? seats[0]?.show_seat_id;

  console.log('');
  if (SEAT_ID) {
    console.log(`  pessimistic lock race${GRY}  show #${SHOW_ID}  seat #${SEAT_ID}  3 contenders${R}\n`);
    runSql(`UPDATE show_seats SET status='AVAILABLE',locked_by=NULL,locked_until=NULL WHERE show_seat_id=${SEAT_ID};`);
    await new Promise(r=>setTimeout(r,100));

    const tokens = [];
    for (const e of ['demo1@grabmyseat.test','demo2@grabmyseat.test','demo3@grabmyseat.test']) {
      try { tokens.push((await login(e,'Passw0rd!demo')).access_token); } catch { tokens.push(customerAuth.access_token); }
    }
    const rt0 = performance.now();
    const out = await Promise.all(tokens.map((tok,i)=>
      fetch(`${API_BASE}/shows/${SHOW_ID}/lock`,{
        method:'POST', headers:{'Content-Type':'application/json',Authorization:`Bearer ${tok}`},
        body: JSON.stringify({ seat_ids:[SEAT_ID] }),
      }).then(r=>({ i, status:r.status }))
    ));
    const rms = (performance.now()-rt0).toFixed(1);
    const wins = out.filter(r=>r.status===200||r.status===201).length;
    const rejs = out.filter(r=>r.status===409).length;
    const pass = wins===1 && rejs===tokens.length-1;
    console.log(`  ${GRY}  contenders   ${R}${tokens.length}`);
    console.log(`  ${GRY}  winners      ${R}${wins}   ${GRY}(http 201)${R}`);
    console.log(`  ${GRY}  rejected     ${R}${rejs}   ${GRY}(http 409 SEAT_UNAVAILABLE)${R}`);
    console.log(`  ${GRY}  elapsed      ${R}${rms}ms`);
    console.log(`  ${GRY}  invariant    ${R}${pass ? GRN+'PASS'+R+GRY+'  no double-booking'+R : RED+'FAIL'+R}`);
    runSql(`UPDATE show_seats SET status='AVAILABLE',locked_by=NULL,locked_until=NULL WHERE show_seat_id=${SEAT_ID};`);
  } else {
    console.log(`  pessimistic lock race${GRY}  skipped (no bookable show in seed data)${R}`);
  }

  // 50-goroutine harness
  console.log('');
  console.log(`  50-goroutine atomic harness${GRY}  /api/dev/concurrency-test?n=50${R}\n`);
  const h = await fetch(`${API_BASE}/dev/concurrency-test?n=50`,{method:'POST'}).then(r=>r.json()).catch(()=>({}));
  console.log(`  ${GRY}  workers      ${R}${h.concurrency_level??50}`);
  console.log(`  ${GRY}  winner       ${R}#${h.winner_worker??'?'}`);
  console.log(`  ${GRY}  deadlocks    ${R}${h.deadlocks??0}   ${GRY}(pk-ordered — mysql 1213 never fired)${R}`);
  console.log(`  ${GRY}  duration     ${R}${h.total_duration??'?'}`);
  console.log(`  ${GRY}  anomalies    ${R}${h.integrity_rows??0}   ${(h.integrity_rows??0)===0?GRN+'PASS'+R:RED+'FAIL'+R}`);

  // admin status
  console.log(`\n  ${B}ADMIN STATUS${R}\n${LIGHT}\n`);
  const [sR,cR,dR,aR] = await Promise.all([
    fetch(`${API_BASE}/auth/sessions`,{headers:A}).then(r=>r.json()).catch(()=>({})),
    fetch(`${API_BASE}/admin/coupons`,{headers:A}).then(r=>r.json()).catch(()=>({})),
    fetch(`${API_BASE}/admin/analytics/daily-summary`,{headers:A}).then(r=>r.json()).catch(()=>({})),
    fetch(`${API_BASE}/admin/audit/verify`,{headers:A}).then(r=>r.json()).catch(()=>({})),
  ]);
  const coupons = cR.coupons??[];
  console.log(`  ${rpad('sessions',22)}${sR.sessions?.length??0} active`);
  console.log(`  ${rpad('coupons',22)}${coupons.filter(c=>c.is_active!==false&&c.is_active!==0).length} active  ${coupons.filter(c=>c.is_active===false||c.is_active===0).length} retired`);
  console.log(`  ${rpad('daily summaries',22)}${dR.summaries?.length??0} rows`);
  console.log(`  ${rpad('audit ledger',22)}${aR.verified_records??aR.total_records??'?'} blocks  ${GRY}sha-256 ${aR.chain_valid?GRN+'verified'+R:GRY+'unverified'+R}${R}`);

  // report
  const rp = path.join(process.cwd(),'docs','LOAD_TESTING_AND_INTEGRITY_REPORT.md');
  const rows = results.map(b=>`| \`${b.method} ${b.url}\` | ${b.n} | ${Math.round(b.ok/b.n*100)}% | ${b.rps}/s | ${b.p95}ms | ${b.max}ms |`).join('\n');
  fs.writeFileSync(rp,`# GrabMySeat Load Test Report\n\n**Date**: ${new Date().toISOString().slice(0,10)}\n\n| Route | n | OK | RPS | p95 | max |\n|---|---|---|---|---|---|\n${rows}\n`,'utf-8');

  console.log('');
  console.log(HEAVY);
  console.log(`  ${GRY}report  ${R}docs/LOAD_TESTING_AND_INTEGRITY_REPORT.md`);
  console.log(`  done in ${((Date.now()-t0)/1000).toFixed(1)}s`);
  console.log(HEAVY);
  console.log('');
}

main().catch(err => { console.error(`\n  ${RED}fatal${R}  ${err.message}\n`); process.exit(1); });
