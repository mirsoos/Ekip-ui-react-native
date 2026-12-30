// --- START OF FILE EkipCard.tsx ---

import React, { useEffect, useId, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Animated, Easing, Platform } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { LucideIcon } from 'lucide-react-native';
import Svg, {
  LinearGradient as SvgLinearGradient,
  Rect,
  Stop,
  Defs,
} from 'react-native-svg';
import { type Group } from '@/src/types/database';
import { GlassCard, GlassAvatar, GlassBadgeIcon } from '@/src/components/glass';
import { Icons, type IconName } from '@/src/lib/icons';
import { useEkipStore } from '@/src/store/ekipStore';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { EkipLifecycleStatusCode } from '../services/ekipService';

const categoryIcons: Record<string, IconName> = {
  entertainment: 'PartyPopper',
  work: 'Briefcase',
};

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedSvgLinearGradient = Animated.createAnimatedComponent(SvgLinearGradient);
const gradientRotationInput = Array.from({ length: 9 }, (_, index) => index / 8);
const gradientAngles = gradientRotationInput.map((progress) => progress * Math.PI * 2);

// ============================================================================
// یک تایمر سراسری با Native Driver برای موبایل (جلوگیری از ساخت ده‌ها تایمر مجزا برای هر کارت)
// و توقف کامل هنگام خروج از صفحه (جلوگیری از مصرف CPU و حافظه در پس‌زمینه)
// ============================================================================
const sharedGoldPulse = new Animated.Value(0);
const sharedRgbRotation = new Animated.Value(0);
let goldNativeRefCount = 0;
let rgbNativeRefCount = 0;
let goldPulseLoop: Animated.CompositeAnimation | null = null;
let rgbRotationLoop: Animated.CompositeAnimation | null = null;

function acquireGoldNativeAnimations() {
  if (Platform.OS === 'web') return;
  goldNativeRefCount += 1;
  if (goldNativeRefCount === 1) {
    goldPulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sharedGoldPulse, {
          toValue: 1,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(sharedGoldPulse, {
          toValue: 0,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    goldPulseLoop.start();
  }
}

function releaseGoldNativeAnimations() {
  if (Platform.OS === 'web') return;
  goldNativeRefCount = Math.max(0, goldNativeRefCount - 1);
  if (goldNativeRefCount === 0) {
    goldPulseLoop?.stop();
    goldPulseLoop = null;
  }
}

function acquireRgbNativeAnimations() {
  if (Platform.OS === 'web') return;
  rgbNativeRefCount += 1;
  if (rgbNativeRefCount === 1) {
    rgbRotationLoop = Animated.loop(
      Animated.timing(sharedRgbRotation, {
        toValue: 1,
        duration: 9000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    rgbRotationLoop.start();
  }
}

function releaseRgbNativeAnimations() {
  if (Platform.OS === 'web') return;
  rgbNativeRefCount = Math.max(0, rgbNativeRefCount - 1);
  if (rgbNativeRefCount === 0) {
    rgbRotationLoop?.stop();
    rgbRotationLoop = null;
  }
}

const NativeGoldLayers = React.memo(function NativeGoldLayers({
  svgWidth,
  svgHeight,
  inset,
  width,
  height,
  borderRadius,
  uid,
}: {
  svgWidth: number;
  svgHeight: number;
  inset: number;
  width: number;
  height: number;
  borderRadius: number;
  uid: string;
}) {
  const nativeCoreOpacity = useMemo(
    () =>
      sharedGoldPulse.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.38, 1, 0.38],
      }),
    []
  );
  const nativeGlowOpacity = useMemo(
    () =>
      sharedGoldPulse.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.05, 0.55, 0.05],
      }),
    []
  );
  const nativeGradId = `goldNativeGrad-${uid}`;

  return (
    <>
      {/* لایه پایه ثابت طلایی */}
      <Svg width={svgWidth} height={svgHeight} style={StyleSheet.absoluteFill}>
        <Rect
          x={inset}
          y={inset}
          width={width}
          height={height}
          rx={borderRadius}
          fill="none"
          stroke="#d4af37"
          strokeWidth={1}
          strokeOpacity={0.55}
        />
      </Svg>

      {/* لایه درخشش و گرادینت طلایی با انیمیشن GPU */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: nativeCoreOpacity }]}>
        <Svg width={svgWidth} height={svgHeight}>
          <Defs>
            <SvgLinearGradient id={nativeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#d4af37" stopOpacity={0.35} />
              <Stop offset="35%" stopColor="#ffd966" stopOpacity={0.85} />
              <Stop offset="50%" stopColor="#fff7c2" stopOpacity={1} />
              <Stop offset="65%" stopColor="#ffd966" stopOpacity={0.85} />
              <Stop offset="100%" stopColor="#d4af37" stopOpacity={0.35} />
            </SvgLinearGradient>
          </Defs>
          <Rect
            x={inset}
            y={inset}
            width={width}
            height={height}
            rx={borderRadius}
            fill="none"
            stroke={`url(#${nativeGradId})`}
            strokeWidth={2}
          />
        </Svg>
      </Animated.View>

      {/* لایه Glow طلایی روی GPU */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: nativeGlowOpacity }]}>
        <Svg width={svgWidth} height={svgHeight}>
          <Rect
            x={inset}
            y={inset}
            width={width}
            height={height}
            rx={borderRadius}
            fill="none"
            stroke="#ffd966"
            strokeWidth={5}
          />
        </Svg>
      </Animated.View>
    </>
  );
});

