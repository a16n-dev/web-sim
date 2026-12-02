import * as MediaLibrary from 'expo-media-library';
import * as Legacy from 'expo-media-library/legacy';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Lab, LabButton } from './Lab';

const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGN4EGAARwzEcQBHUhYBsse/nQAAAABJRU5ErkJggg==';

export default function MediaLibraryLab() {
  const [permission, requestPermission] = MediaLibrary.usePermissions();
  const [uris, setUris] = useState<string[]>([]);
  return (
    <Lab id="media" title="expo-media-library">
      {(log) => {
        const attempt = (run: () => Promise<unknown>) => async () => {
          try {
            log(await run());
          } catch (error) {
            log(String(error));
          }
        };
        return (
          <>
            <LabButton id="media" label="Status" onPress={() => log(permission)} />
            <LabButton id="media" label="Permission" onPress={attempt(() => requestPermission())} />
            <LabButton
              id="media"
              label="Query"
              onPress={attempt(async () => {
                const assets = await new MediaLibrary.Query().orderBy({ key: MediaLibrary.AssetField.CREATION_TIME, ascending: false }).limit(3).exe();
                const infos = await Promise.all(assets.map((asset) => asset.getInfo()));
                setUris(infos.map((info) => info.uri));
                return infos.map(({ id, filename, width, height, isFavorite }) => ({ id, filename, width, height, isFavorite }));
              })}
            />
            <LabButton
              id="media"
              label="Albums"
              onPress={attempt(async () => {
                const albums = await MediaLibrary.Album.getAll();
                return Promise.all(albums.map(async (album) => `${await album.getTitle()}: ${await album.getAssetCount()}`));
              })}
            />
            <LabButton
              id="media"
              label="Save"
              onPress={attempt(async () => {
                const asset = await MediaLibrary.Asset.create(DOT);
                return { id: asset.id, filename: await asset.getFilename(), width: await asset.getWidth() };
              })}
            />
            <LabButton
              id="media"
              label="Delete newest"
              onPress={attempt(async () => {
                const [asset] = await new MediaLibrary.Query().orderBy({ key: MediaLibrary.AssetField.CREATION_TIME, ascending: false }).limit(1).exe();
                await asset.delete();
                return { deleted: asset.id };
              })}
            />
            <LabButton
              id="media"
              label="Watch"
              onPress={() => {
                Legacy.addListener((change) => log({ change }));
                log('watching');
              }}
            />
            <LabButton
              id="media"
              label="Legacy"
              onPress={attempt(async () => {
                const page = await Legacy.getAssetsAsync({ first: 4, sortBy: [Legacy.SortBy.creationTime] });
                setUris(page.assets.map((asset) => asset.uri));
                return { totalCount: page.totalCount, hasNextPage: page.hasNextPage, first: page.assets.map((asset) => asset.filename) };
              })}
            />
            {uris.length > 0 && (
              <View style={styles.row}>
                {uris.map((uri, index) => (
                  <Image key={index} source={{ uri }} style={styles.thumb} />
                ))}
              </View>
            )}
          </>
        );
      }}
    </Lab>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', width: '100%' },
  thumb: { width: 70, height: 70, borderRadius: 6 },
});
