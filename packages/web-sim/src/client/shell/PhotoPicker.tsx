import { Check, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Dialog, DialogResult, Platform } from '../../runtime/index.ts'
import { libraryAlbums, libraryPhotos, photoThumbnail, type LibraryPhoto } from '../../runtime/media.ts'

type PickerDialog = Extract<Dialog, { kind: 'photo-picker' }>

type Album = { id: string; title: string; photos: LibraryPhoto[] }

/**
 * The system photo picker over the simulated library: iOS's PHPicker sheet, or Android's photo picker. A single pick
 * returns on the first tap; a multiple pick returns with Add.
 */
export function PhotoPicker({
  dialog,
  platform,
  topInset,
  respond,
}: {
  dialog: PickerDialog
  platform: Platform
  topInset: number
  respond: (result: DialogResult) => void
}) {
  const [tab, setTab] = useState<'photos' | 'albums'>('photos')
  const [albumId, setAlbumId] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const { photos, thumbnails, albums } = useMemo(() => {
    // The library holds photos only, so a videos-only pick finds nothing.
    const all = dialog.mediaTypes.some((type) => type !== 'videos') ? libraryPhotos(platform) : []
    const byId = new Map(all.map((photo) => [photo.id, photo]))
    // The library's albums; Android's picker adds Favorites to its folders.
    const albums: Album[] = [
      ...(platform === 'android' ? [{ id: 'favorites', title: 'Favorites', photos: all.filter((photo) => photo.favorite) }] : []),
      ...libraryAlbums(platform).map((album) => ({
        id: album.id,
        title: album.title,
        photos: album.assetIds.map((id) => byId.get(id)).filter((photo) => photo !== undefined),
      })),
    ]
    return { photos: all, thumbnails: new Map(all.map((photo) => [photo.id, photoThumbnail(photo)])), albums }
  }, [dialog.mediaTypes, platform])
  const album = albums.find((candidate) => candidate.id === albumId)
  const shown = album?.photos ?? photos
  const limit = dialog.multiple ? dialog.limit : 1
  const cancel = () => respond({ button: 0 })
  const add = () => respond({ button: 1, selected })

  const toggle = (id: string) => {
    if (!dialog.multiple) {
      respond({ button: 1, selected: [id] })
      return
    }
    setSelected((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : limit > 0 && current.length >= limit ? current : [...current, id],
    )
  }

  const grid =
    shown.length === 0 ? (
      <div className="ws-picker-empty">{dialog.mediaTypes.every((type) => type === 'videos') ? 'No Videos' : 'No Photos'}</div>
    ) : (
      <div className="ws-picker-grid">
        {shown.map((photo) => {
          const index = selected.indexOf(photo.id)
          return (
            <button
              key={photo.id}
              type="button"
              className={`ws-picker-cell ${index >= 0 ? 'ws-picker-selected' : ''}`}
              aria-label={photo.filename}
              aria-pressed={index >= 0}
              onClick={() => toggle(photo.id)}
            >
              <img src={thumbnails.get(photo.id)} alt="" draggable={false} />
              {dialog.multiple && (
                <span className="ws-picker-badge">{index >= 0 ? (dialog.ordered ? index + 1 : <Check size={12} strokeWidth={3.5} />) : null}</span>
              )}
            </button>
          )
        })}
      </div>
    )

  const albumList = (
    <div className="ws-picker-albums">
      {albums.map((album) => (
        <button
          key={album.id}
          type="button"
          className="ws-picker-album"
          onClick={() => {
            setAlbumId(album.id)
            setTab('photos')
          }}
        >
          <span className="ws-picker-album-cover">
            {album.photos[0] !== undefined && <img src={thumbnails.get(album.photos[0].id)} alt="" draggable={false} />}
          </span>
          <span className="ws-picker-album-title">{album.title}</span>
          <span className="ws-picker-album-count">{album.photos.length}</span>
        </button>
      ))}
    </div>
  )

  const tabs = (
    <div className={platform === 'ios' ? 'ws-picker-segments' : 'ws-picker-chips'} role="tablist">
      {(['photos', 'albums'] as const).map((value) => (
        <button key={value} type="button" role="tab" aria-selected={tab === value} className={tab === value ? 'ws-on' : ''} onClick={() => {
            setTab(value)
            setAlbumId(null)
          }}>
          {value === 'photos' ? 'Photos' : platform === 'ios' ? 'Collections' : 'Albums'}
        </button>
      ))}
    </div>
  )

  if (platform === 'android') {
    return (
      <div className="ws-scrim ws-scrim-bottom" onClick={cancel}>
        <div className="ws-picker ws-picker-android" style={{ top: topInset + 8 }} onClick={(event) => event.stopPropagation()}>
          <div className="ws-m3-sheet-handle" />
          <div className="ws-picker-bar">
            <button type="button" className="ws-picker-icon" title="Close" aria-label="Close" onClick={cancel}>
              <X size={22} />
            </button>
            {tabs}
            <span className="ws-picker-icon" />
          </div>
          <div className="ws-picker-scroll">
            {tab === 'photos' ? (
              <>
                <div className="ws-picker-section">{album?.title ?? 'Recent'}</div>
                {grid}
              </>
            ) : (
              albumList
            )}
          </div>
          {dialog.multiple && selected.length > 0 && (
            <div className="ws-picker-footer">
              <span className="ws-picker-count">{selected.length} selected</span>
              <button type="button" className="ws-picker-add" onClick={add}>
                Add
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="ws-scrim ws-scrim-bottom ws-picker-scrim">
      <div className="ws-picker ws-picker-ios" style={{ top: topInset + 10 }}>
        <div className="ws-picker-bar">
          <button type="button" className="ws-picker-text" onClick={cancel}>
            Cancel
          </button>
          {tabs}
          {dialog.multiple ? (
            <button type="button" className="ws-picker-text ws-bold" disabled={selected.length === 0} onClick={add}>
              Add
            </button>
          ) : (
            <span className="ws-picker-text" />
          )}
        </div>
        <div className="ws-picker-scroll">{tab === 'photos' ? grid : albumList}</div>
        {dialog.multiple && selected.length > 0 && <div className="ws-picker-status">{selected.length === 1 ? '1 Photo Selected' : `${selected.length} Photos Selected`}</div>}
      </div>
    </div>
  )
}
