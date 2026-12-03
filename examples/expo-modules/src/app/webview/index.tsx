import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WebView from 'react-native-webview';

/** A page that exercises the bridge: it posts to the app, answers the app, opens dialogs and links. */
const PAGE = `<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body { font: 16px -apple-system, system-ui, sans-serif; margin: 16px; }
  button, a { display: block; margin: 8px 0; font-size: 16px; }
  #width::after { content: ' ' attr(data-w); }
</style>
<h3 id="title">Bridge page</h3>
<p id="injected">not injected</p>
<p id="received">nothing from the app</p>
<p id="width"></p>
<input id="field" placeholder="Type here" enterkeyhint="go" style="font-size:16px">
<select id="fruit" style="font-size:16px"><option>Apple</option><option>Banana</option><option disabled>Cherry</option><option>Durian</option></select>
<input id="file" type="file" accept="image/*">
<input id="when" type="date" style="font-size:16px">
<p id="picked">nothing picked</p>
<button id="post" onclick="ReactNativeWebView.postMessage('hello from the page')">Post to app</button>
<button id="alert" onclick="alert('An alert from the page')">Alert</button>
<button id="confirm" onclick="document.getElementById('received').textContent = 'confirm: ' + confirm('Sure?')">Confirm</button>
<a id="allowed" href="https://example.com/allowed">Allowed link</a>
<a id="blocked" href="https://example.com/blocked">Blocked link</a>
<a id="tel" href="tel:+15551234567">Call</a>
<textarea id="notes" rows="2" placeholder="Notes" style="font-size:16px"></textarea>
<div style="height: 1200px; background: linear-gradient(#fff, #69c)"></div>
<script>
  document.getElementById('width').textContent = 'innerWidth ' + innerWidth + ', dpr ' + devicePixelRatio + ', touch ' + navigator.maxTouchPoints + ', ' + matchMedia('(prefers-color-scheme: dark)').matches;
  const show = (event) => { document.getElementById('received').textContent = 'from app: ' + event.data; };
  window.addEventListener('message', show);
  document.addEventListener('message', show);
  const field = document.getElementById('field');
  field.addEventListener('keydown', (event) => { if (event.key === 'Enter') document.getElementById('received').textContent = 'entered: ' + field.value; });
  document.getElementById("when").addEventListener("change", (event) => { document.getElementById("picked").textContent = "date: " + event.target.value; });
  document.getElementById('fruit').addEventListener('change', (event) => { document.getElementById('picked').textContent = 'fruit: ' + event.target.value; });
  document.getElementById('file').addEventListener('change', (event) => {
    const file = event.target.files[0];
    document.getElementById('picked').textContent = file ? 'file: ' + file.name + ' ' + file.type + ' ' + file.size : 'no file';
  });
</script>`;

export default function WebViewScreen() {
  const insets = useSafeAreaInsets();
  const ref = useRef<WebView>(null);
  const [log, setLog] = useState<string[]>([]);
  const [site, setSite] = useState(false);
  const add = (line: string) => setLog((lines) => [...lines.slice(-5), line]);
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.buttons}>
        <Button id="webview-post" label="Post" onPress={() => ref.current?.postMessage('hi from the app')} />
        <Button id="webview-inject" label="Inject" onPress={() => ref.current?.injectJavaScript("document.getElementById('title').textContent = 'Injected later'; true;")} />
        <Button id="webview-back" label="Back" onPress={() => ref.current?.goBack()} />
        <Button id="webview-site" label={site ? 'Page' : 'Site'} onPress={() => setSite((value) => !value)} />
      </View>
      <WebView
        ref={ref}
        testID="webview"
        style={styles.web}
        source={site ? { uri: 'https://github.com/' } : { html: PAGE, baseUrl: 'https://example.com/' }}
        injectedJavaScript="document.getElementById('injected') && (document.getElementById('injected').textContent = 'injected: ' + typeof window.ReactNativeWebView); true;"
        onMessage={(event) => add(`message: ${event.nativeEvent.data}`)}
        onLoadEnd={(event) => add(`loadEnd: ${event.nativeEvent.url} "${event.nativeEvent.title}"`)}
        onShouldStartLoadWithRequest={(request) => {
          add(`should start: ${request.url}`);
          return !request.url.includes('blocked');
        }}
        onError={(event) => add(`error: ${event.nativeEvent.description}`)}
      />
      <View testID="webview-log" style={[styles.log, { paddingBottom: insets.bottom + 8 }]}>
        {log.map((line, index) => (
          <Text key={index} style={styles.logLine} numberOfLines={1}>
            {line}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Button({ id, label, onPress }: { id: string; label: string; onPress: () => void }) {
  return (
    <Pressable testID={id} onPress={onPress} style={styles.button}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f2f2f7' },
  buttons: { flexDirection: 'row', gap: 8, padding: 8 },
  button: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: '#e0e0e8' },
  buttonText: { fontSize: 13, fontWeight: '500' },
  web: { flex: 1 },
  log: { padding: 8, minHeight: 110 },
  logLine: { fontSize: 11, fontFamily: 'monospace' },
});
