/**
 * Ruvo's own slider, written in plain React Native (no native module).
 *
 * Why: @react-native-community/slider 5.x supports only the New Architecture. Its old-architecture
 * view manager (with the shadow node that measured the native SeekBar's height) was removed in
 * 5.0.0, and this app runs the old architecture (newArchEnabled=false, needed by other native
 * modules). So on Android the native slider got laid out 0 dp tall and could not be touched.
 *
 * This one: drag anywhere on the bar, tap to jump, a tall touch area (touchHeight), and the
 * finger owns the thumb while dragging (the `value` prop is ignored until release, so progress
 * updates can't snap it back). Same callback names as the community slider.
 */
import React, { useRef, useState } from 'react';
import { View, StyleProp, ViewStyle, GestureResponderEvent, LayoutChangeEvent, AccessibilityActionEvent } from 'react-native';
import { clamp, fractionOf, valueFromX } from '../player/seek';

export type JsSliderProps = {
  value?: number;
  minimumValue?: number;
  maximumValue?: number;
  step?: number;
  disabled?: boolean;
  onValueChange?: (v: number) => void;
  onSlidingStart?: (v: number) => void;
  onSlidingComplete?: (v: number) => void;
  minimumTrackTintColor?: string;
  maximumTrackTintColor?: string;
  thumbTintColor?: string;
  style?: StyleProp<ViewStyle>;
  /** Height of the visible bar. */
  trackHeight?: number;
  /** Bar height while the finger is down (defaults to trackHeight). */
  activeTrackHeight?: number;
  /** Thumb diameter; 0 hides it. */
  thumbSize?: number;
  /** Height of the touchable area. */
  touchHeight?: number;
  /** Where the bar sits inside the touch area. */
  trackAlign?: 'center' | 'bottom';
  testID?: string;
  accessibilityLabel?: string;
};

export default function JsSlider(props: JsSliderProps) {
  const {
    value = 0,
    minimumValue = 0,
    maximumValue = 1,
    step = 0,
    disabled = false,
    minimumTrackTintColor = '#ffffff',
    maximumTrackTintColor = '#ffffff44',
    thumbTintColor = '#ffffff',
    style,
    trackHeight = 4,
    activeTrackHeight,
    thumbSize = 16,
    touchHeight = 44,
    trackAlign = 'center',
    testID,
    accessibilityLabel,
  } = props;
  const [size, setSize] = useState({ w: 0, h: touchHeight });
  const [drag, setDrag] = useState<number | null>(null);
  const g = useRef({ startPageX: 0, startX: 0, last: 0, active: false });
  // always call the latest callbacks / ranges from the gesture handlers
  const live = useRef(props);
  live.current = props;

  const pad = thumbSize / 2; // keep the thumb inside the view at both ends
  const usable = Math.max(0, size.w - 2 * pad);
  const enabled = !disabled && maximumValue > minimumValue;

  const toValue = (x: number) => {
    const p = live.current;
    return valueFromX(x - pad, usable, p.minimumValue ?? 0, p.maximumValue ?? 1, p.step ?? 0);
  };

  const begin = (e: GestureResponderEvent) => {
    const { locationX, pageX } = e.nativeEvent;
    g.current = { startPageX: pageX, startX: locationX, last: NaN, active: true };
    const v = toValue(locationX);
    g.current.last = v;
    setDrag(v);
    live.current.onSlidingStart?.(v);
    live.current.onValueChange?.(v);
  };
  const move = (e: GestureResponderEvent) => {
    if (!g.current.active) return;
    // measure from where the finger went down: pageX is stable even if the touch target changes
    const x = g.current.startX + (e.nativeEvent.pageX - g.current.startPageX);
    const v = toValue(x);
    if (v === g.current.last) return;
    g.current.last = v;
    setDrag(v);
    live.current.onValueChange?.(v);
  };
  const end = () => {
    if (!g.current.active) return;
    g.current.active = false;
    const v = g.current.last;
    setDrag(null);
    live.current.onSlidingComplete?.(v);
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: width, h: height });
  };

  const shown = drag ?? clamp(value, minimumValue, maximumValue);
  const frac = fractionOf(shown, minimumValue, maximumValue);
  const barH = drag !== null && activeTrackHeight ? activeTrackHeight : trackHeight;
  const thumbD = drag !== null && thumbSize > 0 ? thumbSize + 4 : thumbSize;
  const barTop = trackAlign === 'bottom' ? size.h - barH : (size.h - barH) / 2;

  const range = maximumValue - minimumValue;
  const nudge = step > 0 ? step : range / 20;
  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    if (!enabled) return;
    const dir = e.nativeEvent.actionName === 'increment' ? 1 : e.nativeEvent.actionName === 'decrement' ? -1 : 0;
    if (!dir) return;
    const v = clamp(clamp(value, minimumValue, maximumValue) + dir * nudge, minimumValue, maximumValue);
    live.current.onValueChange?.(v);
    live.current.onSlidingComplete?.(v);
  };

  return (
    <View
      testID={testID}
      style={[{ height: touchHeight, opacity: disabled ? 0.5 : 1 }, style]}
      onLayout={onLayout}
      onStartShouldSetResponder={() => enabled}
      onMoveShouldSetResponder={() => enabled}
      onResponderTerminationRequest={() => false}
      onResponderGrant={begin}
      onResponderMove={move}
      onResponderRelease={end}
      onResponderTerminate={end}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !enabled }}
      accessibilityValue={{ min: Math.round(minimumValue), max: Math.round(maximumValue), now: Math.round(shown) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAccessibilityAction}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: pad,
          right: pad,
          top: barTop,
          height: barH,
          borderRadius: barH / 2,
          backgroundColor: maximumTrackTintColor,
          overflow: 'hidden',
        }}
      >
        <View style={{ width: `${frac * 100}%`, height: '100%', backgroundColor: minimumTrackTintColor }} />
      </View>
      {thumbD > 0 && size.w > 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: pad + frac * usable - thumbD / 2,
            top: barTop + barH / 2 - thumbD / 2,
            width: thumbD,
            height: thumbD,
            borderRadius: thumbD / 2,
            backgroundColor: thumbTintColor,
            elevation: 2,
          }}
        />
      ) : null}
    </View>
  );
}
