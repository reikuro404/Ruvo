import React, { useCallback } from 'react';
import { FlatList, ListRenderItem } from 'react-native';
import type { Track } from '../types';
import TrackRow, { ROW_HEIGHT } from './TrackRow';
import { controller } from '../player/controller';

export default function TrackList({
  tracks,
  label,
  header,
  isAll,
  empty,
  rightFor,
  refreshControl,
}: {
  tracks: Track[];
  label: string;
  header?: React.ReactElement;
  isAll?: boolean;
  empty?: React.ReactElement;
  rightFor?: (t: Track, i: number) => React.ReactNode;
  refreshControl?: React.ReactElement<any>;
}) {
  const render: ListRenderItem<Track> = useCallback(
    ({ item, index }) => (
      <TrackRow
        track={item}
        index={index}
        right={rightFor?.(item, index)}
        onPress={() => controller.playList(tracks.map((x) => x.id), index, { label, isAll })}
      />
    ),
    [tracks, label, isAll, rightFor]
  );
  return (
    <FlatList
      data={tracks}
      keyExtractor={(t, i) => t.id + ':' + i}
      renderItem={render}
      getItemLayout={(_, i) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * i, index: i })}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      refreshControl={refreshControl}
      initialNumToRender={14}
      windowSize={9}
      maxToRenderPerBatch={20}
      removeClippedSubviews
      contentContainerStyle={{ paddingBottom: 24 }}
      keyboardShouldPersistTaps="handled"
    />
  );
}
