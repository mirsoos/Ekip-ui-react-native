import React, { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  View,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
  Animated,
  Easing,
  Platform,
} from 'react-native';
import { useIsFocused } from 'expo-router';
import { animationDurations, useTheme } from '../../lib/theme';
import { AuroraBackground } from '../AuroraBackground';
import { BOTTOM_NAV_CLEARANCE } from '../../constants/layout';

export interface ScreenLayoutProps {
  header?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  includeBottomClearance?: boolean;
  bottomClearance?: number;
  style?: StyleProp<ViewStyle>;
  screenKey?: string;
  disableAnimation?: boolean;
  sharedBackground?: boolean;
}

export const ScreenLayout = React.memo(function ScreenLayout({
  header,
  children,
  footer,
  includeBottomClearance = false,
  bottomClearance = BOTTOM_NAV_CLEARANCE,
  style,
  screenKey,
  disableAnimation = false,
  sharedBackground = false,
}: ScreenLayoutProps) {
  const { isDark } = useTheme();
  const isFocused = useIsFocused();
  const [contentAnim] = useState(() => new Animated.Value(disableAnimation ? 1 : 0));
  const [headerAnim] = useState(() => new Animated.Value(disableAnimation ? 1 : 0));

  useEffect(() => {
    if (disableAnimation) {
      contentAnim.setValue(1);
      headerAnim.setValue(1);
      return;
    }

    if (!isFocused) {
      contentAnim.stopAnimation();
      headerAnim.stopAnimation();
      return;
    }

    contentAnim.stopAnimation();
    headerAnim.stopAnimation();

    contentAnim.setValue(0);
    headerAnim.setValue(0);

    const useNative = Platform.OS !== 'web';
    const contentTiming = Animated.timing(contentAnim, {
      toValue: 1,
      duration: animationDurations.sceneEntrance,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: useNative,
    });
    const headerTiming = Animated.timing(headerAnim, {
      toValue: 1,
      duration: animationDurations.headerEntrance,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: useNative,
    });

    contentTiming.start();
    headerTiming.start();

    return () => {
      contentTiming.stop();
      headerTiming.stop();
    };
  }, [isFocused, screenKey, disableAnimation, contentAnim, headerAnim]);

  useEffect(() => {
    return () => {
      contentAnim.stopAnimation();
      headerAnim.stopAnimation();
    };
  }, [contentAnim, headerAnim]);

  const contentTranslateY = useMemo(
    () =>
      contentAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [48, 0],
      }),
    [contentAnim]
  );

  const headerTranslateY = useMemo(
    () =>
      headerAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [-36, 0],
      }),
    [headerAnim]
  );

  // Visited scenes remain mounted on web. Only the focused tab should paint.
  const hidden = sharedBackground && !isFocused;
  return (
    <View
      style={[styles.container, style, hidden && styles.inactive]}
      pointerEvents={hidden ? 'none' : 'auto'}
      aria-hidden={hidden}
    >
      {!sharedBackground && <AuroraBackground isDark={isDark} />}
      <Animated.View
        style={[
          styles.contentContainer,
          includeBottomClearance && { paddingBottom: bottomClearance },
          {
            opacity: contentAnim,
            transform: [{ translateY: contentTranslateY }],
          },
        ]}
      >
        {children}
      </Animated.View>
      {header && (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.headerOverlayWrapper,
            {
              opacity: headerAnim,
              transform: [{ translateY: headerTranslateY }],
            },
          ]}
        >
          {header}
        </Animated.View>
      )}
      {footer}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
    width: '100%',
  },
  inactive: { opacity: 0 },
  contentContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  headerOverlayWrapper: {
    ...StyleSheet.absoluteFill,
    zIndex: 100,
  },
});
