import React, { useEffect, useCallback } from 'react';
import { View, TouchableOpacity, Platform, StyleSheet } from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

interface MemberAddRemoveButtonProps {
  isAdded: boolean;
  disabled?: boolean;
  onPress: () => void;
  size?: number;
}

export const MemberAddRemoveButton = React.memo(function MemberAddRemoveButton({
  isAdded,
  disabled,
  onPress,
  size = 38,
}: MemberAddRemoveButtonProps) {
  const anim = useSharedValue(isAdded ? 1 : 0);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    anim.value = withTiming(isAdded ? 1 : 0, {
      duration: 300, easing: Easing.bezier(0.25, 0.1, 0.25, 1),
    });
  }, [isAdded, anim]);

  const activeHeight = Math.max(14, Math.round(size * 0.38));
  const shape = useAnimatedStyle(() => {
    const height = size + (activeHeight - size) * anim.value;
    return {
      height, borderRadius: height / 2,
      backgroundColor: interpolateColor(anim.value, [0, 1], ['#22c55e', '#ef4444']),
    };
  });
  const vertical = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - anim.value / 0.75, (1 - anim.value) * 0.5),
    transform: [{ scaleY: 1 - anim.value }],
  }));
  const scale = useAnimatedStyle(() => ({ transform: [{ scale: pressScale.value }] }));
  const handlePressIn = useCallback(() => {
    pressScale.value = withSpring(0.88, { damping: 22, stiffness: 400 });
  }, [pressScale]);
  const handlePressOut = useCallback(() => {
    pressScale.value = withSpring(1, { damping: 16, stiffness: 300 });
  }, [pressScale]);

  const lineWidth = Math.round(size * 0.44);
  const lineHeight = Math.max(2.5, Math.round(size * 0.07));
  const radius = Math.round(size / 2);

  return (
    <TouchableOpacity
      activeOpacity={1}
      disabled={disabled}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        opacity: disabled ? 0.45 : 1,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Animated.View
        style={[scale, {
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
        }]}
      >
        <Animated.View
          style={[
            styles.toggleButton,
            {
              width: size,
            },
            shape,
          ]}
        >
          {/* Horizontal Line (-) */}
          <View
            style={{
              position: 'absolute',
              width: lineWidth,
              height: lineHeight,
              borderRadius: lineHeight / 2,
              backgroundColor: '#ffffff',
            }}
          />

          {/* Vertical Line (|) */}
          <Animated.View
            style={[vertical, {
              position: 'absolute',
              width: lineHeight,
              height: lineWidth,
              borderRadius: lineHeight / 2,
              backgroundColor: '#ffffff',
            }]}
          />
        </Animated.View>
      </Animated.View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  toggleButton: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.25,
          shadowRadius: 4,
        }
      : Platform.OS === 'android'
      ? { elevation: 3 }
      : ({
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
        })),
  },
});
