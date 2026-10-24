import React, { useCallback, useState } from 'react';
import { View, FlatList, ListRenderItem } from 'react-native';
import type { Track } from '../types';
import TrackRow, { ROW_HEIGHT } from './TrackRow';
import { controller } from '../player/controller';
import MultiSelectBar from './MultiSelectBar';

export default function TrackList({
  tracks,
  label,
  header,
  isAll,
  empty,
  rightFor,
  refreshControl,
  selectable = true,
}: {
  tracks: Track[];
  label: string;
  header?: React.ReactElement;
  isAll?: boolean;
  empty?: React.ReactElement;
  rightFor?: (t: Track, i: number) => React.ReactNode;
  refreshControl?: React.ReactElement<any>;
  selectable?: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const isSelectMode = selectable && selected.size > 0;

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelected(new Set(tracks.map((t) => t.id)));
  }, [tracks]);

  const clearSelect = useCallback(() => {
    setSelected(new Set());
  }, []);

  const render: ListRenderItem<Track> = useCallback(
    ({ item, index }) => {
      const isSelected = selected.has(item.id);
      return (
        <TrackRow
          track={item}
          index={index}
          right={rightFor?.(item, index)}
          selectable={isSelectMode}
          selected={isSelected}
          onPress={() => {
            if (isSelectMode) {
              toggleSelect(item.id);
            } else {
              controller.playList(tracks.map((x) => x.id), index, { label, isAll });
            }
          }}
          onLongPress={() => {
            if (selectable) {
              toggleSelect(item.id);
            }
          }}
        />
      );
    },
    [tracks, label, isAll, rightFor, isSelectMode, selected, selectable, toggleSelect]
  );

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={tracks}
        keyExtractor={(t, i) => t.id + ':' + i}
        renderItem={render}
        extraData={selected}
        getItemLayout={(_, i) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * i, index: i })}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        refreshControl={refreshControl}
        initialNumToRender={14}
        windowSize={9}
        maxToRenderPerBatch={20}
        removeClippedSubviews
        contentContainerStyle={{ paddingBottom: isSelectMode ? 140 : 24 }}
        keyboardShouldPersistTaps="handled"
      />
      {isSelectMode && (
        <MultiSelectBar
          selectedIds={Array.from(selected)}
          totalCount={tracks.length}
          onSelectAll={selectAll}
          onClear={clearSelect}
        />
      )}
    </View>
  );
}
