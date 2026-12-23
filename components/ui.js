// Shared dossier-style building blocks. Screens compose these instead of
// styling raw Views and Texts.
import React from 'react';
import {
  View, Text, Pressable, TextInput, ActivityIndicator, StyleSheet, Image, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { colors, fonts, type, radius, space } from '../theme';

export const tap = () => { Haptics.selectionAsync().catch(() => {}); };

// Full-screen wrapper with the dark background and safe-area padding.
export function Screen({ children, edges = ['top'], style }) {
  return (
    <SafeAreaView edges={edges} style={[{ flex: 1, backgroundColor: colors.bg }, style]}>
      {children}
    </SafeAreaView>
  );
}

// Text in one of the theme's styles: title, heading, subheading, body, small, caption, label, stat.
// Larger system text sizes scale up to a cap, so big settings stay readable without breaking layouts.
const SCALE_CAP = { title: 1.3, heading: 1.4, stat: 1.3, label: 1.25 };
export function Txt({ variant = 'body', color, style, children, ...rest }) {
  return (
    <Text
      style={[type[variant], color && { color }, style]}
      maxFontSizeMultiplier={SCALE_CAP[variant] || 1.6}
      accessibilityRole={variant === 'title' ? 'header' : undefined}
      {...rest}
    >{children}</Text>
  );
}

// Monospace, letter-spaced, upper-case label, e.g. "IN THE FIELD".
const asText = (c) => (Array.isArray(c) ? c.join('') : String(c ?? ''));

export function Label({ children, color, style, right }) {
  const text = <Text maxFontSizeMultiplier={1.25} style={[type.label, color && { color }, style]}>{asText(children).toUpperCase()}</Text>;
  if (!right) return text;
  return (
    <View style={styles.labelRow}>
      {text}
      {right}
    </View>
  );
}

export function LinkLabel({ children, onPress }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="link">
      <Text style={[type.label, { color: colors.accent, letterSpacing: 1 }]}>{asText(children).toUpperCase()}</Text>
    </Pressable>
  );
}

// Rubber-stamp badge: ACTIVE, LOBBY, CLOSED, HOST...
const STAMP_TONES = {
  accent: colors.accent,
  danger: colors.danger,
  success: colors.success,
  muted: colors.muted,
};
export function Stamp({ children, tone = 'accent', tilt = 0, style }) {
  const c = STAMP_TONES[tone] || tone;
  return (
    <View style={[styles.stamp, { borderColor: tone === 'muted' ? colors.borderStrong : c, transform: [{ rotate: `${tilt}deg` }] }, style]}>
      <Text maxFontSizeMultiplier={1.2} style={[styles.stampText, { color: c }]}>{asText(children).toUpperCase()}</Text>
    </View>
  );
}

// Card. variant "dashed" is used for closed cases and empty slots.
// longPressLabel names the hold action for screen readers (e.g. "Delete operation").
export function Card({ children, style, onPress, onLongPress, longPressLabel, variant = 'solid', accessibilityLabel }) {
  const base = [styles.card, variant === 'dashed' && styles.cardDashed, style];
  if (!onPress && !onLongPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      onPress={onPress ? () => { tap(); onPress(); } : undefined}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityActions={onLongPress ? [{ name: 'longpress', label: longPressLabel || 'More options' }] : undefined}
      onAccessibilityAction={onLongPress ? (e) => { if (e.nativeEvent.actionName === 'longpress') onLongPress(); } : undefined}
      style={({ pressed }) => [...base, pressed && { opacity: 0.8 }]}
    >
      {children}
    </Pressable>
  );
}

// Inset panel inside a card (timer, stats).
export function Panel({ children, style }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

// Buttons. variant: primary (amber), secondary (outlined), dashed, danger, ghost.
export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, style, small }) {
  const v = BUTTON_VARIANTS[variant];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={() => { tap(); onPress?.(); }}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      style={({ pressed }) => [
        styles.button, small && styles.buttonSmall, v.box,
        pressed && { opacity: 0.8 }, off && { opacity: 0.45 }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={v.text} /> : (
        <>
          {icon && <Ionicons name={icon} size={small ? 16 : 18} color={v.text} />}
          <Text maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit style={[styles.buttonText, small && { fontSize: 14 }, { color: v.text }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}
const BUTTON_VARIANTS = {
  primary: { box: { backgroundColor: colors.accent }, text: colors.accentText },
  secondary: { box: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, text: colors.text },
  outline: { box: { borderWidth: 1.5, borderColor: colors.accent }, text: colors.accent },
  dashed: { box: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong }, text: colors.text },
  danger: { box: { borderWidth: 1.5, borderColor: colors.danger }, text: colors.danger },
  ghost: { box: {}, text: colors.accent },
  dangerText: { box: {}, text: colors.danger },
};

// Square icon button used in headers.
export function IconButton({ icon, onPress, label, tone = 'default', size = 48 }) {
  const filled = tone === 'accent';
  return (
    <Pressable
      onPress={() => { tap(); onPress?.(); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconBtn, { width: size, height: size },
        filled && { backgroundColor: colors.accent, borderColor: colors.accent },
        pressed && { opacity: 0.75 },
      ]}
    >
      <Ionicons name={icon} size={22} color={filled ? colors.accentText : tone === 'danger' ? colors.danger : colors.text} />
    </Pressable>
  );
}

// Screen header: small mono kicker above a big title, actions on the right.
export function Header({ kicker, title, right, style }) {
  return (
    <View style={[styles.header, style]}>
      <View style={{ flex: 1, gap: 4 }}>
        {kicker ? <Label>{kicker}</Label> : null}
        <Txt variant="title" numberOfLines={1}>{title}</Txt>
      </View>
      {right ? <View style={{ flexDirection: 'row', gap: 10 }}>{right}</View> : null}
    </View>
  );
}

export function Field({ label, style, inputStyle, ...props }) {
  return (
    <View style={[{ gap: 6 }, style]}>
      {label ? <Label>{label}</Label> : null}
      <TextInput
        placeholderTextColor={colors.muted}
        selectionColor={colors.accent}
        keyboardAppearance="dark"
        style={[styles.input, inputStyle]}
        {...props}
      />
    </View>
  );
}

export function Avatar({ uri, size = 44, name }) {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.raised }} />;
  const initial = (name || '?').trim().charAt(0).toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: fonts.monoSemibold, fontSize: size * 0.4, color: colors.textDim }}>{initial}</Text>
    </View>
  );
}

