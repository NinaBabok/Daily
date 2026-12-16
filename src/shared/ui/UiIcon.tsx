import { StyleSheet, View } from 'react-native';
import type { ColorValue } from 'react-native';

export type UiIconName = 'calendar' | 'chart' | 'sliders' | 'edit' | 'delete' | 'chevronLeft';

interface UiIconProps {
  readonly name: UiIconName;
  readonly color: ColorValue;
  readonly size: number;
  readonly backgroundColor?: ColorValue;
}

export function UiIcon({ name, color, size, backgroundColor = 'transparent' }: UiIconProps) {
  const scale = size / 24;
  const hidden = {
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants' as const,
  };

  return (
    <View {...hidden} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 24, height: 24, transform: [{ scale }] }}>
        {name === 'calendar' && (
          <View style={[styles.calendar, { borderColor: color }]}>
            <View style={[styles.calendarDivider, { backgroundColor: color }]} />
            <View style={[styles.calendarPin, styles.leftPin, { backgroundColor: color }]} />
            <View style={[styles.calendarPin, styles.rightPin, { backgroundColor: color }]} />
            <View style={[styles.calendarDot, styles.leftDot, { backgroundColor: color }]} />
            <View style={[styles.calendarDot, styles.middleDot, { backgroundColor: color }]} />
            <View style={[styles.calendarDot, styles.rightDot, { backgroundColor: color }]} />
          </View>
        )}
        {name === 'chart' && (
          <View style={styles.chart}>
            <View style={[styles.chartBar, styles.shortBar, { backgroundColor: color }]} />
            <View style={[styles.chartBar, styles.mediumBar, { backgroundColor: color }]} />
            <View style={[styles.chartBar, styles.tallBar, { backgroundColor: color }]} />
          </View>
        )}
        {name === 'sliders' && (
          <View style={styles.sliders}>
            {[5, 13, 9].map((left) => (
              <View key={left} style={[styles.sliderTrack, { backgroundColor: color }]}>
                <View style={[styles.sliderKnob, { left, borderColor: color, backgroundColor }]} />
              </View>
            ))}
          </View>
        )}
        {name === 'edit' && (
          <View style={styles.edit}>
            <View style={[styles.editPen, { backgroundColor: color }]} />
            <View style={[styles.editCorner, { borderColor: color }]} />
          </View>
        )}
        {name === 'delete' && (
          <View style={styles.delete}>
            <View style={[styles.deleteLid, { backgroundColor: color }]} />
            <View style={[styles.deleteHandle, { backgroundColor: color }]} />
            <View style={[styles.deleteBody, { borderColor: color }]}>
              <View style={[styles.deleteLine, { backgroundColor: color }]} />
              <View style={[styles.deleteLine, { backgroundColor: color }]} />
            </View>
          </View>
        )}
        {name === 'chevronLeft' && (
          <View style={styles.chevronLeft}>
            <View style={[styles.chevronSegment, styles.chevronUpper, { backgroundColor: color }]} />
            <View style={[styles.chevronSegment, styles.chevronLower, { backgroundColor: color }]} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: {
    position: 'absolute',
    top: 3,
    left: 3,
    width: 18,
    height: 18,
    borderWidth: 1.8,
    borderRadius: 4,
  },
  calendarDivider: { position: 'absolute', top: 5, left: 0, right: 0, height: 1.8 },
  calendarPin: { position: 'absolute', top: -3, width: 1.8, height: 6, borderRadius: 2 },
  leftPin: { left: 4 },
  rightPin: { right: 4 },
  calendarDot: { position: 'absolute', top: 9, width: 2.5, height: 2.5, borderRadius: 2 },
  leftDot: { left: 3 },
  middleDot: { left: 7 },
  rightDot: { right: 3 },
  chart: {
    position: 'absolute',
    bottom: 3,
    left: 2,
    right: 2,
    height: 18,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
  },
  chartBar: { width: 4, borderRadius: 1.5 },
  shortBar: { height: 8 },
  mediumBar: { height: 13 },
  tallBar: { height: 18 },
  sliders: { position: 'absolute', top: 4, left: 2, right: 2, height: 16, justifyContent: 'space-between' },
  sliderTrack: { height: 1.8, borderRadius: 1 },
  sliderKnob: { position: 'absolute', top: -3, width: 7, height: 7, borderWidth: 1.8, borderRadius: 5 },
  edit: { position: 'absolute', top: 3, left: 3, width: 18, height: 18 },
  editPen: {
    position: 'absolute',
    top: 7,
    left: 4,
    width: 14,
    height: 2.8,
    borderRadius: 2,
    transform: [{ rotate: '-45deg' }],
  },
  editCorner: {
    position: 'absolute',
    left: 1,
    bottom: 1,
    width: 5,
    height: 5,
    borderLeftWidth: 1.8,
    borderBottomWidth: 1.8,
  },
  delete: { position: 'absolute', top: 3, left: 3, width: 18, height: 18, alignItems: 'center' },
  deleteLid: { position: 'absolute', top: 4, width: 16, height: 1.8, borderRadius: 1 },
  deleteHandle: { position: 'absolute', top: 1, width: 6, height: 1.8, borderRadius: 1 },
  deleteBody: {
    position: 'absolute',
    top: 6,
    width: 11,
    height: 12,
    borderWidth: 1.8,
    borderTopWidth: 0,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    paddingTop: 2,
  },
  deleteLine: { width: 1, height: 6, borderRadius: 1 },
  chevronLeft: { position: 'absolute', top: 0, left: 0, width: 24, height: 24 },
  chevronSegment: { position: 'absolute', left: 6, width: 11, height: 2, borderRadius: 2 },
  chevronUpper: { top: 7, transform: [{ rotate: '-45deg' }] },
  chevronLower: { top: 15, transform: [{ rotate: '45deg' }] },
});
