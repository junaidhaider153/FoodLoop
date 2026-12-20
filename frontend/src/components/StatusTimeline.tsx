import { motion } from "framer-motion";
import { Check, Clock, PackageCheck, XCircle } from "lucide-react";
import type { ListingStatus } from "../lib/api";

export function StatusTimeline({
  status,
  hasReservations,
}: {
  status: ListingStatus;
  hasReservations: boolean;
}) {
  const isTerminalFail = status === "EXPIRED" || status === "CANCELLED";
  const finalLabel =
    status === "EXPIRED"
      ? "Expired"
      : status === "CANCELLED"
        ? "Cancelled"
        : "Collected";

  const steps = [
    {
      label: "Listed",
      done: true,
      active: status === "AVAILABLE" && !hasReservations,
      icon: PackageCheck,
    },
    {
      label: "Reserved",
      done:
        status === "RESERVED" ||
        status === "COLLECTED" ||
        (hasReservations && !isTerminalFail),
      active: status === "RESERVED",
      icon: Clock,
    },
    {
      label: finalLabel,
      done: status === "COLLECTED" || isTerminalFail,
      active: status === "COLLECTED" || isTerminalFail,
      icon: isTerminalFail ? XCircle : Check,
      isFail: isTerminalFail,
    },
  ];

  return (
    <div className="flex items-center justify-between gap-2 py-3">
      {steps.map((step, idx) => {
        const Icon = step.icon;
        const circleColor = step.done
          ? step.isFail
            ? "bg-amber-500 text-white"
            : "bg-emerald-600 text-white"
          : "bg-slate-200 dark:bg-slate-800 text-slate-500";

        return (
          <div key={step.label} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-1.5">
              <motion.div
                initial={{ scale: 0.85 }}
                animate={{ scale: step.active ? 1.08 : 1 }}
                transition={{ duration: 0.25 }}
                className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm ${circleColor}`}
              >
                <Icon className="w-4 h-4" />
              </motion.div>
              <span
                className={`text-xs font-medium ${
                  step.done
                    ? "text-slate-900 dark:text-slate-100"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              >
                {step.label}
              </span>
            </div>
            {idx < steps.length - 1 && (
              <div className="flex-1 h-1 mx-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden -mt-5">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: steps[idx + 1].done ? "100%" : "0%" }}
                  transition={{ duration: 0.35 }}
                  className={`h-full ${
                    steps[idx + 1].isFail ? "bg-amber-500" : "bg-emerald-600"
                  }`}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
