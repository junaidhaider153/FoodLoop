import { QRCodeSVG } from "qrcode.react";

export function QrCodeBox({ code }: { code: string }) {
  return (
    <div className="inline-flex flex-col items-center gap-2 p-3 rounded-xl bg-white border border-slate-200 shadow-sm">
      <QRCodeSVG value={code} size={96} level="M" />
      <div className="text-center">
        <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
          Pickup Code
        </div>
        <div className="text-lg font-mono font-bold text-slate-900 tracking-widest">
          {code}
        </div>
      </div>
    </div>
  );
}
