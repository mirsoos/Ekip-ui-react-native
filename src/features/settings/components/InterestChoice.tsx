import React, { useState } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  TouchableOpacity,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Icon, type IconName } from '@/src/lib/icons';
import { radii, spacing, useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export function InterestChoice({
  label,
  icon,
  selected,
  style,
  onPress,
}: {
  label: string;
  icon: IconName;
  selected: boolean;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();
  const [scale] = useState(() => new Animated.Value(1));

  const handlePress = () => {
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.95, duration: 75, useNativeDriver: USE_NATIVE_DRIVER }),
      Animated.spring(scale, { toValue: 1, stiffness: 300, damping: 18, mass: 0.7, useNativeDriver: USE_NATIVE_DRIVER }),
    ]).start();
    onPress();
  };

  return (
    <Animated.View
      style={[
        styles.option,
        style,
        {
          transform: [{ scale }],
          flexDirection: isRTL ? 'row-reverse' : 'row',
          backgroundColor: selected ? colors.glassCardHoverBg : colors.glassThinBg,
          borderColor: selected ? colors.glassBorderActive : colors.glassBorder,
        },
      ]}
    >
      <TouchableOpacity
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked: selected }}
        activeOpacity={0.78}
        onPress={handlePress}
        style={[styles.content, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
      >
        <Icon name={icon} size={17} color={selected ? colors.brandPink : colors.textTertiary} />
        <Animated.Text
          numberOfLines={1}
          style={[styles.label, { color: selected ? colors.textPrimary : colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}
        >
          {label}
        </Animated.Text>
        {selected ? <Icon name="Check" size={16} color={colors.brandPink} /> : null}
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  option: {
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  label: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
});
