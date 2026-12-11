import NativeSQLiteValidationScreen from '@/src/features/habits/data/NativeSQLiteValidationScreen';

export default function NativeSQLiteValidationRoute() {
  if (!__DEV__) {
    return null;
  }

  return <NativeSQLiteValidationScreen />;
}
