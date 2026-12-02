import { ClipboardTextIcon, TrashIcon } from '@phosphor-icons/react'
import { Button, CodeBlock, defineShellPlugin, Field, IconButton, type PluginContext, Row, TextField, ImagePreview, Toggle } from 'web-sim/shell'
import { type ClipboardContent, type ClipboardState, contentTypes, imageSize, INITIAL_CLIPBOARD, write } from './state.ts'

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** What is on the computer's clipboard. Reading it needs the user's click, which the button gives. */
async function readComputer(): Promise<Partial<ClipboardContent>> {
  try {
    const items = await navigator.clipboard.read()
    const content: Partial<ClipboardContent> = {}
    for (const item of items) {
      const imageType = item.types.find((type) => type.startsWith('image/'))
      if (imageType !== undefined && content.image === undefined) {
        const data = await blobToDataUri(await item.getType(imageType))
        content.image = { data, ...(await imageSize(data)) }
      }
      if (item.types.includes('text/plain') && content.text === undefined) {
        content.text = await (await item.getType('text/plain')).text()
      }
      if (item.types.includes('text/html') && content.html === undefined) {
        content.html = await (await item.getType('text/html')).text()
      }
    }
    return content
  } catch {
    return { text: await navigator.clipboard.readText() }
  }
}

async function writeComputer(state: ClipboardState): Promise<void> {
  if (state.image !== null) {
    const png = await (await fetch(state.image.data)).blob()
    const blob = png.type === 'image/png' ? png : await toPng(state.image.data)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return
  }
  const text = state.text ?? state.url ?? ''
  if (state.html !== null) {
    await navigator.clipboard.write([
      new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([state.html], { type: 'text/html' }) }),
    ])
  } else {
    await navigator.clipboard.writeText(text)
  }
}

async function toPng(data: string): Promise<Blob> {
  const image = new Image()
  image.src = data
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'))
}

/** Puts content on the phone's pasteboard as the user would from outside the app. */
function copy(context: PluginContext<ClipboardState>, content: Partial<ClipboardContent>) {
  context.set(write(context.state(), content, 'outside'))
  return context.state()
}

export default defineShellPlugin<ClipboardState>({
  id: 'clipboard',
  title: 'Clipboard',
  icon: ClipboardTextIcon,
  initialState: INITIAL_CLIPBOARD,
  actions: {
    /** `{text?, html?, url?, image?: {data, width, height}}`: what the user copies in another app. */
    copy: (context, args) => copy(context, (args ?? {}) as Partial<ClipboardContent>),
    clear: (context) => copy(context, {}),
    pasteFromComputer: async (context) => copy(context, await readComputer()),
    copyToComputer: async (context) => {
      await writeComputer(context.state())
      return context.state()
    },
  },
  Panel: ({ state, set, run, sim }) => {
    const replace = (content: Partial<ClipboardContent>) => set(write(state, content, 'outside'))
    return (
      <>
        <Field label="Copied by" value={contentTypes(state).length === 0 ? '—' : state.source === 'app' ? 'The app' : 'The user'} />
        <Field label="Text">
          <TextField label="Clipboard text" multiline value={state.text ?? ''} onChange={(text) => replace({ text: text === '' ? null : text, url: state.url })} />
        </Field>
        {sim.device.platform === 'ios' && (
          <Field label="URL">
            <TextField label="Clipboard URL" value={state.url ?? ''} onChange={(url) => replace({ url: url === '' ? null : url, text: state.text })} />
          </Field>
        )}
        {state.html !== null && (
          <Field label="HTML">
            <CodeBlock>{state.html}</CodeBlock>
          </Field>
        )}
        {state.image !== null && (
          <Field label="Image" value={`${state.image.width} × ${state.image.height}`}>
            <Row>
              <ImagePreview src={state.image.data} label="Clipboard image" />
              <IconButton icon={TrashIcon} title="Remove image" onClick={() => replace({ text: state.text })} />
            </Row>
          </Field>
        )}
        <Row>
          <Button onClick={() => void run('pasteFromComputer')}>Paste from computer</Button>
          <Button onClick={() => void run('copyToComputer')}>Copy to computer</Button>
          <Button onClick={() => replace({})}>Clear</Button>
        </Row>
        {sim.device.platform === 'ios' && <Toggle label="Ask before pasting" checked={state.pastePrompt} onChange={(pastePrompt) => set({ pastePrompt })} />}
      </>
    )
  },
})
