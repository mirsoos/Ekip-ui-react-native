// --- START OF FILE LiquidGlassToggle.tsx ---

import React, { useRef, useEffect, useId, useCallback, useMemo, useState } from 'react';
import {
  View,
  Pressable,
  StyleSheet,
  Platform,
  Animated,
  Easing,
  StyleProp,
  ViewStyle,
  Text,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Path,
  Circle,
} from 'react-native-svg';
import { useTheme } from '../../lib/theme';

type SvgPathProps = React.ComponentProps<typeof Path> & { collapsable?: boolean };
const DomSafePath = React.forwardRef<React.ComponentRef<typeof Path>, SvgPathProps>(
  function DomSafePath({ collapsable: _collapsable, ...props }, ref) {
    return <Path ref={ref} {...props} />;
  }
);
const AnimatedPath = Animated.createAnimatedComponent(DomSafePath);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface LiquidGlassToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  size?: 'sm' | 'md' | 'lg';
  width?: number;
  height?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  label?: string;
  labelStyle?: StyleProp<ViewStyle>;
  labels?: { on: string; off: string };
  theme?: 'light' | 'dark';
  testID?: string;
}

export function LiquidGlassToggleComponent({
  checked,
  onChange,
  size = 'sm',
  width: widthProp,
  height: heightProp,
  disabled = false,
  style,
  label,
  labelStyle,
  theme: themeProp,
  testID,
}: LiquidGlassToggleProps) {
  const { isDark: themeIsDark, colors } = useTheme();
  const isDark = themeProp !== undefined ? themeProp === 'dark' : themeIsDark;

  const rawId = useId();
  const uniqueId = useMemo(
    () => rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'sw',
    [rawId]
  );

  // Exact em scale factor (matching CSS font-size)
  const em = size === 'lg' ? 15 : size === 'md' ? 12 : 10;
  const scale = widthProp ? widthProp / 5 : heightProp ? heightProp / 2.875 : em;

  // Native Driver interpolations (iOS, Android & Web)
  const totalWidth = 5.0 * scale;
  const totalHeight = 2.875 * scale;

  // Outer base: top: 0.125em, left: 0.125em, width: 4.75em, height: 2.75em, radius: 1.25em
  const outerTop = 0.125 * scale;
  const outerLeft = 0.125 * scale;
  const outerWidth = 4.75 * scale;
  const outerHeight = 2.75 * scale;
  const outerRadius = 1.25 * scale;

  // Inner cavity: top: 0.375em, left: 0.375em, width: 4.25em, height: 2.25em, radius: 1.125em
  const innerTop = 0.375 * scale;
  const innerLeft = 0.375 * scale;
  const innerWidth = 4.25 * scale;
  const innerHeight = 2.25 * scale;
  const innerRadius = 1.125 * scale;

  // Knob container: top: 0.5em, left: 0.5em, width: 4.0em, height: 2.0em, radius: 1.0em
  const knobContainerTop = 0.5 * scale;
  const knobContainerLeft = 0.5 * scale;
  const knobContainerWidth = 4.0 * scale;
  const knobContainerHeight = 2.0 * scale;
  const knobRadius = 1.0 * scale;

  const knobSize = 2.0 * scale;
  const knobTravel = 2.0 * scale;

  // LED: top: 0, left: 0, width: 0.28em, height: 0.28em
  const ledTop = 0.05 * scale;
  const ledLeft = 0.05 * scale;
  const ledSize = 0.32 * scale;

  // Native hardware driver for transforms & opacity
  const [nativeAnim] = useState(() => new Animated.Value(checked ? 1 : 0));
  // SVG driver for animated path stroke dashoffset
  const [svgAnim] = useState(() => new Animated.Value(checked ? 1 : 0));
  const currentTarget = useRef(checked ? 1 : 0);

  // On Web: force a re-render tick during SVG stroke animations to ensure frame-by-frame updates in all browsers
  const [, setTick] = useState(0);
  useEffect(() => {
    return () => {
      nativeAnim.stopAnimation();
      svgAnim.stopAnimation();
    };
  }, [nativeAnim, svgAnim]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      const id = svgAnim.addListener(() => {
        setTick((t) => (t + 1) % 100000);
      });
      return () => {
        svgAnim.removeListener(id);
      };
    }
  }, [svgAnim]);

  const startAnimation = useCallback((target: number) => {
    currentTarget.current = target;
    Animated.parallel([
      Animated.timing(nativeAnim, {
        toValue: target,
        duration: 450,
        easing: Easing.bezier(0.65, 0, 0.35, 1),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(svgAnim, {
        toValue: target,
        duration: 450,
        easing: Easing.bezier(0.65, 0, 0.35, 1),
        useNativeDriver: false,
      }),
    ]).start();
  }, [nativeAnim, svgAnim]);

  useEffect(() => {
    const target = checked ? 1 : 0;
    if (currentTarget.current !== target) {
      startAnimation(target);
    }
  }, [checked, startAnimation]);

  const handlePress = useCallback(() => {
    if (disabled) return;
    const nextChecked = !checked;
    startAnimation(nextChecked ? 1 : 0);
    onChange(nextChecked);
  }, [checked, disabled, onChange, startAnimation]);

  // Native Driver interpolations (GPU thread)
  const translateX = useMemo(
    () =>
      nativeAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, knobTravel],
      }),
    [nativeAnim, knobTravel]
  );

  const offLedOpacity = useMemo(
    () =>
      nativeAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0],
      }),
    [nativeAnim]
  );

  const onLedOpacity = useMemo(
    () =>
      nativeAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 1],
      }),
    [nativeAnim]
  );

  // SVG interpolations: Path length of each half is exactly 52.13.
  // When animating from 52.13 to 0, both streams shoot out from the left and meet on the right!
  const neonDashOffset = useMemo(
    () =>
      svgAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [52.13, 0],
      }),
    [svgAnim]
  );

  const knobDashOffset = useMemo(
    () =>
      svgAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [45.16, 0],
      }),
    [svgAnim]
  );

  const knobNeonOpacity = useMemo(
    () =>
      svgAnim.interpolate({
        inputRange: [0, 0.05, 1],
        outputRange: [0, 1, 1],
      }),
    [svgAnim]
  );

  // Symmetrical Top & Bottom Half paths (Starting at x=0.5, y=12 and meeting at x=39.5, y=12)
  const topHalfPathD = "M 0.5 12 A 11.5 11.5 0 0 1 12 0.5 H 28 A 11.5 11.5 0 0 1 39.5 12";
  const bottomHalfPathD = "M 0.5 12 A 11.5 11.5 0 0 0 12 23.5 H 28 A 11.5 11.5 0 0 0 39.5 12";

  return (
    <View style={[styles.outerWrapper, style]} testID={testID}>
      {label && (
        <Text
          style={[
            styles.labelText,
            { color: isDark ? '#ffffff' : colors.textPrimary },
            labelStyle as any,
          ]}
        >
          {label}
        </Text>
      )}

      <Pressable
        disabled={disabled}
        onPress={handlePress}
        accessibilityRole="switch"
        accessibilityState={{ checked, disabled }}
        hitSlop={8}
        style={[
          styles.nativeSwitchContainer,
          {
            width: totalWidth,
            height: totalHeight,
            opacity: disabled ? 0.5 : 1,
          },
        ]}
      >
        {/* 1. Outer Base Bevel Frame (matches .switch__base-outer 4-shadow neumorphic frame) */}
        <View
          style={[
            styles.nativeBaseOuter,
            {
              top: outerTop,
              left: outerLeft,
              width: outerWidth,
              height: outerHeight,
              borderRadius: outerRadius,
              backgroundColor: isDark ? '#1b1d22' : '#e2e8f0',
              borderTopColor: isDark ? '#4c505b' : '#ffffff',
              borderLeftColor: isDark ? '#4c505b' : '#ffffff',
              borderBottomColor: isDark ? '#090a0d' : '#cbd5e1',
              borderRightColor: isDark ? '#090a0d' : '#cbd5e1',
            },
          ]}
        />

        {/* 2. Inner Sunken Cavity Track (matches .switch__base-inner reverse shadow well) */}
        <View
          style={[
            styles.nativeBaseInner,
            {
              top: innerTop,
              left: innerLeft,
              width: innerWidth,
              height: innerHeight,
              borderRadius: innerRadius,
              backgroundColor: isDark ? '#111215' : '#cbd5e1',
              borderTopColor: isDark ? '#07080a' : '#94a3b8',
              borderLeftColor: isDark ? '#07080a' : '#94a3b8',
              borderBottomColor: isDark ? '#383b44' : '#f1f5f9',
              borderRightColor: isDark ? '#383b44' : '#f1f5f9',
            },
          ]}
        />

        {/* 3. Base Neon Glow Track: Two Symmetrical Streams Racing Around Both Sides */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              ...(Platform.OS === 'ios' && {
                shadowColor: '#6cf873',
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: 0.85,
                shadowRadius: 4,
              }),
            },
          ]}
        >
          <Svg width={totalWidth} height={totalHeight} viewBox="0 0 40 24">
            <Defs>
              <SvgLinearGradient id={`neonGrad1-${uniqueId}`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor="#6cf873" />
                <Stop offset="100%" stopColor="#6cf8cf" />
              </SvgLinearGradient>
            </Defs>

            {/* Ambient Diffused Glow (Top & Bottom) */}
            <AnimatedPath
              fill="none"
              stroke="#6cf873"
              strokeWidth={2.8}
              strokeOpacity={0.35}
              strokeLinecap="round"
              strokeDasharray={[52.13, 52.13]}
              strokeDashoffset={neonDashOffset}
              d={topHalfPathD}
            />
            <AnimatedPath
              fill="none"
              stroke="#6cf873"
              strokeWidth={2.8}
              strokeOpacity={0.35}
              strokeLinecap="round"
              strokeDasharray={[52.13, 52.13]}
              strokeDashoffset={neonDashOffset}
              d={bottomHalfPathD}
            />

            {/* Crisp High-Intensity Core Tube (Top & Bottom) */}
            <AnimatedPath
              fill="none"
              stroke={`url(#neonGrad1-${uniqueId})`}
              strokeWidth={1.2}
              strokeLinecap="round"
              strokeDasharray={[52.13, 52.13]}
              strokeDashoffset={neonDashOffset}
              d={topHalfPathD}
            />
            <AnimatedPath
              fill="none"
              stroke={`url(#neonGrad1-${uniqueId})`}
              strokeWidth={1.2}
              strokeLinecap="round"
              strokeDasharray={[52.13, 52.13]}
              strokeDashoffset={neonDashOffset}
              d={bottomHalfPathD}
            />
          </Svg>
        </View>

        {/* 4. Sliding Knob Drop Shadow (Cast into cavity) */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.nativeKnobShadow,
            {
              top: knobContainerTop,
              left: knobContainerLeft,
              width: knobSize,
              height: knobSize,
              borderRadius: knobRadius,
              backgroundColor: isDark ? 'rgba(0, 0, 0, 0.7)' : 'rgba(15, 23, 42, 0.22)',
              transform: [{ translateX }],
            },
          ]}
        />

        {/* 5. Sliding Knob Container */}
        <View
          pointerEvents="none"
          style={[
            styles.nativeKnobContainer,
            {
              top: knobContainerTop,
              left: knobContainerLeft,
              width: knobContainerWidth,
              height: knobContainerHeight,
              borderRadius: knobRadius,
            },
          ]}
        >
          {/* 6. Realistic 3D Metallic Dome Knob */}
          <Animated.View
            style={[
              styles.nativeKnob,
              {
                width: knobSize,
                height: knobSize,
                borderRadius: knobRadius,
                borderTopColor: isDark ? '#4e525d' : '#ffffff',
                borderLeftColor: isDark ? '#4e525d' : '#ffffff',
                borderBottomColor: isDark ? '#101114' : '#cbd5e1',
                borderRightColor: isDark ? '#101114' : '#cbd5e1',
                transform: [{ translateX }],
              },
            ]}
          >
            {/* Base Metallic Curvature Gradient */}
            <LinearGradient
              colors={
                isDark
                  ? ['#2c2f35', '#222428', '#16171a']
                  : ['#ffffff', '#f8fafc', '#e2e8f0']
              }
              start={{ x: 0.2, y: 0.2 }}
              end={{ x: 0.85, y: 0.85 }}
              style={[StyleSheet.absoluteFill, { borderRadius: knobRadius }]}
            />

            {/* Specular Shiny Dome Catchlight (Matches CSS radial-gradient 47% 47% hsl(85%)) */}
            <LinearGradient
              colors={
                isDark
                  ? ['rgba(255, 255, 255, 0.45)', 'rgba(255, 255, 255, 0.1)', 'rgba(0, 0, 0, 0.25)']
                  : ['rgba(255, 255, 255, 0.9)', 'rgba(255, 255, 255, 0.35)', 'rgba(15, 23, 42, 0.08)']
              }
              start={{ x: 0.1, y: 0.1 }}
              end={{ x: 0.8, y: 0.85 }}
              style={[
                StyleSheet.absoluteFill,
                {
                  borderRadius: knobRadius,
                  borderWidth: 0.5,
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.85)',
                },
              ]}
            />

            {/* Knob Neon Arc Layer: Animated Crescent Drawing Around Rim */}
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  alignItems: 'center',
                  justifyContent: 'center',
                },
              ]}
            >
              <Svg width={knobSize} height={knobSize} viewBox="0 0 48 48">
                <Defs>
                  <SvgLinearGradient id={`knobNeonArc-${uniqueId}`} x1="0.7" y1="0" x2="0.3" y2="1">
                    <Stop offset="25%" stopColor="#6cf873" stopOpacity={0} />
                    <Stop offset="50%" stopColor="#6cf873" stopOpacity={0.75} />
                    <Stop offset="100%" stopColor="#6cf8cf" stopOpacity={0.75} />
                  </SvgLinearGradient>
                </Defs>
                <AnimatedCircle
                  fill="none"
                  stroke={`url(#knobNeonArc-${uniqueId})`}
                  strokeDasharray={[45.16, 144.51]}
                  strokeDashoffset={knobDashOffset}
                  strokeLinecap="round"
                  strokeWidth={2}
                  r={23}
                  cx={24}
                  cy={24}
                  transform="rotate(-112.5,24,24)"
                  opacity={knobNeonOpacity}
                />
              </Svg>
            </View>
          </Animated.View>
        </View>

        {/* 7. Corner LED Status Indicator */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.nativeLed,
            {
              top: ledTop,
              left: ledLeft,
              width: ledSize,
              height: ledSize,
              borderRadius: ledSize / 2,
              opacity: offLedOpacity,
              backgroundColor: '#f8726c',
              ...(Platform.OS === 'ios'
                ? {
                    shadowColor: '#f8726c',
                    shadowOffset: { width: 0, height: 0 },
                    shadowOpacity: 0.95,
                    shadowRadius: 3,
                  }
                : { elevation: 3 }),
            },
          ]}
        />

        <Animated.View
          pointerEvents="none"
          style={[
            styles.nativeLed,
            {
              top: ledTop,
              left: ledLeft,
              width: ledSize,
              height: ledSize,
              borderRadius: ledSize / 2,
              opacity: onLedOpacity,
              backgroundColor: '#6cf873',
              ...(Platform.OS === 'ios'
                ? {
                    shadowColor: '#6cf873',
                    shadowOffset: { width: 0, height: 0 },
                    shadowOpacity: 0.95,
                    shadowRadius: 3.5,
                  }
                : { elevation: 3 }),
            },
          ]}
        />
      </Pressable>
    </View>
  );
}

