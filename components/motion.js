// Small, purposeful animations. Every one of them is skipped when the phone's
// Reduce Motion setting is on: the element simply appears in its final state.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

export function useReducedMotion() {
    const [reduced, setReduced] = useState(false);
    useEffect(() => {
        let alive = true;
        AccessibilityInfo.isReduceMotionEnabled().then(v => { if (alive) setReduced(!!v); }).catch(() => {});
        const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', v => setReduced(!!v));
        return () => { alive = false; sub?.remove?.(); };
    }, []);
    return reduced;
}

// A rubber stamp landing: drops in big and settles. Use around a Stamp.
export function StampIn({ children, delay = 0, play = true, style }) {
    const reduced = useReducedMotion();
    const v = useRef(new Animated.Value(play ? 0 : 1)).current;
    useEffect(() => {
        if (!play) return;
        if (reduced) { v.setValue(1); return; }
        v.setValue(0);
        Animated.sequence([
            Animated.delay(delay),
            Animated.spring(v, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }),
        ]).start();
    }, [play, reduced]);
    const scale = v.interpolate({ inputRange: [0, 1], outputRange: [1.9, 1] });
    const opacity = v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] });
    return <Animated.View style={[{ opacity, transform: [{ scale }] }, style]}>{children}</Animated.View>;
}

// Grows from the bottom up to its full height (podium blocks).
export function RiseIn({ children, height, delay = 0, style }) {
    const reduced = useReducedMotion();
    const h = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        if (reduced) { h.setValue(height); return; }
        Animated.timing(h, { toValue: height, duration: 520, delay, easing: Easing.out(Easing.back(1.4)), useNativeDriver: false }).start();
    }, [reduced, height]);
    return <Animated.View style={[style, { height: h, overflow: 'hidden' }]}>{children}</Animated.View>;
}

// Gentle fade and lift for content arriving on screen.
export function FadeUp({ children, delay = 0, style }) {
    const reduced = useReducedMotion();
    const v = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        if (reduced) { v.setValue(1); return; }
        Animated.timing(v, { toValue: 1, duration: 280, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }, [reduced]);
    const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
    return <Animated.View style={[{ opacity: v, transform: [{ translateY }] }, style]}>{children}</Animated.View>;
}
