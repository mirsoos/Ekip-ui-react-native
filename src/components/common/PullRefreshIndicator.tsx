import React, { useEffect, useId, type ReactNode } from 'react';
import { Platform, StyleSheet, type FlatList } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useIsFocused } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation, Easing, interpolate, useAnimatedProps, useAnimatedStyle,
  useDerivedValue, useReducedMotion, useScrollOffset, useSharedValue,
  withRepeat, withTiming, type AnimatedRef,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { animationDurations } from '@/src/lib/animations';
import { getMultiRowContentPaddingTop } from '@/src/lib/headerLayout';
import { pullThreshold } from '@/src/lib/usePullToRefresh';
import { usePullGesture } from '@/src/lib/usePullGesture';
import { radii, spacing, useTheme } from '@/src/lib/theme';

const Ring = Animated.createAnimatedComponent(Circle);
const size = spacing.xxxl + spacing.sm;
const radius = spacing.md;
const perimeter = 2 * Math.PI * radius;

type Props<T> = {
  listRef: AnimatedRef<FlatList<T>>;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  children: ReactNode;
};

export function PullRefreshFrame<T>({ listRef, refreshing, onRefresh, children }: Props<T>) {
  const { colors } = useTheme();
  const { top } = useSafeAreaInsets();
  const gradient = useId().replace(/:/g, '');
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const offset = useScrollOffset(focused ? listRef : null);
  const hold = useSharedValue(0);
  const rotation = useSharedValue(0);
  const busy = refreshing && focused;
  const { distance, pan, scroll, touchHandlers } = usePullGesture(offset, focused && !busy, onRefresh);

  useEffect(() => {
    if (!focused) {
      distance.set(0);
      hold.value = 0;
      rotation.value = 0;
      return;
    }
    hold.value = busy ? 1 : withTiming(0, {
      duration: animationDurations.toastFade,
      easing: Easing.out(Easing.cubic),
    });
    if (busy && !reduced) {
      rotation.value = 0;
      rotation.value = withRepeat(withTiming(360, {
        duration: animationDurations.refreshRotation,
        easing: Easing.linear,
      }), -1);
    }
    return () => cancelAnimation(rotation);
  }, [busy, focused, hold, reduced, rotation, distance]);

  const gap = useDerivedValue(() => Math.max(distance.value, hold.value * pullThreshold));
  const progress = useDerivedValue(() => Math.min(1, gap.value / pullThreshold));
  const listStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: gap.value }],
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.12, 0.65], [0, 1], 'clamp'),
    transform: [
      { translateY: (Math.min(gap.value, pullThreshold * 1.5) - size) / 2 },
      { scale: reduced ? 1 : 0.6 + progress.value * 0.4 },
    ],
  }));
  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: perimeter * (1 - progress.value * (0.96 - hold.value * 0.24)),
  }));
  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(hold.value > 0 ? rotation.value : 0) - 90}deg` }],
  }));
  const arrowStyle = useAnimatedStyle(() => ({
    opacity: hold.value > 0 ? 0 : 1,
    transform: [{ rotate: reduced ? '0deg' :
      `${interpolate(progress.value, [0.72, 1], [0, 180], 'clamp')}deg` }],
  }));

  return (
    <>
      <GestureDetector gesture={pan} touchAction="auto">
        <Animated.View style={styles.list} {...touchHandlers}>
          <Animated.View style={[styles.list, listStyle]}>
            {Platform.OS === 'web' ? children : (
              <GestureDetector gesture={scroll}>{children}</GestureDetector>
            )}
          </Animated.View>
        </Animated.View>
      </GestureDetector>
      <Animated.View
        pointerEvents="none"
        style={[styles.badge, {
          top: getMultiRowContentPaddingTop(top),
          backgroundColor: colors.glassHeaderBg,
          borderColor: colors.glassBorderStrong,
        }, badgeStyle]}
      >
        <Animated.View style={spinStyle}>
          <Svg width={spacing.xxxl} height={spacing.xxxl} viewBox="0 0 32 32">
            <Defs>
              <LinearGradient id={gradient} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0" stopColor={colors.brandPurple} />
                <Stop offset="1" stopColor={colors.brandPink} />
              </LinearGradient>
            </Defs>
            <Circle cx={16} cy={16} r={radius} fill="none" stroke={colors.glassBorderStrong} strokeWidth={2} />
            <Ring cx={16} cy={16} r={radius} fill="none" stroke={`url(#${gradient})`}
              strokeWidth={2.5} strokeLinecap="round" strokeDasharray={[perimeter, perimeter]}
              animatedProps={ringProps} />
          </Svg>
        </Animated.View>
        <Animated.View style={[styles.arrow, arrowStyle]}>
          <Svg width={spacing.lg} height={spacing.lg} viewBox="0 0 16 16">
            <Path d="M8 3v10m-4-4 4 4 4-4" stroke={colors.textPrimary} fill="none"
              strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  badge: {
    position: 'absolute',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    width: size,
    height: size,
    borderRadius: radii.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  arrow: { position: 'absolute' },
});