const WebGoldLayers = React.memo(function WebGoldLayers({
  svgWidth,
  svgHeight,
  inset,
  width,
  height,
  borderRadius,
  uid,
  rotation,
  pulse,
}: {
  svgWidth: number;
  svgHeight: number;
  inset: number;
  width: number;
  height: number;
  borderRadius: number;
  uid: string;
  rotation: Animated.Value;
  pulse: Animated.Value;
}) {
  const { glowOpacity, coreOpacity, glowWidth, coreWidth, x1, y1, x2, y2 } = useMemo(() => {
    const getGradientCoordinate = (offset: number, direction: 'x' | 'y') =>
      rotation.interpolate({
        inputRange: gradientRotationInput,
        outputRange: gradientAngles.map((angle) =>
          direction === 'x'
            ? 0.5 + Math.cos(angle + offset) * 0.5
            : 0.5 + Math.sin(angle + offset) * 0.5
        ),
      });
    return {
      glowOpacity: pulse.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.02, 0.62, 0.02],
      }),
      coreOpacity: pulse.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.35, 0.98, 0.35],
      }),
      glowWidth: pulse.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [3, 10, 3],
      }),
      coreWidth: pulse.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [1.2, 2.5, 1.2],
      }),
      x1: getGradientCoordinate(Math.PI, 'x'),
      y1: getGradientCoordinate(Math.PI, 'y'),
      x2: getGradientCoordinate(0, 'x'),
      y2: getGradientCoordinate(0, 'y'),
    };
  }, [pulse, rotation]);

  const webSweepId = `premiumGoldSweep-${uid}`;

  return (
    <Svg width={svgWidth} height={svgHeight} viewBox={`0 0 ${svgWidth} ${svgHeight}`}>
      <AnimatedSvgLinearGradient
        id={webSweepId}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        gradientUnits="objectBoundingBox"
      >
        <Stop offset="0%" stopColor="#d4af37" stopOpacity={0.28} />
        <Stop offset="34%" stopColor="#e6bd52" stopOpacity={0.5} />
        <Stop offset="46%" stopColor="#ffd966" stopOpacity={0.78} />
        <Stop offset="50%" stopColor="#fff7c2" stopOpacity={1} />
        <Stop offset="54%" stopColor="#ffd966" stopOpacity={0.78} />
        <Stop offset="66%" stopColor="#e6bd52" stopOpacity={0.5} />
        <Stop offset="100%" stopColor="#d4af37" stopOpacity={0.28} />
      </AnimatedSvgLinearGradient>
      <Rect
        x={inset}
        y={inset}
        width={width}
        height={height}
        rx={borderRadius}
        fill="none"
        stroke="#d4af37"
        strokeWidth={1}
      />
      <AnimatedRect
        x={inset}
        y={inset}
        width={width}
        height={height}
        rx={borderRadius}
        fill="none"
        stroke={`url(#${webSweepId})`}
        strokeWidth={glowWidth}
        strokeOpacity={glowOpacity}
      />
      <AnimatedRect
        x={inset}
        y={inset}
        width={width}
        height={height}
        rx={borderRadius}
        fill="none"
        stroke={`url(#${webSweepId})`}
        strokeWidth={coreWidth}
        strokeOpacity={coreOpacity}
      />
    </Svg>
  );
});

