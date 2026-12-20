import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";

interface CountdownProps {
  deadline: string;
  onExpire?: () => void;
  className?: string;
}

export function Countdown({ deadline, onExpire, className = "" }: CountdownProps) {
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, new Date(deadline).getTime() - Date.now())
  );
  const firedRef = useRef(false);

  useEffect(() => {
    firedRef.current = false;
    const update = () => {
      const diff = Math.max(0, new Date(deadline).getTime() - Date.now());
      setRemainingMs(diff);
      if (diff === 0 && !firedRef.current) {
        firedRef.current = true;
        onExpire?.();
      }
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [deadline, onExpire]);

  if (remainingMs <= 0) {
    return (
      <span className={`fl-cd fl-cd-amber ${className}`}>
        <Clock className="w-3.5 h-3.5" />
        Expired
      </span>
    );
  }

  const totalSec = Math.floor(remainingMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  let urgencyClass = "";
  if (remainingMs < 15 * 60_000) {
    urgencyClass = "fl-cd-red";
  } else if (remainingMs < 60 * 60_000) {
    urgencyClass = "fl-cd-amber";
  }

  return (
    <span className={`fl-cd tabular-nums ${urgencyClass} ${className}`}>
      <Clock className="w-3.5 h-3.5" />
      {hrs > 0 ? `${hrs}h ${mins}m left` : `${mins}m ${pad(secs)}s left`}
    </span>
  );
}
