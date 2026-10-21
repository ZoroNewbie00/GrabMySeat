import React, { useState } from "react";
import { BiCopy, BiCheck, BiQrScan } from "react-icons/bi";

export const TicketQRCode = ({ value, size = 150, movieTitle, theatreName, showTime }) => {
  const [copied, setCopied] = useState(false);
  const [imgError, setImgError] = useState(false);

  if (!value) return null;

  const handleCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // High quality SVG QR code from standard API with pure SVG fallback
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(
    value
  )}&color=ffffff&bgcolor=171717&qzone=1&format=svg`;

  return (
    <div className="flex flex-col items-center justify-center p-3 bg-neutral-950/80 border border-neutral-800 rounded-xl shadow-inner text-center">
      {/* QR Code Container */}
      <div className="relative p-2 bg-neutral-900 border border-neutral-700/80 rounded-lg shadow-md flex items-center justify-center overflow-hidden">
        {!imgError ? (
          <img
            src={qrUrl}
            alt={`Ticket QR: ${value}`}
            width={size}
            height={size}
            onError={() => setImgError(true)}
            className="w-full h-full object-contain rounded"
          />
        ) : (
          /* Deterministic SVG fallback pattern if offline */
          <svg
            width={size}
            height={size}
            viewBox="0 0 100 100"
            className="w-full h-full text-white bg-neutral-900"
          >
            {/* Corner Finder Patterns */}
            <rect x="5" y="5" width="26" height="26" fill="white" />
            <rect x="9" y="9" width="18" height="18" fill="#171717" />
            <rect x="13" y="13" width="10" height="10" fill="white" />

            <rect x="69" y="5" width="26" height="26" fill="white" />
            <rect x="73" y="9" width="18" height="18" fill="#171717" />
            <rect x="77" y="13" width="10" height="10" fill="white" />

            <rect x="5" y="69" width="26" height="26" fill="white" />
            <rect x="9" y="73" width="18" height="18" fill="#171717" />
            <rect x="13" y="77" width="10" height="10" fill="white" />

            {/* Simulated Data Grid */}
            <rect x="36" y="12" width="6" height="6" fill="white" />
            <rect x="48" y="12" width="6" height="6" fill="white" />
            <rect x="56" y="24" width="6" height="6" fill="white" />
            <rect x="42" y="36" width="16" height="16" fill="white" />
            <rect x="46" y="40" width="8" height="8" fill="#171717" />
            <rect x="20" y="40" width="6" height="6" fill="white" />
            <rect x="74" y="40" width="6" height="6" fill="white" />
            <rect x="36" y="60" width="6" height="6" fill="white" />
            <rect x="48" y="68" width="6" height="6" fill="white" />
            <rect x="60" y="76" width="6" height="6" fill="white" />
            <rect x="74" y="68" width="6" height="6" fill="white" />
          </svg>
        )}
      </div>

      {/* Ticket Details */}
      <div className="mt-2.5 w-full space-y-1">
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-amber-400 uppercase tracking-wider">
          <BiQrScan className="text-sm" />
          <span>Scan at Cinema Entry</span>
        </div>

        <div className="flex items-center justify-center gap-1 bg-neutral-900 border border-neutral-800 px-2.5 py-1 rounded-md text-xs font-mono text-neutral-300">
          <span className="truncate max-w-[190px] select-all font-semibold" title={value}>
            {value}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="p-1 hover:text-white transition text-neutral-400"
            title="Copy ticket code"
          >
            {copied ? <BiCheck className="text-green-400" /> : <BiCopy />}
          </button>
        </div>

        {movieTitle && (
          <p className="text-[11px] text-neutral-400 truncate">
            {movieTitle} {theatreName ? `• ${theatreName}` : ""}
          </p>
        )}
      </div>
    </div>
  );
};

export default TicketQRCode;
