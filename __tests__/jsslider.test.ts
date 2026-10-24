import React from 'react';
// @ts-ignore
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import JsSlider from '../src/components/JsSlider';

// Drives the slider the way React Native's responder system does on a phone:
// layout, then grant (finger down), moves, release.
function setup(extra: Record<string, unknown> = {}) {
  const onValueChange = jest.fn();
  const onSlidingStart = jest.fn();
  const onSlidingComplete = jest.fn();
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      React.createElement(JsSlider, {
        testID: 'bar',
        minimumValue: 0,
        maximumValue: 200,
        value: 50,
        thumbSize: 20,
        onValueChange,
        onSlidingStart,
        onSlidingComplete,
        ...extra,
      })
    );
  });
  const bar = () => r.root.find((n: any) => n.props.testID === 'bar' && typeof n.props.onResponderGrant === 'function');
  act(() => bar().props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 220, height: 44 } } }));
  const ev = (locationX: number, pageX: number) => ({ nativeEvent: { locationX, pageX } });
  return { r, bar, ev, onValueChange, onSlidingStart, onSlidingComplete };
}

test('claims the touch so a drag is never lost to a parent', () => {
  const { bar } = setup();
  expect(bar().props.onStartShouldSetResponder()).toBe(true);
  expect(bar().props.onMoveShouldSetResponder()).toBe(true);
  expect(bar().props.onResponderTerminationRequest()).toBe(false);
});

test('tap to seek: a tap at the middle seeks to the middle', () => {
  const { bar, ev, onSlidingComplete, onSlidingStart } = setup();
  // usable track is 220 - 2*10 = 200 px wide, starting 10 px in
  act(() => bar().props.onResponderGrant(ev(110, 1110)));
  act(() => bar().props.onResponderRelease(ev(110, 1110)));
  expect(onSlidingStart).toHaveBeenCalledWith(100);
  expect(onSlidingComplete).toHaveBeenCalledTimes(1);
  expect(onSlidingComplete).toHaveBeenCalledWith(100);
});

test('drag: follows the finger and reports the release point', () => {
  const { bar, ev, onValueChange, onSlidingComplete } = setup();
  act(() => bar().props.onResponderGrant(ev(30, 1030)));
  act(() => bar().props.onResponderMove(ev(0, 1090))); // locationX is ignored on moves; pageX moved 60px
  act(() => bar().props.onResponderMove(ev(0, 1150)));
  act(() => bar().props.onResponderRelease(ev(0, 1150)));
  expect(onValueChange.mock.calls.map((c) => c[0])).toEqual([20, 80, 140]);
  expect(onSlidingComplete).toHaveBeenCalledWith(140);
});

test('dragging past either end clamps', () => {
  const { bar, ev, onSlidingComplete } = setup();
  act(() => bar().props.onResponderGrant(ev(100, 1100)));
  act(() => bar().props.onResponderMove(ev(0, 2000)));
  act(() => bar().props.onResponderRelease(ev(0, 2000)));
  expect(onSlidingComplete).toHaveBeenLastCalledWith(200);
  act(() => bar().props.onResponderGrant(ev(100, 1100)));
  act(() => bar().props.onResponderMove(ev(0, 0)));
  act(() => bar().props.onResponderTerminate(ev(0, 0)));
  expect(onSlidingComplete).toHaveBeenLastCalledWith(0);
});

test('progress updates while dragging do not move the thumb back', () => {
  const { r, bar, ev } = setup();
  const thumbLeft = () => {
    const nodes = r.root.findAll((n: any) => n.type === 'View' && n.props.style && n.props.style.borderRadius !== undefined && n.props.style.left !== undefined && n.props.style.width === n.props.style.height);
    return nodes[nodes.length - 1].props.style.left;
  };
  act(() => bar().props.onResponderGrant(ev(160, 1160))); // 150 s
  const during = thumbLeft();
  act(() => r.update(React.createElement(JsSlider, { testID: 'bar', minimumValue: 0, maximumValue: 200, value: 51, thumbSize: 20 })));
  expect(thumbLeft()).toBe(during);
});

test('disabled (unknown duration) does not take the touch', () => {
  const { bar } = setup({ disabled: true });
  expect(bar().props.onStartShouldSetResponder()).toBe(false);
});

test('step snapping (equalizer bands)', () => {
  const { bar, ev, onSlidingComplete } = setup({ minimumValue: -1500, maximumValue: 1500, step: 50, value: 0 });
  act(() => bar().props.onResponderGrant(ev(113, 1113))); // 103/200 of 3000 = 45 -> 50
  act(() => bar().props.onResponderRelease(ev(113, 1113)));
  expect(onSlidingComplete).toHaveBeenCalledWith(50);
});
