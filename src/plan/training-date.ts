const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const;

export function formatTrainingDate(date: Date): string {
  const weekday = WEEKDAYS[date.getDay()];
  return `${date.getMonth() + 1}月${date.getDate()}日 週${weekday}`;
}