function PremiumGoldBorder({ radius }: { radius: number }) {
  const isFocused = useIsFocused();
  const rawId = useId();
  const uid = useMemo(() => rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'pg', [rawId]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [rotation] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));

  const inset = 1;
  const borderRadius = Math.max(0, radius - inset);
  const width = Math.max(0, size.width - 2 * inset);
  const height = Math.max(0, size.height - 2 * inset);

  useEffect(() => {
    if (!isFocused) return;
    if (Platform.OS !== 'web') {
      acquireGoldNativeAnimations();
      return () => {
        releaseGoldNativeAnimations();
      };
    }
    if (width <= 0 || height <= 0) return;

    rotation.setValue(0);
    pulse.setValue(0);
    const movement = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 30000,
        easing: Easing.linear,
        useNativeDriver: false,
      })
    );
    const breathing = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
      ])
    );

    movement.start();
    breathing.start();

    return () => {
      movement.stop();
      breathing.stop();
      rotation.stopAnimation();
      pulse.stopAnimation();
    };
  }, [height, isFocused, pulse, rotation, width]);

  return (
    <View
      pointerEvents="none"
      onLayout={({ nativeEvent }) => {
        const { width: lw, height: lh } = nativeEvent.layout;
        setSize((c) => (c.width === lw && c.height === lh ? c : { width: lw, height: lh }));
      }}
      style={StyleSheet.absoluteFill}
    >
      {width > 0 && height > 0 && (
        Platform.OS !== 'web' ? (
          <NativeGoldLayers
            svgWidth={size.width}
            svgHeight={size.height}
            inset={inset}
            width={width}
            height={height}
            borderRadius={borderRadius}
            uid={uid}
          />
        ) : (
          <WebGoldLayers
            svgWidth={size.width}
            svgHeight={size.height}
            inset={inset}
            width={width}
            height={height}
            borderRadius={borderRadius}
            uid={uid}
            rotation={rotation}
            pulse={pulse}
          />
        )
      )}
    </View>
  );
}

