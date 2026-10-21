import React, { useState, useEffect, useCallback, useRef } from 'react';
import { devService } from '../../services/devService';

export const SQLInspector = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [logs, setLogs] = useState([]);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [activeTab, setActiveTab] = useState('queries'); // queries, concurrency, grants
  const [concurrencyResult, setConcurrencyResult] = useState(null);
  const [grantsResult, setGrantsResult] = useState(null);
  const [auditResult, setAuditResult] = useState(null);
  const [loadingAction, setLoadingAction] = useState(false);
  const [inspectorError, setInspectorError] = useState(null);
  const inFlightFetchRef = useRef(null);

  const fetchLogs = useCallback(async () => {
    if (inFlightFetchRef.current) {
      return inFlightFetchRef.current;
    }

    inFlightFetchRef.current = (async () => {
      try {
        const data = await devService.getSQLLogs(40);
        if (data && data.queries) {
          setLogs(data.queries);
        }
      } catch {
        // Ignore if dev endpoint temporarily unavailable
      }
    })();

    try {
      await inFlightFetchRef.current;
    } finally {
      inFlightFetchRef.current = null;
    }
  }, []);

  useEffect(() => {
    fetchLogs();
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchLogs();
    }, 3000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchLogs]);

  const handleRunConcurrency = async () => {
    setLoadingAction(true);
    setInspectorError(null);
    try {
      const res = await devService.runConcurrencyTest(20);
      setConcurrencyResult(res);
      setActiveTab('concurrency');
    } catch (err) {
      setInspectorError('Concurrency test error: ' + (err?.response?.data?.error || err.message));
    } finally {
      setLoadingAction(false);
      fetchLogs();
    }
  };

  const handleInspectGrants = async () => {
    setLoadingAction(true);
    setInspectorError(null);
    try {
      const res = await devService.getGrants();
      setGrantsResult(res);
      setActiveTab('grants');
    } catch (err) {
      setInspectorError('Grants fetch error: ' + (err?.response?.data?.error || err.message));
    } finally {
      setLoadingAction(false);
    }
  };

  const handleVerifyAudit = async () => {
    setLoadingAction(true);
    setInspectorError(null);
    try {
      const res = await devService.verifyAuditChain();
      setAuditResult(res);
      setActiveTab('audit');
    } catch (err) {
      setInspectorError('Audit verify error: ' + (err?.response?.data?.error || err.message));
    } finally {
      setLoadingAction(false);
    }
  };

  return (
    <>
      {/* Floating Toggle Pill */}
      <div className="fixed bottom-4 right-4 z-50">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2 px-3 py-2 bg-neutral-900 text-white rounded-full shadow-2xl border border-neutral-700 hover:border-red-600 hover:bg-neutral-800 transition-all font-mono text-xs font-semibold"
          title="Open DBMS SQL Inspector"
        >
          <span className="flex h-2 w-2 rounded-full bg-red-500 animate-pulse" />
          <span>SQL Inspector</span>
          <span className="bg-neutral-800 text-red-400 px-1.5 py-0.5 rounded-full text-[10px]">
            {logs.length}
          </span>
        </button>
      </div>

      {/* Slide-over Drawer */}
      {isOpen && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-2xl bg-neutral-950 text-neutral-100 shadow-2xl border-l border-neutral-800 flex flex-col font-mono">
          {/* Header */}
          <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-900/80">
            <div>
              <h3 className="font-bold text-sm text-red-500">DBMS SQL Inspector</h3>
              <p className="text-[11px] text-neutral-400">Live MySQL 8 Query Ring Buffer & Concurrency Lab</p>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1 text-xs text-neutral-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  onChange={(e) => setAutoRefresh(e.target.checked)}
                  className="rounded bg-neutral-800 border-neutral-700 text-red-600 focus:ring-0"
                />
                Auto-Refresh
              </label>
              <button
                onClick={() => setIsOpen(false)}
                className="text-neutral-400 hover:text-white text-lg font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Action Tabs & Viva Tools Bar */}
          <div className="px-4 py-2 border-b border-neutral-800 bg-neutral-900/50 flex flex-wrap gap-2 text-xs">
            <button
              onClick={() => { setActiveTab('queries'); setInspectorError(null); }}
              className={`px-2.5 py-1 rounded transition-colors ${
                activeTab === 'queries' ? 'bg-red-600 text-white font-bold' : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
              }`}
            >
              Queries ({logs.length})
            </button>
            <button
              onClick={handleRunConcurrency}
              disabled={loadingAction}
              className={`px-2.5 py-1 rounded transition-colors flex items-center gap-1 ${
                activeTab === 'concurrency' ? 'bg-red-600 text-white font-bold' : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
              }`}
            >
              20-Goroutine Race
            </button>
            <button
              onClick={handleInspectGrants}
              disabled={loadingAction}
              className={`px-2.5 py-1 rounded transition-colors flex items-center gap-1 ${
                activeTab === 'grants' ? 'bg-red-600 text-white font-bold' : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
              }`}
            >
              DCL Grants
            </button>
            <button
              onClick={handleVerifyAudit}
              disabled={loadingAction}
              className={`px-2.5 py-1 rounded transition-colors flex items-center gap-1 ${
                activeTab === 'audit' ? 'bg-red-600 text-white font-bold' : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
              }`}
            >
              SHA-256 Chain
            </button>
            <button
              onClick={fetchLogs}
              className="ml-auto px-2 py-1 text-neutral-400 hover:text-white"
              title="Refresh"
            >
              Refresh
            </button>
          </div>

          {inspectorError && (
            <div className="mx-4 mt-3 p-2.5 bg-red-950/80 border border-red-800 text-red-300 rounded text-xs flex justify-between items-center">
              <span>{inspectorError}</span>
              <button onClick={() => setInspectorError(null)} className="text-red-400 hover:text-white font-bold ml-2">
                ✕
              </button>
            </div>
          )}

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {activeTab === 'queries' && (
              <>
                {logs.length === 0 ? (
                  <div className="text-center py-12 text-slate-500 text-xs">
                    No database queries captured yet. Perform browsing, booking, or admin operations to inspect live SQL.
                  </div>
                ) : (
                  logs.slice().reverse().map((entry, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-slate-900/90 rounded border border-slate-800 hover:border-slate-700 transition-all text-xs"
                    >
                      <div className="flex items-center justify-between mb-1.5 text-[11px]">
                        <span className="font-semibold text-pink-400 bg-pink-950/40 px-1.5 py-0.5 rounded border border-pink-900/50">
                          {entry.endpoint || '/api'}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold ${
                              entry.duration_ms < 5
                                ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                                : entry.duration_ms < 50
                                ? 'bg-amber-950 text-amber-400 border border-amber-800'
                                : 'bg-rose-950 text-rose-400 border border-rose-800'
                            }`}
                          >
                            {entry.duration_ms.toFixed(2)} ms
                          </span>
                          <span className="text-slate-500">
                            {new Date(entry.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                      </div>
                      <pre className="text-emerald-300 font-mono text-[11px] whitespace-pre-wrap break-all bg-black/40 p-2 rounded">
                        {entry.query}
                      </pre>
                      {entry.params && entry.params.length > 0 && (
                        <div className="mt-1.5 text-[10px] text-slate-400 flex items-center gap-1 flex-wrap">
                          <span className="text-slate-500 font-semibold">PARAMS:</span>
                          {entry.params.map((p, pIdx) => (
                            <span key={pIdx} className="bg-slate-800 text-slate-300 px-1 rounded">
                              {typeof p === 'object' ? JSON.stringify(p) : String(p)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </>
            )}

            {activeTab === 'concurrency' && concurrencyResult && (
              <div className="space-y-3 text-xs">
                <div className="p-3 bg-neutral-900 border border-neutral-800 rounded">
                  <h4 className="font-bold text-neutral-200 mb-1">20-Worker Pessimistic Lock Race Proof</h4>
                  <p className="text-neutral-400 text-[11px]">
                    20 concurrent goroutines competed for the same row using <code className="text-red-400">SELECT ... FOR UPDATE</code>.
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                    <div>Winner Worker: <span className="text-red-400 font-bold">Worker #{concurrencyResult.winner_worker}</span></div>
                    <div>Deadlocks Occurred: <span className="text-red-400 font-bold">{concurrencyResult.deadlocks}</span></div>
                    <div>Integrity Violations: <span className="text-red-400 font-bold">{concurrencyResult.integrity_rows}</span></div>
                    <div>Total Execution Time: <span className="text-neutral-300 font-bold">{concurrencyResult.total_duration}</span></div>
                  </div>
                </div>
                <div className="space-y-1">
                  <h5 className="text-[11px] font-bold text-neutral-400 uppercase">Per-Worker Outcome</h5>
                  {concurrencyResult.results?.map((r, i) => (
                    <div
                      key={i}
                      className={`p-1.5 rounded flex items-center justify-between text-[11px] ${
                        r.status === 'LOCKED_SUCCESS'
                          ? 'bg-neutral-800 text-neutral-200 border border-neutral-700'
                          : 'bg-neutral-900 text-neutral-400'
                      }`}
                    >
                      <span>Worker #{r.worker_id}</span>
                      <span className="font-bold">{r.status}</span>
                      <span className="text-neutral-500">{r.duration}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'grants' && grantsResult && (
              <div className="space-y-3 text-xs">
                <div className="p-3 bg-neutral-900 border border-neutral-800 rounded">
                  <h4 className="font-bold text-neutral-200 mb-1">Customer Role (Least Privilege)</h4>
                  <p className="text-neutral-400 text-[11px] mb-2">{grantsResult.customer_role?.base_tables}</p>
                  <div className="text-[11px] font-bold text-neutral-400">Whitelisted Definitive Views:</div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {grantsResult.customer_role?.views?.map((v, i) => (
                      <span key={i} className="bg-neutral-800 border border-neutral-700 px-1.5 py-0.5 rounded text-neutral-300 text-[10px]">
                        {v}
                      </span>
                    ))}
                  </div>
                  <div className="text-[11px] font-bold text-neutral-400 mt-2">Whitelisted Executable Procedures:</div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {grantsResult.customer_role?.procedures?.map((p, i) => (
                      <span key={i} className="bg-neutral-800 border border-neutral-700 px-1.5 py-0.5 rounded text-neutral-300 text-[10px]">
                        {p}()
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-3 bg-neutral-900 border border-neutral-800 rounded">
                  <h4 className="font-bold text-neutral-200 mb-1">Admin Role Privileges</h4>
                  <p className="text-[11px] text-neutral-400 mb-1">{grantsResult.admin_role?.catalogue_dml}</p>
                  <p className="text-[11px] text-neutral-400 mb-1"><span className="text-neutral-300">Gate Scanner:</span> {grantsResult.admin_role?.scanner_column}</p>
                  <p className="text-[11px] text-neutral-400"><span className="text-neutral-300">Cursors & Reports:</span> {grantsResult.admin_role?.reports_cursors}</p>
                </div>
              </div>
            )}

            {activeTab === 'audit' && auditResult && (
              <div className="space-y-3 text-xs">
                <div className="p-3 bg-neutral-900 border border-neutral-800 rounded">
                  <h4 className="font-bold text-neutral-200 mb-1">Cryptographic SHA-256 Audit Chain Verification</h4>
                  <p className="text-neutral-400 text-[11px] mb-2">{auditResult.tamper_proof_seal}</p>
                  <div className="space-y-1 text-[11px]">
                    <div>Chain Intact: <span className="text-green-400 font-bold">{auditResult.chain_valid ? 'YES (0 Broken Links)' : 'NO'}</span></div>
                    <div>Verified Records: <span className="text-neutral-200 font-bold">{auditResult.verified_records} entries</span></div>
                    <div>Algorithm: <span className="text-neutral-300 font-mono">{auditResult.algorithm}</span></div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
