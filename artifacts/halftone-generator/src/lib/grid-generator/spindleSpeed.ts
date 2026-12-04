export function spindleSpeedWarning(rpm: number): string | null {
  if (!Number.isFinite(rpm)) return null;
  if (rpm < 5000) return "This is a low RPM speed, do you want to continue?";
  if (rpm > 26000) return "This is a high RPM range, do you want to continue?";
  return null;
}
