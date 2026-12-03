import { Link } from 'expo-router';

import { Lab, LabButton } from './Lab';

export default function WebViewLab() {
  return (
    <Lab id="webview" title="react-native-webview">
      {() => (
        <Link href="/webview" asChild>
          <LabButton id="webview" label="Open" onPress={() => undefined} />
        </Link>
      )}
    </Lab>
  );
}