const NativeRgbLayers = React.memo(function NativeRgbLayers({
  width,
  height,
  uid,
}: {
  width: number;
  height: number;
  uid: string;
}) {
  const crossfade = useMemo(
    () =>
      sharedRgbRotation.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0, 1, 0],
      }),
    []
  );
  const gradAId = `rgbGradA-${uid}`;
  const gradBId = `rgbGradB-${uid}`;

  return (
    <>
      <View style={StyleSheet.absoluteFill}>
        <Svg width={width} height={height}>
          <Defs>
            <SvgLinearGradient id={gradAId} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#ff3b30" />
              <Stop offset="20%" stopColor="#ffcc00" />
              <Stop offset="40%" stopColor="#34c759" />
              <Stop offset="60%" stopColor="#00c7be" />
              <Stop offset="80%" stopColor="#007aff" />
              <Stop offset="100%" stopColor="#af52de" />
            </SvgLinearGradient>
          </Defs>
          <Rect
            x={0.75}
            y={0.75}
            width={width - 1.5}
            height={height - 1.5}
            rx={24}
            fill="none"
            stroke={`url(#${gradAId})`}
            strokeWidth={1.5}
          />
        </Svg>
      </View>

      <Animated.View style={[StyleSheet.absoluteFill, { opacity: crossfade }]}>
        <Svg width={width} height={height}>
          <Defs>
            <SvgLinearGradient id={gradBId} x1="100%" y1="100%" x2="0%" y2="0%">
              <Stop offset="0%" stopColor="#ff3b30" />
              <Stop offset="20%" stopColor="#ffcc00" />
              <Stop offset="40%" stopColor="#34c759" />
              <Stop offset="60%" stopColor="#00c7be" />
              <Stop offset="80%" stopColor="#007aff" />
              <Stop offset="100%" stopColor="#af52de" />
            </SvgLinearGradient>
          </Defs>
          <Rect
            x={0.75}
            y={0.75}
            width={width - 1.5}
            height={height - 1.5}
            rx={24}
            fill="none"
            stroke={`url(#${gradBId})`}
            strokeWidth={1.5}
          />
        </Svg>
      </Animated.View>
    </>
  );
});

const WebRgbLayers = React.memo(function WebRgbLayers({
  width,
  height,
  uid,
  rotation,
}: {
  width: number;
  height: number;
  uid: string;
  rotation: Animated.Value;
}) {
  const { x1, y1, x2, y2 } = useMemo(() => {
    const getGradientCoordinate = (offset: number, direction: 'x' | 'y') =>
      rotation.interpolate({
        inputRange: gradientRotationInput,
        outputRange: gradientAngles.map((angle) =>
          direction === 'x'
            ? 0.5 + Math.cos(angle + offset) * 0.5
            : 0.5 + Math.sin(angle + offset) * 0.5
        ),
      });
    return {
      x1: getGradientCoordinate(Math.PI, 'x'),
      y1: getGradientCoordinate(Math.PI, 'y'),
      x2: getGradientCoordinate(0, 'x'),
      y2: getGradientCoordinate(0, 'y'),
    };
  }, [rotation]);

  const webRgbId = `featuredRgbBorder-${uid}`;

  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <AnimatedSvgLinearGradient
        id={webRgbId}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        gradientUnits="objectBoundingBox"
      >
        <Stop offset="0%" stopColor="#ff3b30" />
        <Stop offset="20%" stopColor="#ffcc00" />
        <Stop offset="40%" stopColor="#34c759" />
        <Stop offset="60%" stopColor="#00c7be" />
        <Stop offset="80%" stopColor="#007aff" />
        <Stop offset="100%" stopColor="#af52de" />
      </AnimatedSvgLinearGradient>
      <AnimatedRect
        x={0.75}
        y={0.75}
        width={width - 1.5}
        height={height - 1.5}
        rx={24}
        fill="none"
        stroke={`url(#${webRgbId})`}
        strokeWidth={1.5}
      />
    </Svg>
  );
});

function FeaturedRgbBorder() {
  const isFocused = useIsFocused();
  const rawId = useId();
  const uid = useMemo(() => rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'rgb', [rawId]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [rotation] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!isFocused) return;
    if (Platform.OS !== 'web') {
      acquireRgbNativeAnimations();
      return () => {
        releaseRgbNativeAnimations();
      };
    }
    if (size.width <= 0 || size.height <= 0) return;

    rotation.setValue(0);
    const animation = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 9000,
        easing: Easing.linear,
        useNativeDriver: false,
      })
    );
    animation.start();

    return () => {
      animation.stop();
      rotation.stopAnimation();
    };
  }, [isFocused, rotation, size.width, size.height]);

  return (
    <View
      pointerEvents="none"
      onLayout={({ nativeEvent }) => {
        const { width, height } = nativeEvent.layout;
        setSize((current) =>
          current.width === width && current.height === height
            ? current
            : { width, height }
        );
      }}
      style={StyleSheet.absoluteFill}
    >
      {size.width > 0 && size.height > 0 && (
        Platform.OS !== 'web' ? (
          <NativeRgbLayers width={size.width} height={size.height} uid={uid} />
        ) : (
          <WebRgbLayers width={size.width} height={size.height} uid={uid} rotation={rotation} />
        )
      )}
    </View>
  );
}

