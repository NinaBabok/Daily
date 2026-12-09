import { Link, Stack } from 'expo-router';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

export default function NotFoundScreen() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('notFound.title') }} />
      <View className="flex-1 items-center justify-center bg-daily-background p-5">
        <Text className="text-xl font-bold text-daily-ink">{t('notFound.message')}</Text>
        <Link href="/(tabs)" className="mt-[15px] py-[15px]">
          <Text className="text-sm text-daily-accent-dark">{t('notFound.back')}</Text>
        </Link>
      </View>
    </>
  );
}
