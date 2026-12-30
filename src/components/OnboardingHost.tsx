import React from 'react';
import { Modal, View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { create } from 'zustand';
import { useTheme } from '../theme';
import { useSettings } from '../store/settings';
import { navigate } from '../navigation';

type TutorialStep = {
  tab: string;
  icon: any;
  title: string;
  body: string;
  alignTabIndex: number; // 0..4 for bottom tab highlight indicator
};

const STEPS: TutorialStep[] = [
  {
    tab: 'Home',
    icon: 'shuffle',
    title: 'True Shuffle — Zero Repeats',
    body: 'Every song in your library plays once in a cryptographically random order before any song repeats. Tap "Shuffle all" on Home to start.',
    alignTabIndex: 0,
  },
  {
    tab: 'Library',
    icon: 'library',
    title: 'Your Offline Library',
    body: 'Browse Songs, Albums, Artists, and Folders. Long-press any track to multi-select, queue, or add to playlists.',
    alignTabIndex: 1,
  },
  {
    tab: 'Playlists',
    icon: 'albums',
    title: 'Playlists & Smart Lists',
    body: 'Create custom playlists, import/export .M3U files, and access Favourites, Recently Played, and Most Played.',
    alignTabIndex: 2,
  },
  {
    tab: 'Download',
    icon: 'cloud-download',
    title: 'Live Search, Preview & Artist Catalog',
    body: 'Search songs or switch to Artist Catalog. Tap any result to live-preview online, or select multiple songs to download (up to 4 at once) directly into a playlist.',
    alignTabIndex: 3,
  },
  {
    tab: 'Settings',
    icon: 'sparkles',
    title: 'Lyrics, EQ, Sleep Timer & Themes',
    body: 'Open Now Playing for synced lyrics (with English-letter Romanization for Hindi, Urdu & Punjabi), 5-band Equalizer, Crossfade, and AMOLED mode.',
    alignTabIndex: 4,
  },
];

type UiGuideState = {
  tutorialOpen: boolean;
  step: number;
  termsViewerOpen: boolean;
};

const useGuideUi = create<UiGuideState>(() => ({
  tutorialOpen: false,
  step: 0,
  termsViewerOpen: false,
}));

export function startTutorial() {
  useGuideUi.setState({ tutorialOpen: true, step: 0 });
  navigate(STEPS[0].tab as any);
}

export function openTermsViewer() {
  useGuideUi.setState({ termsViewerOpen: true });
}

export default function OnboardingHost() {
  const t = useTheme();
  const termsAccepted = useSettings((s) => s.termsAccepted);
  const tutorialDone = useSettings((s) => s.tutorialDone);
  const loaded = useSettings((s) => s.loaded);
  const setSettings = useSettings((s) => s.set);

  const { tutorialOpen, step, termsViewerOpen } = useGuideUi();

  if (!loaded) return null;

  const showTerms = !termsAccepted || termsViewerOpen;
  const showTutorial = termsAccepted && !termsViewerOpen && (!tutorialDone || tutorialOpen);
  const cur = STEPS[Math.min(step, STEPS.length - 1)];

  const finishTutorial = () => {
    setSettings({ tutorialDone: true });
    useGuideUi.setState({ tutorialOpen: false, step: 0 });
  };

  const goStep = (next: number) => {
    if (next < 0) return;
    if (next >= STEPS.length) {
      finishTutorial();
      return;
    }
    useGuideUi.setState({ step: next });
    navigate(STEPS[next].tab as any);
  };

  return (
    <>
      {/* Terms & Conditions + Privacy Gate */}
      <Modal visible={showTerms} transparent animationType="fade" onRequestClose={() => termsAccepted && useGuideUi.setState({ termsViewerOpen: false })}>
        <View style={styles.backdrop}>
          <View style={[styles.termsCard, { backgroundColor: t.card, borderColor: t.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
              <Ionicons name="shield-checkmark" size={24} color={t.accent2} />
              <Text style={{ color: t.text, fontSize: 19, fontWeight: '800', marginLeft: 10 }}>
                Terms, Privacy & Disclaimer
              </Text>
            </View>
            <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator>
              <Text style={[styles.h, { color: t.text }]}>1. Personal & Non-Commercial Use</Text>
              <Text style={[styles.p, { color: t.sub }]}>
                Ruvo is a free, ad-free personal media player. You are solely responsible for ensuring that any audio files you download, import, or play comply with your local copyright laws and the terms of the source platforms.
              </Text>

              <Text style={[styles.h, { color: t.text }]}>2. Zero Ads, Zero Tracking</Text>
              <Text style={[styles.p, { color: t.sub }]}>
                Ruvo contains no advertisements, no analytics SDKs, and no user tracking. Your library, playlists, and listening stats stay 100% on your device.
              </Text>

              <Text style={[styles.h, { color: t.text }]}>3. Third-Party Services</Text>
              <Text style={[styles.p, { color: t.sub }]}>
                When you search, preview, download, or fetch lyrics, your device connects directly to public APIs (such as YouTube or lrclib.net) or your own self-hosted server. Ruvo does not host or distribute copyrighted media.
              </Text>

              <Text style={[styles.h, { color: t.text }]}>4. No Warranty</Text>
              <Text style={[styles.p, { color: t.sub }]}>
                This software is provided "as is" without warranty of any kind. Made by Reikuro404.
              </Text>
            </ScrollView>

            <View style={{ marginTop: 16, flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              {termsAccepted ? (
                <Pressable
                  onPress={() => useGuideUi.setState({ termsViewerOpen: false })}
                  style={[styles.primaryBtn, { backgroundColor: t.accent }]}
                >
                  <Text style={styles.primaryBtnText}>Close</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    setSettings({ termsAccepted: true });
                    if (!tutorialDone) startTutorial();
                  }}
                  style={[styles.primaryBtn, { backgroundColor: t.accent }]}
                >
                  <Text style={styles.primaryBtnText}>I Agree & Continue</Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </Modal>

      {/* Driver.js-style Interactive Walkthrough */}
      <Modal visible={showTutorial} transparent animationType="fade" onRequestClose={finishTutorial}>
        <View style={styles.coachWrap} pointerEvents="box-none">
          <View style={styles.coachBackdrop} />
          <View style={[styles.popover, { backgroundColor: t.card, borderColor: t.accent2 }]}>
            <View style={styles.popHeader}>
              <View style={[styles.badge, { backgroundColor: t.accent + '33' }]}>
                <Ionicons name={cur.icon} size={15} color={t.accent2} />
                <Text style={{ color: t.accent2, fontWeight: '800', fontSize: 11, marginLeft: 5 }}>
                  STEP {step + 1} OF {STEPS.length}
                </Text>
              </View>
              <Pressable hitSlop={8} onPress={finishTutorial}>
                <Text style={{ color: t.sub, fontSize: 12, fontWeight: '600' }}>Skip</Text>
              </Pressable>
            </View>

            <Text style={{ color: t.text, fontSize: 18, fontWeight: '800', marginTop: 10 }}>{cur.title}</Text>
            <Text style={{ color: t.sub, fontSize: 14, lineHeight: 20, marginTop: 6 }}>{cur.body}</Text>

            <View style={styles.dotsRow}>
              {STEPS.map((_, i) => (
                <View
                  key={i}
                  style={{
                    width: i === step ? 18 : 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: i === step ? t.accent2 : t.border,
                  }}
                />
              ))}
            </View>

            <View style={styles.popActions}>
              {step > 0 ? (
                <Pressable onPress={() => goStep(step - 1)} style={[styles.ghostBtn, { borderColor: t.border }]}>
                  <Text style={{ color: t.text, fontWeight: '700' }}>Back</Text>
                </Pressable>
              ) : (
                <View />
              )}
              <Pressable onPress={() => goStep(step + 1)} style={[styles.primaryBtn, { backgroundColor: t.accent }]}>
                <Text style={styles.primaryBtnText}>{step === STEPS.length - 1 ? 'Finish' : 'Next'}</Text>
              </Pressable>
            </View>
          </View>

          {/* Bottom tab spotlight indicator */}
          <View style={styles.tabSpotlightRow} pointerEvents="none">
            {STEPS.map((s, i) => (
              <View key={s.tab} style={styles.tabSpot}>
                {i === cur.alignTabIndex && (
                  <View style={[styles.spotRing, { borderColor: t.accent2, backgroundColor: t.accent2 + '22' }]}>
                    <Ionicons name={s.icon} size={20} color={t.accent2} />
                  </View>
                )}
              </View>
            ))}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000cc', justifyContent: 'center', padding: 20 },
  termsCard: { borderRadius: 22, borderWidth: 1, padding: 20 },
  h: { fontSize: 14, fontWeight: '700', marginTop: 12, marginBottom: 4 },
  p: { fontSize: 13, lineHeight: 19 },
  primaryBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  ghostBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, borderWidth: 1 },
  coachWrap: { flex: 1, justifyContent: 'flex-end' },
  coachBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000000aa' },
  popover: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 18,
    elevation: 12,
  },
  popHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  dotsRow: { flexDirection: 'row', gap: 6, marginTop: 14 },
  popActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  tabSpotlightRow: { flexDirection: 'row', height: 56, marginBottom: 4, alignItems: 'center' },
  tabSpot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  spotRing: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
