import { describe, expect, it, jest } from '@jest/globals';
import type { HabitRepository } from './HabitRepository';
import { adjustHabitProgress, deleteHabit, saveHabit, toggleHabitCompletion } from './useCases';
import type { DateOnly, Habit, HabitDraft } from '../domain/types';

const draft: HabitDraft = {
  title: '  Read  ',
  description: '  Ten pages  ',
  emoji: '📖',
  colorHex: '#10b981',
  timesOfDay: ['evening'],
  scheduledDays: [0, 1, 2, 3, 4, 5, 6],
  reminderTime: null,
};

const habit: Habit = {
  id: 8,
  title: 'Read',
  description: 'Ten pages',
  emoji: '📖',
  colorHex: '#10B981',
  timesOfDay: ['evening'],
  reminderTime: null,
  schedulePeriods: [{ effectiveFrom: '2025-12-01' as DateOnly, scheduledDays: [0, 1, 2, 3, 4, 5, 6] }],
  startsOn: '2025-12-01' as DateOnly,
  inactiveFrom: null,
  createdAt: 1,
};

const makeRepository = (): jest.Mocked<HabitRepository> => ({
  listAll: jest.fn<HabitRepository['listAll']>(),
  create: jest.fn<HabitRepository['create']>().mockResolvedValue(habit),
  update: jest.fn<HabitRepository['update']>().mockResolvedValue(habit),
  updateReminderTime: jest.fn<HabitRepository['updateReminderTime']>(),
  delete: jest.fn<HabitRepository['delete']>(),
  listCompletions: jest.fn<HabitRepository['listCompletions']>(),
  listProgress: jest.fn<HabitRepository['listProgress']>(),
  toggleCompletion: jest.fn<HabitRepository['toggleCompletion']>(),
  adjustProgress: jest.fn<HabitRepository['adjustProgress']>(),
});

describe('habit application use cases', () => {
  it('validates and normalizes a new habit before persisting it', async () => {
    const repository = makeRepository();
    const startsOn = '2025-12-08' as DateOnly;
    const result = await saveHabit(repository, draft, 1234, startsOn);

    expect(result).toEqual({ ok: true, habit });
    expect(repository.create).toHaveBeenCalledWith(
      { ...draft, title: 'Read', description: 'Ten pages', colorHex: '#10B981' },
      1234,
      startsOn,
    );
  });

  it('does not persist invalid habit data', async () => {
    const repository = makeRepository();
    const result = await saveHabit(repository, { ...draft, title: '  ' }, 1234, '2025-12-08' as DateOnly);

    expect(result).toEqual({ ok: false, errors: { title: 'Enter a habit name.' } });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('updates an existing habit using the supplied identifier', async () => {
    const repository = makeRepository();
    await saveHabit(repository, draft, 1234, '2025-12-08' as DateOnly, habit.id);

    expect(repository.update).toHaveBeenCalledWith(
      habit.id,
      {
        ...draft,
        title: 'Read',
        description: 'Ten pages',
        colorHex: '#10B981',
      },
      '2025-12-08' as DateOnly,
    );
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('rejects future or unscheduled completions before hitting persistence', async () => {
    const repository = makeRepository();
    const weekdayHabit = {
      ...habit,
      schedulePeriods: [{ effectiveFrom: habit.startsOn, scheduledDays: [1, 2, 3, 4, 5] as const }],
    };
    const today = '2025-12-08' as DateOnly;

    await expect(
      toggleHabitCompletion(repository, weekdayHabit, '2025-12-09' as DateOnly, today, 1),
    ).resolves.toBe(false);
    await expect(
      toggleHabitCompletion(repository, weekdayHabit, '2025-12-06' as DateOnly, today, 1),
    ).resolves.toBe(false);
    expect(repository.toggleCompletion).not.toHaveBeenCalled();
  });

  it('rejects completions dated before the habit start date', async () => {
    const repository = makeRepository();
    const newHabit = { ...habit, startsOn: '2025-12-08' as DateOnly };
    const today = '2025-12-10' as DateOnly;

    await expect(
      toggleHabitCompletion(repository, newHabit, '2025-12-07' as DateOnly, today, 1),
    ).resolves.toBe(false);
    expect(repository.toggleCompletion).not.toHaveBeenCalled();
  });

  it('rejects completions on or after a habit inactive date', async () => {
    const repository = makeRepository();
    const endedHabit = { ...habit, inactiveFrom: '2025-12-09' as DateOnly };
    const today = '2025-12-10' as DateOnly;

    await expect(
      toggleHabitCompletion(repository, endedHabit, '2025-12-09' as DateOnly, today, 1),
    ).resolves.toBe(false);
    await expect(
      toggleHabitCompletion(repository, endedHabit, '2025-12-08' as DateOnly, today, 1),
    ).resolves.toBe(true);
    expect(repository.toggleCompletion).toHaveBeenCalledWith(habit.id, '2025-12-08' as DateOnly, 1);
  });

  it('delegates an eligible completion to the atomic repository operation', async () => {
    const repository = makeRepository();
    const today = '2025-12-08' as DateOnly;

    await expect(toggleHabitCompletion(repository, habit, today, today, 99)).resolves.toBe(true);
    expect(repository.toggleCompletion).toHaveBeenCalledWith(habit.id, today, 99);
  });

  it('logs counts only for scheduled, non-future days with a counted target', async () => {
    const repository = makeRepository();
    const countedHabit = {
      ...habit,
      schedulePeriods: [{ effectiveFrom: habit.startsOn, scheduledDays: [1, 2, 3, 4, 5] as const }],
      targetPeriods: [{ effectiveFrom: '2025-12-05' as DateOnly, target: 8 }],
    };
    const today = '2025-12-08' as DateOnly;
    const friday = '2025-12-05' as DateOnly;

    for (const date of ['2025-12-04', '2025-12-06', '2025-12-09'] as DateOnly[]) {
      await expect(adjustHabitProgress(repository, countedHabit, date, today, 1, 99)).resolves.toBe(false);
    }
    expect(repository.adjustProgress).not.toHaveBeenCalled();
    await expect(toggleHabitCompletion(repository, countedHabit, friday, today, 99)).resolves.toBe(false);
    expect(repository.toggleCompletion).not.toHaveBeenCalled();
    await expect(adjustHabitProgress(repository, countedHabit, friday, today, 1, 99)).resolves.toBe(true);
    expect(repository.adjustProgress).toHaveBeenCalledWith(habit.id, friday, 1, 99);
  });

  it('deletes the requested habit through the repository', async () => {
    const repository = makeRepository();
    repository.delete.mockResolvedValue(undefined);

    await deleteHabit(repository, habit.id);
    expect(repository.delete).toHaveBeenCalledWith(habit.id);
  });

  it('propagates deletion failures for recoverable UI handling', async () => {
    const repository = makeRepository();
    repository.delete.mockRejectedValue(new Error('Storage unavailable'));

    await expect(deleteHabit(repository, habit.id)).rejects.toThrow('Storage unavailable');
  });
});
