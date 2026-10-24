import React from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, gradient } from '../theme';

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return <View style={[{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }, style]}>{children}</View>;
}

export function Title({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.titleRow}>
      <Text style={[styles.title, { color: t.text }]}>{children}</Text>
      {right}
    </View>
  );
}

export function SectionHeader({ children, onMore }: { children: React.ReactNode; onMore?: () => void }) {
  const t = useTheme();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.section, { color: t.text }]}>{children}</Text>
      {onMore && (
        <Pressable hitSlop={8} onPress={onMore}>
          <Text style={{ color: t.accent2, fontWeight: '600' }}>See all</Text>
        </Pressable>
      )}
    </View>
  );
}

export function GradientButton({ label, icon, onPress, style, small }: { label: string; icon?: any; onPress: () => void; style?: ViewStyle; small?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1, borderRadius: 999, overflow: 'hidden' }, style]}>
      <LinearGradient colors={gradient as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.gbtn, small && { paddingVertical: 9, paddingHorizontal: 16 }]}>
        {icon && <Ionicons name={icon} size={small ? 16 : 19} color="#fff" style={{ marginRight: 8 }} />}
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: small ? 14 : 16 }}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

export function OutlineButton({ label, icon, onPress, style }: { label: string; icon?: any; onPress: () => void; style?: ViewStyle }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.obtn, { borderColor: t.border, backgroundColor: t.card, opacity: pressed ? 0.8 : 1 }, style]}>
      {icon && <Ionicons name={icon} size={18} color={t.text} style={{ marginRight: 8 }} />}
      <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function SearchBox({ value, onChangeText, placeholder, onSubmit, autoFocus }: { value: string; onChangeText: (s: string) => void; placeholder: string; onSubmit?: () => void; autoFocus?: boolean }) {
  const t = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: t.card, borderColor: t.border }]}>
      <Ionicons name="search" size={18} color={t.sub} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.faint}
        style={[styles.searchInput, { color: t.text }]}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        autoFocus={autoFocus}
        autoCorrect={false}
      />
      {!!value && (
        <Pressable hitSlop={8} onPress={() => onChangeText('')}>
          <Ionicons name="close-circle" size={18} color={t.sub} />
        </Pressable>
      )}
    </View>
  );
}

export function Chips<T extends string>({ items, value, onChange }: { items: { key: T; label: string }[]; value: T; onChange: (k: T) => void }) {
  const t = useTheme();
  return (
    <View style={styles.chips}>
      {items.map((i) => {
        const on = i.key === value;
        return (
          <Pressable key={i.key} onPress={() => onChange(i.key)} style={[styles.chip, { backgroundColor: on ? t.accent : t.card, borderColor: on ? t.accent : t.border }]}>
            <Text style={{ color: on ? '#fff' : t.sub, fontWeight: '700', fontSize: 13 }}>{i.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Empty({ icon, title, body, action }: { icon: any; title: string; body?: string; action?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={46} color={t.faint} />
      <Text style={{ color: t.text, fontSize: 17, fontWeight: '700', marginTop: 12, textAlign: 'center' }}>{title}</Text>
      {body && <Text style={{ color: t.sub, marginTop: 6, textAlign: 'center', lineHeight: 20 }}>{body}</Text>}
      {action && <View style={{ marginTop: 18 }}>{action}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  title: { fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginTop: 22, marginBottom: 10 },
  section: { fontSize: 19, fontWeight: '800' },
  gbtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 13, paddingHorizontal: 22 },
  obtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1 },
  search: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, height: 44 },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 15, paddingVertical: 0 },
  chips: { flexDirection: 'row', paddingHorizontal: 16, gap: 8, marginTop: 12, marginBottom: 6, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  empty: { alignItems: 'center', padding: 36, marginTop: 30 },
});
