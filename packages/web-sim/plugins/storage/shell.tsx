import { HardDrivesIcon, LockIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { app, getHost } from 'web-sim/runtime'
import {
  CodeBlock,
  defineShellPlugin,
  Field,
  FileButton,
  IconButton,
  List,
  ListItem,
  Row,
  Section,
  TextField,
  ImagePreview,
  Tree,
  type TreeNode,
} from 'web-sim/shell'
import {
  children,
  clearFiles,
  descendants,
  exists,
  fromBase64,
  isDirectory,
  isFile,
  isSystemDirectory,
  makeDirectory,
  mimeType,
  nameOf,
  node,
  parentOf,
  readFile,
  remove,
  roots,
  size,
  store,
  toBase64,
  writeFile,
} from './files.ts'
import { clearItems, deleteItem, listItems, readItem, writeItem } from './secure.ts'
import { appKeys, describeReset, localStorageChanged, parseStores, resetApp } from './reset.ts'
import { INITIAL_STORAGE, type StorageState } from './state.ts'

function bytes(count: number): string {
  if (count < 1024) {
    return `${count} B`
  }
  const units = ['KB', 'MB', 'GB']
  let value = count / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}

/** A path from the CLI: absolute, or inside Documents. */
function resolvePath(path: string): string {
  return path.startsWith('/') ? path.replace(/\/+$/, '') || '/' : `${roots().document}/${path}`.replace(/\/+$/, '')
}

function asText(data: Uint8Array): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data)
    return /[\0-\x08\x0e-\x1f]/.test(text.slice(0, 4096)) ? null : text
  } catch {
    return null
  }
}

/** The app's container: its documents and caches, as the device names them. */
function tree(): TreeNode[] {
  const build = (path: string, label: string): TreeNode => {
    const folder = isDirectory(path)
    const total = size(path)
    return {
      id: path,
      label,
      detail: folder ? `${children(path).length} items · ${bytes(total)}` : bytes(total),
      children: folder ? children(path).map((child) => build(child, nameOf(child))) : undefined,
    }
  }
  const { document, cache } = roots()
  return [build(document, nameOf(document)), build(cache, nameOf(cache))]
}

function Preview({ path }: { path: string }) {
  if (!isFile(path)) {
    return null
  }
  const data = readFile(path)
  const mime = mimeType(path)
  const timeZone = getHost().plugins.get('locale')?.timeZone
  const modified = new Date(node(path)?.modified ?? 0).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(typeof timeZone === 'string' ? { timeZone } : {}),
  })
  const text = mime.startsWith('image/') ? null : asText(data)
  return (
    <Field label={nameOf(path)} value={`${bytes(data.length)} · ${modified}`}>
      {mime.startsWith('image/') ? (
        <ImagePreview src={`data:${mime};base64,${toBase64(data)}`} label={nameOf(path)} />
      ) : text !== null ? (
        <CodeBlock>{text.length > 20000 ? `${text.slice(0, 20000)}\n…` : text}</CodeBlock>
      ) : (
        <CodeBlock>{`${mime}, binary`}</CodeBlock>
      )}
    </Field>
  )
}

