export function splitEmergencyFee(feePhp: number, percent: number) {
  const cents = Math.round(feePhp * 100);
  const trainerCents = Math.round((cents * percent) / 100);
  return {
    trainerSharePhp: trainerCents / 100,
    refundAmountPhp: (cents - trainerCents) / 100,
  };
}

export function pesoCents(n: number) {
  const value = Number(n);
  if (!Number.isFinite(value)) return "₱—";
  return `₱${value.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
