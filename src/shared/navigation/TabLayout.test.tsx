import { render } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('uniwind', () => ({
  useCSSVariable: () => ['#24222e', '#383644', '#b8b3c2', '#7169e8'],
}));

jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text, View } = jest.requireActual<typeof import('react-native')>('react-native');

  const Screen = ({ name, options }: { name: string; options: { title: string } }) =>
    React.createElement(Text, { testID: `tab-screen-${name}` }, options.title);

  const Tabs = ({
    children,
    ...props
  }: {
    children: React.ReactNode;
    screenOptions: Record<string, unknown>;
  }) => React.createElement(View, { testID: 'tabs', ...props }, children);

  return { Tabs: Object.assign(Tabs, { Screen }) };
});

import TabLayout from '../../../app/(tabs)/_layout';

describe('TabLayout', () => {
  it('exposes Today, Insights, and Settings destinations with theme-aware tab styling', async () => {
    const { getByTestId, getByText } = await render(<TabLayout />);

    expect(getByText('Today')).toBeTruthy();
    expect(getByText('Insights')).toBeTruthy();
    expect(getByText('Settings')).toBeTruthy();
    expect(getByTestId('tab-screen-index')).toBeTruthy();
    expect(getByTestId('tab-screen-two')).toBeTruthy();
    expect(getByTestId('tab-screen-settings')).toBeTruthy();

    const { screenOptions } = getByTestId('tabs').props;
    expect(screenOptions.headerShown).toBe(false);
    expect(screenOptions.tabBarActiveTintColor).toBe('#7169e8');
    expect(screenOptions.tabBarInactiveTintColor).toBe('#b8b3c2');
    expect(screenOptions.tabBarStyle).toEqual({ backgroundColor: '#24222e', borderTopColor: '#383644' });
  });
});
