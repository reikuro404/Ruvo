import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { create } from 'zustand';
import { useTheme } from '../theme';

type P = { visible: boolean; title: string; value: string; ok: string; onOk?: (v: string) => void };
const usePrompt = create<P>(() => ({ visible: false, title: '', value: '', ok: 'Save' }));

/** Cross-platform text prompt (Alert.prompt is iOS-only). */
export function prompt(title: string, initial: string, onOk: (v: string) => void, ok = 'Save') {
  usePrompt.setState({ visible: true, title, value: initial, onOk, ok });
}

export default function PromptHost() {
  const t = useTheme();
  const { visible, title, value, ok, onOk } = usePrompt();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value, visible]);
  const close = () => usePrompt.setState({ visible: false });
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={[styles.box, { backgroundColor: t.card, borderColor: t.border }]}>
          <Text style={[styles.title, { color: t.text }]}>{title}</Text>
          <TextInput
            autoFocus
            value={text}
            onChangeText={setText}
            placeholder="Name"
            placeholderTextColor={t.faint}
            style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surface }]}
            onSubmitEditing={() => {
              close();
              onOk?.(text);
            }}
          />
          <View style={styles.row}>
            <Pressable onPress={close} style={styles.btn}>
              <Text style={{ color: t.sub, fontSize: 15, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                close();
                onOk?.(text);
              }}
              style={styles.btn}
            >
              <Text style={{ color: t.accent2, fontSize: 15, fontWeight: '700' }}>{ok}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'center', padding: 28 },
  box: { borderRadius: 18, padding: 20, borderWidth: 1 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 14 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 16, gap: 8 },
  btn: { paddingHorizontal: 14, paddingVertical: 8 },
});
