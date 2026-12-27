import { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View, type ViewStyle } from 'react-native';
import { clampPan, clampScale, sliderPage, swipe } from './gestures';
import { theme } from '../../ui/theme';

export type Zoom = { scale: number; x: number; y: number };
export const noZoom: Zoom = { scale: 1, x: 0, y: 0 };

/** Pinch to zoom, drag while zoomed, swipe to turn. Turned off while drawing. */
export function ZoomView({ zoom, onZoom, onTurn, enabled, style, children }: { zoom: Zoom; onZoom: (z: Zoom) => void; onTurn: (step: -1 | 1) => void; enabled: boolean; style?: ViewStyle; children: React.ReactNode }) {
  const size = useRef({ width: 0, height: 0 });
  const latest = useRef({ zoom, onZoom, onTurn, enabled }); latest.current = { zoom, onZoom, onTurn, enabled };
  const start = useRef({ distance: 0, zoom: noZoom, dx: 0, dy: 0, pinched: false });
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => latest.current.enabled,
    onMoveShouldSetPanResponder: () => latest.current.enabled,
    onPanResponderGrant: () => { start.current = { distance: 0, zoom: latest.current.zoom, dx: 0, dy: 0, pinched: false }; },
    onPanResponderMove: (event, g) => {
      const s = start.current; const touches = event.nativeEvent.touches;
      if (touches.length >= 2) {
        const distance = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        if (!s.distance) { s.distance = distance; s.zoom = latest.current.zoom; s.pinched = true; return; }
        const scale = clampScale(s.zoom.scale * distance / s.distance);
        latest.current.onZoom({ scale, x: clampPan(s.zoom.x, scale, size.current.width), y: clampPan(s.zoom.y, scale, size.current.height) });
      } else {
        // After a pinch, one finger lifts first: restart the drag from here.
        if (s.distance) { s.distance = 0; s.zoom = latest.current.zoom; s.dx = g.dx; s.dy = g.dy; }
        const { scale } = s.zoom;
        if (scale > 1) latest.current.onZoom({ scale, x: clampPan(s.zoom.x + g.dx - s.dx, scale, size.current.width), y: clampPan(s.zoom.y + g.dy - s.dy, scale, size.current.height) });
      }
    },
    onPanResponderRelease: (_, g) => {
      if (start.current.pinched) return;
      const step = swipe(g.dx, g.dy, latest.current.zoom.scale);
      if (step) latest.current.onTurn(step);
    },
  }), []);
  return <View {...pan.panHandlers} onLayout={(e) => { size.current = e.nativeEvent.layout; }} style={[{ overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, style]}>
    <View style={{ transform: [{ translateX: zoom.x }, { translateY: zoom.y }, { scale: zoom.scale }] }}>{children}</View>
  </View>;
}

export function PageSlider({ page, count, onSelect, color }: { page: number; count: number; onSelect: (page: number) => void; color: string }) {
  const width = useRef(0); const origin = useRef(0); const [drag, setDrag] = useState<number | null>(null);
  const latest = useRef({ count, onSelect }); latest.current = { count, onSelect };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { origin.current = e.nativeEvent.locationX; setDrag(sliderPage(origin.current, width.current, latest.current.count)); },
    onPanResponderMove: (_, g) => setDrag(sliderPage(origin.current + g.dx, width.current, latest.current.count)),
    onPanResponderRelease: (_, g) => { setDrag(null); latest.current.onSelect(sliderPage(origin.current + g.dx, width.current, latest.current.count)); },
    onPanResponderTerminate: () => setDrag(null),
  }), []);
  const shown = drag ?? page; const part = count > 1 ? (shown - 1) / (count - 1) : 0;
  return <View style={{ paddingHorizontal: 20 }}>
    <Text style={{ color, textAlign: 'center' }}>{shown} / {count}</Text>
    <View {...pan.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel="Page" accessibilityValue={{ min: 1, max: count, now: shown }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onSelect(Math.min(count, Math.max(1, page + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
      onLayout={(e) => { width.current = e.nativeEvent.layout.width; }} style={{ height: 44, justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ height: 4, backgroundColor: theme.colors.line }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: `${part * 100}%`, marginLeft: -10, width: 20, height: 20, borderRadius: 10, backgroundColor: theme.colors.wine }} />
    </View>
  </View>;
}