const EkipCardBody = React.memo(function EkipCardBody({
  group,
  isRTL,
}: {
  group: Group;
  isRTL: boolean;
}) {
  const { colors } = useTheme();
  const EyeIcon = Icons.Eye;
  const UsersIcon = Icons.Users;

  return (
    <View style={styles.cardBody}>
      <Text
        style={[
          styles.cardTitle,
          { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
        ]}
      >
        {group.title}
      </Text>
      <Text
        numberOfLines={2}
        style={[
          styles.cardDesc,
          { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' },
        ]}
      >
        {group.description}
      </Text>

      {group.tags && group.tags.length > 0 && (
        <View style={[styles.tagsContainer, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          {group.tags.slice(0, 4).map((tag) => (
            <View
              key={tag}
              style={[
                styles.tagItem,
                { backgroundColor: colors.glassThinBg, borderColor: colors.glassBorder },
              ]}
            >
              <Text style={[styles.tagItemText, { color: colors.textTertiary }]}>
                {tag}
              </Text>
            </View>
          ))}
        </View>
      )}

      <View style={[styles.cardFooter, { borderTopColor: colors.divider, flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center' }}>
          <GlassAvatar
            user={group.owner}
            src={group.owner?.avatar_url}
            name={`${group.owner?.first_name} ${group.owner?.last_name}`}
            size={28}
            ring={false}
          />
          <View style={{ marginLeft: isRTL ? 0 : 8, marginRight: isRTL ? 8 : 0 }}>
            <Text style={[styles.ownerName, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
              {group.owner ? `${group.owner.first_name} ${group.owner.last_name}` : ''}
            </Text>
            <Text style={[styles.ownerJob, { color: colors.textTertiary, textAlign: isRTL ? 'right' : 'left' }]}>
              {group.owner?.job}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center' }}>
            <EyeIcon size={13} color={colors.textTertiary} strokeWidth={2} style={{ marginRight: isRTL ? 0 : 3, marginLeft: isRTL ? 3 : 0 }} />
            <Text style={[styles.metaText, { color: colors.textTertiary }]}>
              {group.views}
            </Text>
          </View>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center' }}>
            <UsersIcon size={13} color={colors.textTertiary} strokeWidth={2} style={{ marginRight: isRTL ? 0 : 3, marginLeft: isRTL ? 3 : 0 }} />
            <Text style={[styles.metaText, { color: colors.textTertiary }]}>
              {group.member_count}
              {group.max_members ? `/${group.max_members}` : ''}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
});

const EkipCardCompact = React.memo(function EkipCardCompact({
  group,
  onPress,
  categoryIcon: CategoryIcon,
  typeLabel,
  dateStr,
  isRTL,
  premium,
}: {
  group: Group;
  onPress?: () => void;
  categoryIcon: LucideIcon;
  typeLabel: string;
  dateStr: string;
  isRTL: boolean;
  premium: boolean;
}) {
  const { colors } = useTheme();

  return (
    <GlassCard
      variant="thin"
      onPress={onPress}
      style={[styles.compactCard, premium && styles.premiumCompactCard]}
    >
      <View style={[styles.compactRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
        {group.cover_url ? (
          <Image
            source={{ uri: group.cover_url }}
            style={styles.compactImage}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={`compact_${group.id}`}
            transition={200}
          />
        ) : (
          <View style={[styles.compactImage, { backgroundColor: colors.glassThinBg }]} />
        )}

        <View style={{ flex: 1, marginLeft: isRTL ? 0 : 12, marginRight: isRTL ? 12 : 0 }}>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', marginBottom: 2 }}>
            <CategoryIcon size={12} color="#f472b6" strokeWidth={2.4} style={{ marginRight: isRTL ? 0 : 4, marginLeft: isRTL ? 4 : 0 }} />
            <Text style={[styles.compactType, { color: colors.textTertiary }]}>
              {typeLabel}
            </Text>
          </View>

          <Text style={[styles.compactTitle, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]} numberOfLines={1}>
            {group.title}
          </Text>

          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', marginTop: 4 }}>
            <Text style={[styles.compactSub, { color: colors.textTertiary }]}>{dateStr}</Text>
            <Text style={[styles.compactSub, { color: colors.textTertiary, marginHorizontal: 4 }]}>·</Text>
            <Text style={[styles.compactSub, { color: colors.textTertiary }]}>
              {group.member_count}/{group.max_members ?? '∞'}
            </Text>
          </View>
        </View>
      </View>
      {premium && <PremiumGoldBorder radius={18} />}
    </GlassCard>
  );
});

export function EkipCardComponent({
  group,
  onPress,
  variant = 'default',
}: {
  group: Group;
  onPress?: () => void;
  variant?: 'default' | 'compact' | 'featured';
}) {
  const { isRTL, t } = useI18n();

  const myRequest = useEkipStore((s) =>
    s.requests.find((r) => r.group_id === group.id && r.user_id === 'me')
  );
  const isOwner = group.owner_id === 'me';

  const typeLabels: Record<string, string> = {
    solo: t('ekip.typeSolo'),
    couple: t('ekip.typeCouple'),
    group: t('ekip.typeGroup'),
  };

  const categoryLabels: Record<string, string> = {
    work: t('discover.cat.work'),
    entertainment: t('discover.cat.entertainment'),
  };

  const eventDate = new Date(group.event_date);
  const dateStr = eventDate.toLocaleDateString(isRTL ? 'fa-IR' : 'en-US', { month: 'short', day: 'numeric' });
  const timeStr = eventDate.toLocaleTimeString(isRTL ? 'fa-IR' : 'en-US', { hour: 'numeric', minute: '2-digit' });

  const CatIcon = Icons[categoryIcons[group.category] ?? 'PartyPopper'];
  const CalendarIcon = Icons.Calendar;
  const CrownIcon = Icons.Crown;

  if (variant === 'compact') {
    return (
      <EkipCardCompact
        group={group}
        onPress={onPress}
        categoryIcon={CatIcon}
        typeLabel={typeLabels[group.group_type] ?? group.group_type}
        dateStr={dateStr}
        isRTL={isRTL}
        premium={group.premium_only}
      />
    );
  }

  return (
    <GlassCard
      glow={variant === 'featured'}
      onPress={onPress}
      style={[styles.card, group.premium_only && styles.premiumCard]}
    >
      {/* Cover image banner */}
      <View style={styles.coverWrapper}>
        {group.cover_url && (
          <Image
            source={{ uri: group.cover_url }}
            style={styles.coverImage}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={`cover_${group.id}`}
            transition={200}
          />
        )}
        <LinearGradient
          colors={['transparent', 'rgba(0, 0, 0, 0.7)']}
          style={styles.coverGradient}
        />

        {/* Top badges */}
        <View style={[styles.topBadgesRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <View style={[styles.chipsGroup, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
            <View style={[styles.tagChip, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              <CatIcon size={11} color="#ffffff" strokeWidth={2.4} style={{ marginRight: isRTL ? 0 : 3, marginLeft: isRTL ? 3 : 0 }} />
              <Text style={styles.tagChipText}>{categoryLabels[group.category] ?? group.category}</Text>
            </View>
            <View style={styles.tagChip}>
              <Text style={styles.tagChipText}>{typeLabels[group.group_type] ?? group.group_type}</Text>
            </View>
            {group.lifecycle_status === EkipLifecycleStatusCode.CANCELED ? (
              <View style={[styles.tagChip, styles.canceledTagChip]}>
                <Text style={styles.tagChipText}>{t('ekip.statusCanceled')}</Text>
              </View>
            ) : null}
            {group.premium_only && (
              <LinearGradient
                colors={['#eab308', '#f59e0b']}
                style={[styles.tagChip, { borderColor: 'transparent', flexDirection: isRTL ? 'row-reverse' : 'row' }]}
              >
                <CrownIcon size={11} color="#ffffff" strokeWidth={2.4} style={{ marginRight: isRTL ? 0 : 3, marginLeft: isRTL ? 3 : 0 }} />
                <Text style={styles.tagChipText}>{t('ekip.premium')}</Text>
              </LinearGradient>
            )}
          </View>

          {/* Status badge */}
          {(isOwner || myRequest) && (
            <View>
              {isOwner ? (
                <GlassBadgeIcon icon="Crown" label={t('activity.owner')} color="amber" solid />
              ) : myRequest ? (
                <GlassBadgeIcon
                  icon={myRequest.status === 'accepted' ? 'CheckCircle2' : 'Clock'}
                  label={myRequest.status === 'accepted' ? t('activity.joinedBadge') : t('activity.pendingBadge')}
                  color={myRequest.status === 'accepted' ? 'green' : 'blue'}
                  solid
                />
              ) : null}
            </View>
          )}
        </View>

        {/* Date pill */}
        <View style={[styles.datePill, isRTL ? styles.datePillRTL : styles.datePillLTR]}>
          <CalendarIcon size={12} color="#ffffff" strokeWidth={2.2} style={{ marginRight: isRTL ? 0 : 4, marginLeft: isRTL ? 4 : 0 }} />
          <Text style={styles.datePillText}>
            {dateStr} · {timeStr}
          </Text>
        </View>
      </View>

      <EkipCardBody group={group} isRTL={isRTL} />
      {group.premium_only ? (
        <PremiumGoldBorder radius={24} />
      ) : variant === 'featured' ? (
        <FeaturedRgbBorder />
      ) : null}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    overflow: 'hidden',
  },
  premiumCard: {
    borderColor: '#d4af37',
  },
  premiumCompactCard: {
    borderColor: '#d4af37',
  },
  coverWrapper: {
    position: 'relative',
    height: 160,
    width: '100%',
    overflow: 'hidden',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  coverGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  topBadgesRow: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  chipsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  canceledTagChip: {
    backgroundColor: 'rgba(239, 68, 68, 0.72)',
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  tagChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#ffffff',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  datePill: {
    position: 'absolute',
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  datePillLTR: {
    left: 12,
  },
  datePillRTL: {
    right: 12,
    flexDirection: 'row-reverse',
  },
  datePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#ffffff',
  },
  cardBody: {
    padding: 14,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 4,
  },
  cardDesc: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  tagItem: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  tagItemText: {
    fontSize: 11,
    fontWeight: '500',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
  },
  ownerName: {
    fontSize: 12,
    fontWeight: '600',
  },
  ownerJob: {
    fontSize: 10,
    marginTop: 1,
  },
  metaText: {
    fontSize: 11,
    fontWeight: '500',
  },
  compactCard: {
    padding: 10,
    borderRadius: 18,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  compactImage: {
    width: 54,
    height: 54,
    borderRadius: 14,
  },
  compactType: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  compactTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  compactSub: {
    fontSize: 11,
  },
});

export const EkipCard = React.memo(EkipCardComponent);
