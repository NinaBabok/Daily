import { useEffect, useState } from 'react';

import { dateOnlyFromLocalDate } from '@/src/features/habits/domain/date';
import type { DateOnly } from '@/src/features/habits/domain/types';

export function useToday(): DateOnly {
  const [today, setToday] = useState(() => dateOnlyFromLocalDate(new Date()));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refreshAtLocalMidnight = () => {
      const now = new Date();
      setToday(dateOnlyFromLocalDate(now));
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(refreshAtLocalMidnight, nextMidnight.getTime() - now.getTime());
    };
    const nextMidnight = new Date();
    nextMidnight.setHours(24, 0, 0, 0);
    timer = setTimeout(refreshAtLocalMidnight, nextMidnight.getTime() - Date.now());
    return () => clearTimeout(timer);
  }, []);

  return today;
}
