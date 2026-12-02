import { ImagesIcon, TrashIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import {
  Button,
  defineShellPlugin,
  Field,
  FileButton,
  IconButton,
  List,
  ListItem,
  Log,
  readDataUrl,
  Row,
  TextField,
  Thumbnails,
  type PluginContext,
} from 'web-sim/shell'
import { addPhoto, createAlbum, deleteAlbums, deletePhotos, editAlbum, libraryPhotos, photoThumbnail, pruneImages, type PhotosHandle } from './library.ts'
import { INITIAL_PHOTOS, type PhotosState } from './state.ts'

type AddArgs = { uri: string; filename?: string; album?: number }

const handle = (context: PluginContext<PhotosState>): PhotosHandle => ({ get: context.state, set: context.set })

/** Thumbnails by photo number, made as photos appear. Samples are drawn; added photos' come from IndexedDB. */
function useThumbnails(state: PhotosState): Map<number, string> {
  const [thumbnails, setThumbnails] = useState(() => new Map<number, string>())
  useEffect(() => {
    let live = true
    const missing = state.photos.filter((photo) => !thumbnails.has(photo.n))
    if (missing.length === 0) {
      return
    }
    void Promise.all(missing.map(async (photo) => [photo.n, await photoThumbnail(photo, 120)] as const)).then((made) => {
      if (live) {
        setThumbnails((current) => new Map([...current, ...made]))
      }
    })
    return () => {
      live = false
    }
  }, [state.photos, thumbnails])
  return thumbnails
}

export default defineShellPlugin<PhotosState>({
  id: 'photos',
  title: 'Photos',
  icon: ImagesIcon,
  initialState: INITIAL_PHOTOS,
  actions: {
    /** Adds an image (a data URL) to the library, and to one of the user's albums by its number. */
    add: async (context, args) => {
      const { uri, filename, album } = args as AddArgs
      return addPhoto(handle(context), uri, { by: 'panel', filename, album })
    },
    /** Removes photos by number. */
    remove: (context, args) => {
      const { n } = args as { n: number | number[] }
      deletePhotos(handle(context), Array.isArray(n) ? n : [n])
    },
    /** Adds an album, empty or with photos by number. */
    'add-album': (context, args) => {
      const { title, photos = [] } = args as { title: string; photos?: number[] }
      return createAlbum(handle(context), title, photos)
    },
    'remove-album': (context, args) => {
      const { n } = args as { n: number }
      deleteAlbums(handle(context), [n])
    },
  },
  setup: (context) => {
    // Images no photo has any longer, after a removal or a reset, are deleted from IndexedDB.
    let timer: ReturnType<typeof setTimeout> | undefined
    let photos: PhotosState['photos'] | null = null
    const prune = () => {
      if (context.state().photos === photos) {
        return
      }
      photos = context.state().photos
      clearTimeout(timer)
      timer = setTimeout(() => void pruneImages(() => new Set(context.state().photos.map((photo) => photo.n))).catch(() => undefined), 1000)
    }
    const offState = context.subscribe(prune)
    prune()
    return () => {
      clearTimeout(timer)
      offState()
    }
  },
  Panel: ({ state, set, run, sim }) => {
    const [albumN, setAlbumN] = useState<number | null>(null)
    const [title, setTitle] = useState('')
    const thumbnails = useThumbnails(state)
    const album = state.albums.find((candidate) => candidate.n === albumN)
    const photos = libraryPhotos(state, sim.device.platform).filter((photo) => album === undefined || album.photos.includes(photo.n))
    const add = async (files: File[]) => {
      for (const file of files) {
        await run('add', { uri: await readDataUrl(file), filename: file.name, album: album?.n })
      }
    }
    const remove = (id: string) => {
      const n = Number(id)
      if (album !== undefined) {
        editAlbum({ get: () => state, set }, album.n, { remove: [n] })
      } else {
        run('remove', { n })
      }
    }
    return (
      <>
        <Field label={album?.title ?? 'Library'} value={photos.length === 1 ? '1 photo' : `${photos.length} photos`}>
          <Thumbnails
            items={photos.map((photo) => ({
              id: String(photo.n),
              src: thumbnails.get(photo.n) ?? null,
              label: photo.filename,
              badge: photo.source.kind === 'added' && photo.source.by === 'app' ? 'App' : undefined,
            }))}
            onRemove={remove}
            removeLabel={album === undefined ? 'Remove' : `Remove from ${album.title}`}
          />
          <Row>
            <FileButton accept="image/*" multiple onFiles={add}>
              Add photos
            </FileButton>
          </Row>
        </Field>
        <Field label="Albums">
          <List>
            <ListItem title="All photos" detail={state.photos.length} selected={album === undefined} onPress={() => setAlbumN(null)} />
            {state.albums.map((candidate) => (
              <ListItem
                key={candidate.n}
                title={candidate.title}
                detail={candidate.photos.filter((n) => state.photos.some((photo) => photo.n === n)).length}
                selected={candidate.n === albumN}
                onPress={() => setAlbumN(candidate.n === albumN ? null : candidate.n)}
                actions={<IconButton icon={TrashIcon} title={`Delete ${candidate.title}`} onClick={() => run('remove-album', { n: candidate.n })} />}
              />
            ))}
          </List>
          <Row>
            <div style={{ flex: 1 }}>
              <TextField label="New album" placeholder="Album name" value={title} onChange={setTitle} />
            </div>
            <Button
              disabled={title.trim() === ''}
              onClick={() => {
                run('add-album', { title: title.trim() })
                setTitle('')
              }}
            >
              Add album
            </Button>
          </Row>
        </Field>
        <Field label="App">
          <Log entries={state.log} />
        </Field>
      </>
    )
  },
})