export function EmptyState({ icon = 'document-text-outline', title, body, children }) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={44} color={colors.borderStrong} />
      <Txt variant="subheading" style={{ textAlign: 'center' }}>{title}</Txt>
      {body ? <Txt variant="small" style={{ textAlign: 'center' }}>{body}</Txt> : null}
      {children}
    </View>
  );
}

export function Loading() {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}><ActivityIndicator color={colors.accent} size="large" /></View>;
}

// Row above a screen's title: back/close button on the left, anything on the right.
export function TopBar({ onBack, icon = 'chevron-back', backLabel = 'Back', right, style }) {
  return (
    <View style={[styles.topBar, style]}>
      {onBack ? <IconButton icon={icon} label={backLabel} onPress={onBack} size={44} /> : <View style={{ width: 44 }} />}
      {right ?? null}
    </View>
  );
}

// Pick one of a few options: [{ value, label, icon? }]
export function Segmented({ options, value, onChange, style, accessibilityLabel }) {
  return (
    <View style={[styles.segment, style]} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <Pressable key={String(o.value)} onPress={() => { tap(); onChange(o.value); }}
            accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={o.a11y || String(o.label)}
            style={[styles.segmentItem, on && styles.segmentOn]}>
            {o.icon ? <Ionicons name={o.icon} size={16} color={on ? colors.accentText : colors.muted} /> : null}
            <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit style={[styles.segmentText, on && { color: colors.accentText }]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// A setting with a title, an explanation and an on/off switch.
export function ToggleRow({ title, body, value, onValueChange }) {
  return (
    <Pressable onPress={() => { tap(); onValueChange(!value); }} style={styles.toggleRow} accessibilityRole="switch" accessibilityState={{ checked: value }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="subheading" style={{ fontSize: 16 }}>{title}</Txt>
        {body ? <Txt variant="small">{body}</Txt> : null}
      </View>
      <Switch value={value} onValueChange={(v) => { tap(); onValueChange(v); }}
        trackColor={{ false: colors.raised, true: colors.accent }} thumbColor={value ? colors.bg : colors.muted} ios_backgroundColor={colors.raised} />
    </Pressable>
  );
}

// Small key/value tile used for rules and stats.
export function Fact({ label, value, valueColor, style }) {
  return (
    <View style={[styles.fact, style]}>
      <Txt variant="caption">{label}</Txt>
      <Text style={[styles.factValue, valueColor && { color: valueColor }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.sm },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 4, gap: 4 },
  segmentItem: { flex: 1, height: 40, borderRadius: 9, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segmentOn: { backgroundColor: colors.accent },
  segmentText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14 },
  fact: { flex: 1, backgroundColor: '#16171A', borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  factValue: { fontFamily: fonts.monoSemibold, fontSize: 16, color: colors.text },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stamp: { borderWidth: 1.5, borderRadius: radius.sm, paddingHorizontal: 7, paddingVertical: 3, alignSelf: 'flex-start' },
  stampText: { fontFamily: fonts.monoSemibold, fontSize: 11, letterSpacing: 2 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, padding: 18, gap: 14 },
  cardDashed: { backgroundColor: 'transparent', borderStyle: 'dashed' },
  panel: { backgroundColor: colors.surfaceSunk, borderRadius: radius.md, padding: 12, gap: 4 },
  button: { height: 52, borderRadius: radius.md, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonSmall: { height: 40, borderRadius: 10, paddingHorizontal: 14 },
  buttonText: { fontFamily: fonts.bold, fontSize: 16 },
  iconBtn: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.sm, gap: 12 },
  input: { height: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontFamily: fonts.regular, fontSize: 16, paddingHorizontal: 16 },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 40, paddingHorizontal: 30 },
});
