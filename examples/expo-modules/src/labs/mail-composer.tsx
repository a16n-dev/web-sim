import * as MailComposer from 'expo-mail-composer';

import { Lab, LabButton } from './Lab';

export default function MailComposerLab() {
  return (
    <Lab id="mail" title="expo-mail-composer">
      {(log) => (
        <>
          <LabButton id="mail" label="Available" onPress={async () => log({ available: await MailComposer.isAvailableAsync(), clients: MailComposer.getClients() })} />
          <LabButton id="mail" label="Compose" onPress={async () => log(await MailComposer.composeAsync({
            recipients: ['sam@example.com'],
            ccRecipients: ['alex@example.com'],
            subject: 'Shopping list',
            body: '<p>Lemons, <b>parmesan</b>, spaghetti.</p>',
            isHtml: true,
            attachments: ['file:///cache/list.pdf'],
          }))} />
        </>
      )}
    </Lab>
  );
}