export const LiquidGlassToggle = React.memo(
  LiquidGlassToggleComponent,
  (prev, next) =>
    prev.checked === next.checked &&
    prev.disabled === next.disabled &&
    prev.size === next.size &&
    prev.width === next.width &&
    prev.height === next.height &&
    prev.label === next.label &&
    prev.style === next.style
);

export { LiquidGlassToggle as NeumorphicRadioToggle };
export { LiquidGlassToggle as GooeyToggle };
export default LiquidGlassToggle;

const styles = StyleSheet.create({
  outerWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 0,
  },
  labelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    marginRight: 10,
  },
  nativeSwitchContainer: {
    position: 'relative',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', userSelect: 'none' } as any) : {}),
  },
  nativeBaseOuter: {
    position: 'absolute',
    backgroundColor: '#1b1d22',
    borderTopColor: '#4c505b',
    borderLeftColor: '#4c505b',
    borderBottomColor: '#090a0d',
    borderRightColor: '#090a0d',
    borderWidth: 1.2,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.65,
        shadowRadius: 2.5,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 5px rgba(0, 0, 0, 0.45)',
      },
    }),
  },
  nativeBaseInner: {
    position: 'absolute',
    backgroundColor: '#111215',
    borderTopColor: '#07080a',
    borderLeftColor: '#07080a',
    borderBottomColor: '#383b44',
    borderRightColor: '#383b44',
    borderWidth: 1.2,
  },
  nativeKnobContainer: {
    position: 'absolute',
    overflow: 'hidden',
  },
  nativeKnobShadow: {
    position: 'absolute',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 3, height: 1.5 },
        shadowOpacity: 0.85,
        shadowRadius: 2.5,
      },
      android: {
        elevation: 3,
      },
      web: {
        boxShadow: '3px 1.5px 5px rgba(0, 0, 0, 0.5)',
      },
    }),
  },
  nativeKnob: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
    borderTopColor: '#4e525d',
    borderLeftColor: '#4e525d',
    borderBottomColor: '#101114',
    borderRightColor: '#101114',
    borderWidth: 1,
  },
  nativeLed: {
    position: 'absolute',
    borderColor: 'rgba(0, 0, 0, 0.5)',
    borderWidth: 0.5,
  },
});
