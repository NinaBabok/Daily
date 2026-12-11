import { Image, Text, View } from 'react-native';

const Animated = {
  Image,
  Text,
  View,
  createAnimatedComponent: <T>(component: T): T => component,
};

export const Easing = { linear: (value: number) => value };
export const getUseOfValueInStyleWarning = () => false;
export const interpolate = (value: number) => value;
export const runOnJS = <T extends (...args: never[]) => unknown>(callback: T): T => callback;
// Reanimated hook-shaped exports are deterministic no-op stubs in Jest.
// eslint-disable-next-line react-x/no-unnecessary-use-prefix
export const useAnimatedStyle = (factory: () => object) => factory();
// eslint-disable-next-line react-x/no-unnecessary-use-prefix
export const useSharedValue = <T>(value: T) => ({ value });
export const withTiming = <T>(value: T) => value;
export { Animated };
export default Animated;
