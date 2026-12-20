function pad2(value: number): string {
  return value < 10 ? `0${String(value)}` : String(value);
}

export function localToday(now: Date): string {
  const year = now.getFullYear();
  const month = pad2(now.getMonth() + 1);
  const day = pad2(now.getDate());
  return `${String(year)}-${month}-${day}`;
}
