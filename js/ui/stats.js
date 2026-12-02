// Экран «Статистика»: итоги периода, календарь смен и разбор по дням недели.
import { renderCalendar } from './calendar.js';
import { renderInsights } from './insights.js';
import { renderReport } from './report.js';

export function renderStats() {
  renderReport();
  renderCalendar();
  renderInsights();
}
