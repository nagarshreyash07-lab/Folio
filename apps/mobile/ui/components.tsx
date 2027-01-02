import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from './theme';
const c = theme.colors;
export function Screen({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingBottom: Math.max(20, insets.bottom) }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">{children}</ScrollView>;
}
export function Heading({ children }: { children: React.ReactNode }) { return <View style={s.title}><Text accessibilityRole="header" style={s.heading}>{children}</Text><View style={s.pixels}><View style={s.pixelLong} /><View style={s.pixel} /><View style={s.pixel} /></View></View>; }
export function Copy({ children }: { children: React.ReactNode }) { return <Text style={s.copy}>{children}</Text>; }
export function Field(props: TextInputProps & { label: string }) {
  const { label, ...input } = props;
  return <View style={s.field}><Text style={s.label}>{label}</Text><TextInput {...input} accessibilityLabel={label} style={[s.input, input.style]} placeholderTextColor={c.muted} /></View>;
}
export function Action({ title, onPress, disabled, secondary }: { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.button, secondary && s.secondary, disabled && { opacity: 0.55 }, pressed && s.pressed]}><Text style={[s.buttonText, secondary && { color: c.wine }]}>{title}</Text></Pressable>;
}
export function Notice({ children, error = false }: { children: React.ReactNode; error?: boolean }) { return <Text accessibilityRole="alert" style={[s.notice, { color: error ? c.danger : c.success, borderColor: error ? c.danger : c.success }]}>{children}</Text>; }
export function Loading() { return <View style={s.loading}><ActivityIndicator color={c.wine} accessibilityLabel="Loading" /></View>; }
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.paper }, content: { padding: 20, gap: 16, flexGrow: 1, width: '100%', maxWidth: 840, alignSelf: 'center' },
  title: { gap: 6 }, pixels: { flexDirection: 'row', gap: 4 }, pixelLong: { width: 24, height: 4, backgroundColor: c.wine }, pixel: { width: 4, height: 4, backgroundColor: c.wine },
  notice: { fontSize: 15, borderLeftWidth: 4, paddingLeft: 10, paddingVertical: 6 }, pressed: { transform: [{ translateY: 2 }], opacity: 0.85 },
  heading: { fontSize: 26, fontWeight: '700', color: c.ink }, copy: { fontSize: 16, color: c.muted, lineHeight: 24 },
  field: { gap: 6 }, label: { fontWeight: '600', color: c.ink, fontSize: 15 },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 4, backgroundColor: c.surface, color: c.ink, paddingHorizontal: 12, fontSize: 16 },
  button: { minHeight: 48, backgroundColor: c.wine, padding: 12, justifyContent: 'center', alignItems: 'center', borderRadius: 4 },
  secondary: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.wine }, buttonText: { color: c.white, fontWeight: '700', fontSize: 16 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.paper },
});