export default defineShellPlugin<StorageState>({
  id: 'storage',
  title: 'Storage',
  icon: HardDrivesIcon,
  initialState: INITIAL_STORAGE,
  persist: false,
  logIgnore: ['localStorage'],
  setup: (context) => {
    // Loads the stored files, so the panel shows them before the app asks for any.
    void store()
    // The app's writes to localStorage, from its frame, reach the shell's window as `storage` events.
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (event.key === null || !/^web-sim[:-]/.test(event.key))) {
        context.set({ localStorage: context.state().localStorage + 1 })
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  },
  actions: {
    /**
     * Deletes and reinstalls the app, as far as its data goes: stops it, clears its stores, and launches it again.
     * `{"only": [...]}` picks stores from secureStore, files, localStorage (also asyncStorage), databases, cookies
     * and permissions; without it, all of them.
     */
    reset: async (context, args) => {
      const stores = parseStores(args)
      const result = await resetApp(stores)
      context.log('reset', describeReset(result), { stores, removed: result }, { level: 'info' })
      return result
    },
    /** The app's localStorage (AsyncStorage, MMKV on web), web-sim's own keys left out. */
    localStorage: () => Object.fromEntries(appKeys(localStorage).map((key) => [key, localStorage.getItem(key)])),
    /** `{key, value}` */
    setLocalStorage: (_context, args) => {
      const { key, value } = args as { key: string; value: string }
      localStorage.setItem(key, value)
      localStorageChanged()
    },
    /** `{key}` */
    deleteLocalStorage: (_context, args) => {
      localStorage.removeItem((args as { key: string }).key)
      localStorageChanged()
    },
    secureItems: () => listItems(),
    /** `{key, value, service?, requireAuthentication?}` */
    setSecureItem: (_context, args) => {
      const { key, value, service, requireAuthentication } = args as { key: string; value: string; service?: string; requireAuthentication?: boolean }
      writeItem(key, value, { service, requireAuthentication })
      return readItem(key, service)
    },
    /** `{key, service?}` */
    deleteSecureItem: (_context, args) => {
      const { key, service } = args as { key: string; service?: string }
      deleteItem(key, service)
    },
    /** Every file and folder the app made, with sizes. */
    files: async () => {
      await store().ready
      const all = [...descendants(roots().document), ...descendants(roots().cache)]
      return all.map((path) => ({ path, kind: node(path)?.kind, size: size(path) }))
    },
    /** `{path}`: absolute, or inside Documents. Text as it is; anything else as base64. */
    readFile: async (_context, args) => {
      await store().ready
      const data = readFile(resolvePath((args as { path: string }).path))
      const text = asText(data)
      return text !== null ? { text } : { base64: toBase64(data) }
    },
    /** `{path, text}` or `{path, base64}`: absolute, or inside Documents; folders made as needed. */
    writeFile: async (_context, args) => {
      await store().ready
      const { path, text, base64 } = args as { path: string; text?: string; base64?: string }
      const target = resolvePath(path)
      makeDirectory(parentOf(target), true)
      writeFile(target, base64 !== undefined ? fromBase64(base64) : new TextEncoder().encode(text ?? ''))
      return { path: target, size: size(target) }
    },
    /** `{path}` */
    deleteFile: async (_context, args) => {
      await store().ready
      const target = resolvePath((args as { path: string }).path)
      if (exists(target)) {
        remove(target)
      }
    },
    /** Wipes the secure store and the files. `reset` clears the rest of the app's data too. */
    clear: () => {
      clearItems()
      clearFiles()
    },
  },
  Panel: ({ run }) => {
    const [selectedItem, setSelectedItem] = useState<{ key: string; service: string | null } | null>(null)
    const [selectedPath, setSelectedPath] = useState<string | null>(null)
    const [selectedKey, setSelectedKey] = useState<string | null>(null)
    const dependencies = app().dependencies ?? []
    const localKeys = appKeys(localStorage)
    const usesLocalStorage = dependencies.length === 0 || dependencies.includes('@react-native-async-storage/async-storage') || dependencies.includes('react-native-mmkv')
    const showLocal = usesLocalStorage || localKeys.length > 0
    const selectedValue = selectedKey === null ? null : localStorage.getItem(selectedKey)
    const showSecure = dependencies.length === 0 || dependencies.includes('expo-secure-store')
    const showFiles = dependencies.length === 0 || dependencies.includes('expo-file-system')
    const items = listItems()
    const editing = selectedItem === null ? null : readItem(selectedItem.key, selectedItem.service)
    const rename = (key: string) => {
      if (editing === null || key === editing.key || !/^[\w.-]+$/.test(key)) {
        return
      }
      deleteItem(editing.key, editing.service)
      writeItem(key, editing.value, { service: editing.service, requireAuthentication: editing.requireAuthentication })
      setSelectedItem({ key, service: editing.service })
    }
    const upload = async (files: File[]) => {
      for (const file of files) {
        const path = `${roots().document}/${file.name}`
        makeDirectory(roots().document, true)
        writeFile(path, new Uint8Array(await file.arrayBuffer()))
        setSelectedPath(path)
      }
    }
    return (
      <>
        {showSecure && (
          <Section
            title={`Secure store · ${items.length}`}
            actions={
              <IconButton
                icon={PlusIcon}
                title="Add item"
                onClick={() => {
                  let key = 'new_item'
                  for (let n = 2; readItem(key) !== null; n++) {
                    key = `new_item_${n}`
                  }
                  writeItem(key, '')
                  setSelectedItem({ key, service: null })
                }}
              />
            }
          >
            <List empty="No items">
              {items.map((item) => {
                const id = `${item.service ?? ''}:${item.key}`
                return (
                  <ListItem
                    key={id}
                    mono
                    title={item.service ? `${item.service} · ${item.key}` : item.key}
                    detail={item.value === '' ? '""' : item.value}
                    lead={item.requireAuthentication ? <LockIcon size={11} /> : undefined}
                    selected={editing !== null && `${editing.service ?? ''}:${editing.key}` === id}
                    onClick={() => setSelectedItem({ key: item.key, service: item.service })}
                    actions={
                      <IconButton
                        icon={TrashIcon}
                        title={`Delete ${item.key}`}
                        onClick={() => {
                          deleteItem(item.key, item.service)
                          setSelectedItem(null)
                        }}
                      />
                    }
                  />
                )
              })}
            </List>
            {editing !== null && (
              <>
                <Field label="Key">
                  <TextField label="Key" value={editing.key} onChange={rename} />
                </Field>
                <Field label="Value">
                  <TextField
                    label="Value"
                    multiline
                    value={editing.value}
                    onChange={(value) => writeItem(editing.key, value, { service: editing.service, requireAuthentication: editing.requireAuthentication })}
                  />
                </Field>
              </>
            )}
          </Section>
        )}
        {showFiles && (
          <Section title="Files">
            <Tree
              nodes={tree()}
              selected={selectedPath}
              defaultExpanded={[roots().document]}
              onSelect={(target) => setSelectedPath(target.id)}
              actions={(target) =>
                isSystemDirectory(target.id) ? undefined : (
                  <IconButton
                    icon={TrashIcon}
                    title={`Delete ${target.label}`}
                    onClick={() => {
                      remove(target.id)
                      if (selectedPath !== null && (selectedPath === target.id || selectedPath.startsWith(`${target.id}/`))) {
                        setSelectedPath(null)
                      }
                    }}
                  />
                )
              }
            />
            <Row>
              <FileButton multiple onFiles={(files) => void upload(files)}>
                Upload to Documents
              </FileButton>
            </Row>
            {selectedPath !== null && <Preview path={selectedPath} />}
          </Section>
        )}
        {showLocal && (
          <Section title={`AsyncStorage · localStorage · ${localKeys.length}`}>
            <List empty="No keys">
              {localKeys.map((key) => (
                <ListItem
                  key={key}
                  mono
                  title={key}
                  detail={(localStorage.getItem(key) ?? '').slice(0, 200)}
                  selected={key === selectedKey}
                  onClick={() => setSelectedKey(key === selectedKey ? null : key)}
                  actions={
                    <IconButton
                      icon={TrashIcon}
                      title={`Delete ${key}`}
                      onClick={() => {
                        void run('deleteLocalStorage', { key })
                        if (key === selectedKey) {
                          setSelectedKey(null)
                        }
                      }}
                    />
                  }
                />
              ))}
            </List>
            {selectedKey !== null && selectedValue !== null && (
              <Field label="Value">
                <TextField label="Value" multiline value={selectedValue} onChange={(value) => void run('setLocalStorage', { key: selectedKey, value })} />
              </Field>
            )}
          </Section>
        )}
      </>
    )
  },
})
