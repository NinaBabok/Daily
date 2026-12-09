import { describe, expect, it, jest } from '@jest/globals';
import type { HabitRepository } from './HabitRepository';
import { deleteHabit, saveHabit, toggleHabitCompletion } from './useCases';
import type { DateOnly, Habit, HabitDraft } from '../domain/types';

const draft: HabitDraft = {
  title: '  Read  ',
  description: '  Ten pages  ',
  emoji: '📖',
  colorHex: '#10b981',
  timeOfDay: 'evening',
  frequency: 'daily',
};

const habit: Habit = {
  id: 8,
  title: 'Read',
  description: 'Ten pages',
  emoji: '📖',
  colorHex: '#10B981',
  timeOfDay: 'evening',
  frequency: 'daily',
  createdAt: 1,
  archivedAt: null,
};

const makeRepository = (): jest.Mocked<HabitRepository> => ({
  listActive: jest.fn<HabitRepository['listActive']>(),
  create: jest.fn<HabitRepository['create']>().mockResolvedValue(habit),
  update: jest.fn<HabitRepository['update']>().mockResolvedValue(habit),
  delete: jest.fn<HabitRepository['delete']>(),
  listCompletions: jest.fn<HabitRepository['listCompletions']>(),
  toggleCompletion: jest.fn<HabitRepository['toggleCompletion']>(),
});

describe('habit application use cases', () => {
  it('validates and normalizes a new habit before persisting it', async () => {
    const repository = makeRepository();
    const result = await saveHabit(repository, draft, 1234);

    expect(result).toEqual({ ok: true, habit });
    expect(repository.create).toHaveBeenCalledWith(
      { ...draft, title: 'Read', description: 'Ten pages', colorHex: '#10B981' },
      1234,
    );
  });

  it('does not persist invalid habit data', async () => {
    const repository = makeRepository();
    const result = await saveHabit(repository, { ...draft, title: '  ' }, 1234);

    expect(result).toEqual({ ok: false, errors: { title: 'Enter a habit name.' } });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('updates an existing habit using the supplied identifier', async () => {
    const repository = makeRepository();
    await saveHabit(repository, draft, 1234, habit.id);

    expect(repository.update).toHaveBeenCalledWith(habit.id, {
      ...draft,
      title: 'Read',
      description: 'Ten pages',
      colorHex: '#10B981',
    });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('rejects future or unscheduled completions before hitting persistence', async () => {
    const repository = makeRepository();
    const weekdayHabit = { ...habit, frequency: 'weekdays' as const };
    const today = '2025-12-08' as DateOnly;

    await expect(
      toggleHabitCompletion(repository, weekdayHabit, '2025-12-09' as DateOnly, today, 1),
    ).resolves.toBe(false);
    await expect(
      toggleHabitCompletion(repository, weekdayHabit, '2025-12-06' as DateOnly, today, 1),
    ).resolves.toBe(false);
    expect(repository.toggleCompletion).not.toHaveBeenCalled();
  });

  it('delegates an eligible completion to the atomic repository operation', async () => {
    const repository = makeRepository();
    const today = '2025-12-08' as DateOnly;

    await expect(toggleHabitCompletion(repository, habit, today, today, 99)).resolves.toBe(true);
    expect(repository.toggleCompletion).toHaveBeenCalledWith(habit.id, today, 99);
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
