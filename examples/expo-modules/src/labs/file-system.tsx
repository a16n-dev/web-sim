import { Directory, File, Paths } from 'expo-file-system';
import * as Legacy from 'expo-file-system/legacy';

import { Lab, LabButton } from './Lab';

const attempt = async (log: (value: unknown) => void, run: () => unknown) => {
  try {
    log(await run());
  } catch (error) {
    log(`error: ${(error as Error).message}`);
  }
};

export default function FileSystemLab() {
  return (
    <Lab id="fs" title="expo-file-system">
      {(log) => (
        <>
          <LabButton id="fs" label="Paths" onPress={() => log(JSON.stringify({
            document: Paths.document.uri, cache: Paths.cache.uri, total: Paths.totalDiskSpace, available: Paths.availableDiskSpace,
          }))} />
          <LabButton id="fs" label="Write" onPress={() => attempt(log, () => {
            const file = new File(Paths.document, 'notes.txt');
            file.write(`Shopping: eggs, flour (${new Date().toISOString()})`);
            return JSON.stringify({ uri: file.uri, exists: file.exists, size: file.size, type: file.type });
          })} />
          <LabButton id="fs" label="Read" onPress={() => attempt(log, async () => {
            const file = new File(Paths.document, 'notes.txt');
            return JSON.stringify({ text: await file.text(), sync: file.textSync().length, md5: file.md5 });
          })} />
          <LabButton id="fs" label="Base64" onPress={() => attempt(log, async () => {
            const file = new File(Paths.cache, 'pixel.png');
            file.write('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', { encoding: 'base64' });
            return JSON.stringify({ size: file.size, bytes: Array.from((await file.bytes()).slice(0, 4)), base64: (await file.base64()).slice(0, 12) });
          })} />
          <LabButton id="fs" label="Folders" onPress={() => attempt(log, () => {
            const folder = new Directory(Paths.document, 'recipes');
            folder.create({ idempotent: true });
            const draft = folder.createFile(`draft-${Date.now()}.md`, 'text/markdown');
            draft.write('# Pancakes');
            const archive = new Directory(Paths.document, 'archive');
            archive.create({ idempotent: true });
            draft.moveSync(archive);
            return JSON.stringify({
              moved: draft.uri.split('/').slice(-2).join('/'),
              recipes: folder.list().map((entry) => entry.name),
              archive: archive.list().length,
              document: Paths.document.list().map((entry) => entry.name),
            });
          })} />
          <LabButton id="fs" label="Download" onPress={() => attempt(log, async () => {
            const file = await File.downloadFileAsync(`${location.origin}/assets/images/icon.png`, Paths.cache, { idempotent: true });
            return JSON.stringify({ uri: file.uri.split('/').slice(-2).join('/'), size: file.size, type: file.type });
          })} />
          <LabButton id="fs" label="Delete" onPress={() => attempt(log, () => {
            const file = new File(Paths.document, 'notes.txt');
            file.delete();
            return JSON.stringify({ exists: file.exists, info: Paths.info(file.uri) });
          })} />
          <LabButton id="fs" label="Legacy" onPress={() => attempt(log, async () => {
            const uri = `${Legacy.documentDirectory}legacy.txt`;
            await Legacy.writeAsStringAsync(uri, 'hello from the legacy API');
            const info = await Legacy.getInfoAsync(uri, { md5: true });
            return JSON.stringify({
              text: await Legacy.readAsStringAsync(uri), size: info.exists ? info.size : null,
              list: await Legacy.readDirectoryAsync(Legacy.documentDirectory!),
            });
          })} />
        </>
      )}
    </Lab>
  );
}
