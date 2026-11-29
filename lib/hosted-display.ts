import type { Phase } from "./hosted";

export const interestTarget = 25;

export function phaseLabel(phase: Phase | null) {
  switch (phase) {
    case "GATHERING_INTEREST": return "Gathering interest";
    case "SOURCING": return "Sourcing a supplier";
    case "ACTIVE": return "Open for commitments";
    case "CLEARING":
    case "EXECUTING":
    case "PAYMENT_RECOVERY": return "Finalising payments";
    case "PROCUREMENT": return "Procurement confirmed";
    case "FULFILLING": return "Collection arranged";
    case "COMPLETED": return "Completed";
    case "CANCELLED": return "Cancelled";
    default: return "Open group";
  }
}
