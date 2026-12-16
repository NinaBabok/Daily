import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { dateOnlyFromLocalDate } from '../domain/date';
import type { DateOnly, Habit, HabitDraft } from '../domain/types';
import { SQLiteHabitRepository } from './SQLiteHabitRepository';
import { migrateDatabase } from './migrations';

type CheckResult = { readonly name: string; readonly passed: boolean; readonly detail?: string };

const createDraft = (title: string): HabitDraft => ({
  title,
  description: 'Native Android database verification',
  emoji: '🧪',
  colorHex: '#10B981',
  timeOfDay: 'anytime',
  scheduledDays: [0, 1, 2, 3, 4, 5, 6],
  reminderTime: null,
});

export default function NativeSQLiteValidationScreen() {
  const database = useSQLiteContext();
  const [results, setResults] = useState<readonly CheckResult[]>([]);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    let mounted = true;

    const validate = async () => {
      const repository = await SQLiteHabitRepository.create(database);
      const habitTitle = `Native SQLite ${Date.now()}`;
      const startsOn = dateOnlyFromLocalDate(new Date());
      const testDate = '2026-12-07' as DateOnly;
      const state: { habit: Habit | null } = { habit: null };
      const checks: CheckResult[] = [];

      const runCheck = async (name: string, operation: () => Promise<void>) => {
        try {
          await operation();
          checks.push({ name, passed: true });
        } catch (error) {
          checks.push({
            name,
            passed: false,
            detail: error instanceof Error ? error.message : String(error),
          });
        }
        if (mounted) {
          setResults([...checks]);
        }
      };

      try {
        await runCheck('Create and read habit', async () => {
          const created = await repository.create(createDraft(habitTitle), 123456789, startsOn);
          state.habit = created;
          const listed = await repository.listAll();
          if (!listed.some((item) => item.id === created.id && item.title === habitTitle)) {
            throw new Error('Created habit was not returned by listAll.');
          }
        });

        await runCheck('Update preserves identity and creation time', async () => {
          const currentHabit = state.habit;
          if (!currentHabit) {
            throw new Error('Create step did not produce a habit.');
          }
          const updated = await repository.update(
            currentHabit.id,
            createDraft(`${habitTitle} updated`),
            startsOn,
          );
          if (updated.id !== currentHabit.id || updated.createdAt !== currentHabit.createdAt) {
            throw new Error('Update changed the habit identity or creation time.');
          }
          state.habit = updated;
        });

        await runCheck('Completion stores a date-only value', async () => {
          const currentHabit = state.habit;
          if (!currentHabit) {
            throw new Error('Create step did not produce a habit.');
          }
          await repository.toggleCompletion(currentHabit.id, testDate, 987654321);
          const stored = await database.getFirstAsync<{ date: string }>(
            'SELECT date FROM habit_completions WHERE habit_id = ? AND date = ?',
            currentHabit.id,
            testDate,
          );
          if (stored?.date !== '2026-12-07') {
            throw new Error(`Unexpected stored date: ${stored?.date}`);
          }
          const completions = await repository.listCompletions(currentHabit.id);
          if (completions.length !== 1 || completions[0]?.date !== testDate) {
            throw new Error('Repository did not read back the completion.');
          }
        });

        await runCheck('Toggle removes the existing completion', async () => {
          const currentHabit = state.habit;
          if (!currentHabit) {
            throw new Error('Create step did not produce a habit.');
          }
          await repository.toggleCompletion(currentHabit.id, testDate, 987654322);
          if ((await repository.listCompletions(currentHabit.id)).length !== 0) {
            throw new Error('Second toggle did not remove the completion.');
          }
          await repository.toggleCompletion(currentHabit.id, testDate, 987654323);
        });

        await runCheck('Invalid habit values hit database constraints', async () => {
          let rejected = false;
          try {
            await repository.create(createDraft('   '), 123456790, startsOn);
          } catch {
            rejected = true;
          }
          if (!rejected) {
            throw new Error('SQLite accepted a blank habit title.');
          }
        });

        await runCheck('Failed transaction rolls back earlier writes', async () => {
          const currentHabit = state.habit;
          if (!currentHabit) {
            throw new Error('Create step did not produce a habit.');
          }
          let rejected = false;
          try {
            await database.withExclusiveTransactionAsync(async (transaction) => {
              await transaction.runAsync(
                'INSERT INTO habit_completions (habit_id, date, completed_at) VALUES (?, ?, ?)',
                currentHabit.id,
                '2026-12-06',
                987654324,
              );
              await transaction.runAsync(
                'INSERT INTO habit_completions (habit_id, date, completed_at) VALUES (?, ?, ?)',
                currentHabit.id,
                'not-a-date',
                987654325,
              );
            });
          } catch {
            rejected = true;
          }
          const rolledBack = await database.getFirstAsync<{ count: number }>(
            'SELECT COUNT(*) AS count FROM habit_completions WHERE habit_id = ? AND date = ?',
            currentHabit.id,
            '2026-12-06',
          );
          if (!rejected || rolledBack?.count !== 0) {
            throw new Error('Constraint failure did not roll back the transaction.');
          }
        });

        await runCheck('Migration re-entry preserves persisted records', async () => {
          const currentHabit = state.habit;
          if (!currentHabit) {
            throw new Error('Create step did not produce a habit.');
          }
          await migrateDatabase(database);
          const listed = await repository.listAll();
          if (!listed.some((item) => item.id === currentHabit.id && item.title === currentHabit.title)) {
            throw new Error('Migration re-entry lost the habit.');
          }
          if ((await repository.listCompletions(currentHabit.id)).length !== 1) {
            throw new Error('Migration re-entry lost completion history.');
          }
        });

        await runCheck('Deleting a habit removes its entire history', async () => {
          const currentHabit = state.habit;
          if (!currentHabit) {
            throw new Error('Create step did not produce a habit.');
          }
          await repository.delete(currentHabit.id);
          const remaining = await database.getFirstAsync<{ count: number }>(
            'SELECT COUNT(*) AS count FROM habit_completions WHERE habit_id = ?',
            currentHabit.id,
          );
          const scheduleCount = await database.getFirstAsync<{ count: number }>(
            'SELECT COUNT(*) AS count FROM habit_schedules WHERE habit_id = ?',
            currentHabit.id,
          );
          const deleted = (await repository.listAll()).some((habit) => habit.id === currentHabit.id);
          if (remaining?.count !== 0 || scheduleCount?.count !== 0 || deleted) {
            throw new Error('Deleting the habit did not remove all of its history.');
          }
        });
      } finally {
        const remainingHabit = state.habit;
        if (remainingHabit) {
          await database.runAsync('DELETE FROM habits WHERE id = ?', remainingHabit.id);
        }
        if (mounted) {
          setRunning(false);
        }
      }
    };

    void validate().catch((error: unknown) => {
      if (mounted) {
        setResults([
          {
            name: 'Initialize native SQLite validation',
            passed: false,
            detail: error instanceof Error ? error.message : String(error),
          },
        ]);
        setRunning(false);
      }
    });

    return () => {
      mounted = false;
    };
  }, [database]);

  const passed = !running && results.length > 0 && results.every((result) => result.passed);

  return (
    <ScrollView className="flex-1 bg-daily-background px-5 pt-8">
      <Text className="mb-2 text-2xl font-bold text-daily-ink">Android SQLite validation</Text>
      <Text
        testID="native-sqlite-status"
        accessibilityRole="header"
        className="mb-5 text-lg font-bold text-daily-ink"
      >
        {running ? 'Native SQLite: RUNNING' : `Native SQLite: ${passed ? 'PASS' : 'FAIL'}`}
      </Text>
      {running && <ActivityIndicator accessibilityLabel="Running native SQLite checks" />}
      <View className="gap-3 pb-8">
        {results.map((result) => (
          <View key={result.name} className="rounded-xl bg-white p-4">
            <Text className="font-semibold text-daily-ink">
              {result.passed ? 'PASS' : 'FAIL'}: {result.name}
            </Text>
            {!!result.detail && <Text className="mt-1 text-daily-danger">{result.detail}</Text>}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
