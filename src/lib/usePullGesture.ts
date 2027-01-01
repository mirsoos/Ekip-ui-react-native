import { useMemo, useRef } from 'react';
import { Platform, type GestureResponderEvent } from 'react-native';
import { Gesture, PointerType } from 'react-native-gesture-handler';
import { useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { animationDurations } from './animations';
import { spacing } from './theme/spacing';
import { pullThreshold } from './usePullToRefresh';

const web = Platform.OS === 'web';
const slop = spacing.sm;

function signalReady() {
  void Haptics.selectionAsync().catch(() => undefined);
}

export function usePullGesture(
  offset: SharedValue<number>,
  enabled: boolean,
  onRefresh: () => Promise<void>,
) {
  const distance = useSharedValue(0);
  const signaled = useSharedValue(false);
  const origin = useRef<{ x: number; y: number } | null>(null);

  const gestures = useMemo(() => {
    const update = (dy: number) => {
      'worklet';
      const pull = Math.min(pullThreshold * 1.5, Math.max(0, dy - slop) * 0.65);
      distance.set(pull);
      if (pull >= pullThreshold && !signaled.get()) {
        signaled.set(true);
        scheduleOnRN(signalReady);
      }
    };
    const finish = (released: boolean) => {
      'worklet';
      const trigger = released && distance.get() >= pullThreshold;
      signaled.set(false);
      distance.set(withTiming(0, { duration: animationDurations.toastFade }));
      if (trigger) scheduleOnRN(onRefresh);
    };

    const scroll = Gesture.Native();
    const pan = Gesture.Pan()
      .enabled(enabled)
      .maxPointers(1)
      .activeOffsetY(slop)
      .failOffsetY(-slop)
      .failOffsetX([-slop * 2, slop * 2])
      .onTouchesDown((event, manager) => {
        'worklet';
        if (offset.get() > 1 || (web && event.pointerType === PointerType.TOUCH)) {
          manager.fail();
        }
      })
      .onUpdate(event => {
        'worklet';
        update(event.translationY);
      })
      .onFinalize((event, success) => {
        'worklet';
        if (web && event.pointerType === PointerType.TOUCH) return;
        finish(success);
      });
    if (!web) pan.simultaneousWithExternalGesture(scroll);

    // Browsers can cancel pointer events as soon as native scrolling starts.
    // Keep touch scrolling enabled and feed touch deltas into the same motion.
    const touchHandlers = web ? {
      onTouchStart: ({ nativeEvent: e }: GestureResponderEvent) => {
        if (origin.current) finish(false);
        const touch = e.touches[0];
        origin.current = enabled && offset.get() <= 1 && e.touches.length === 1
          ? { x: touch.pageX, y: touch.pageY } : null;
      },
      onTouchMove: ({ nativeEvent: e }: GestureResponderEvent) => {
        const start = origin.current;
        if (!start) return;
        const touch = e.touches[0];
        const dy = touch.pageY - start.y;
        const dx = Math.abs(touch.pageX - start.x);
        if (!enabled || dy < -slop || (dx > slop * 2 && dx > dy)) {
          origin.current = null;
          finish(false);
          return;
        }
        update(dy);
      },
      onTouchEnd: () => {
        if (origin.current) finish(enabled);
        origin.current = null;
      },
      onTouchCancel: () => {
        origin.current = null;
        finish(false);
      },
    } : {};
    return { pan, scroll, touchHandlers };
  }, [distance, enabled, offset, onRefresh, signaled]);

  return { distance, ...gestures };
}
