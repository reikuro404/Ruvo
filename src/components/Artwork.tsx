import React, { memo, useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { Track } from '../types';
import { cachedArtwork, getArtwork } from '../library/artwork';

export function useArtwork(track: Track | undefined | null) {
  const [uri, setUri] = useState<string | null | undefined>(() => cachedArtwork(track));
  useEffect(() => {
    let alive = true;
    const c = cachedArtwork(track);
    setUri(c);
    if (track && c === undefined) getArtwork(track).then((u) => alive && setUri(u));
    return () => {
      alive = false;
    };
  }, [track?.id, track?.artwork]);
  return uri ?? null;
}

const PALETTE = [
  ['#7C3AED', '#06B6D4'],
  ['#DB2777', '#7C3AED'],
  ['#0EA5E9', '#22C55E'],
  ['#F59E0B', '#EF4444'],
  ['#6366F1', '#EC4899'],
  ['#14B8A6', '#6366F1'],
] as const;

function pick(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}

function Artwork({ track, size, radius = 8, uri: forced }: { track?: Track | null; size: number; radius?: number; uri?: string | null }) {
  const auto = useArtwork(forced === undefined ? track : null);
  const uri = forced === undefined ? auto : forced;
  const colors = pick(track?.album || track?.title || 'ruvo');
  return (
    <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden' }}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" recyclingKey={uri} />
      ) : (
        <LinearGradient colors={colors as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Ionicons name="musical-notes" size={size * 0.42} color="rgba(255,255,255,0.85)" />
        </LinearGradient>
      )}
    </View>
  );
}

export default memo(Artwork);
