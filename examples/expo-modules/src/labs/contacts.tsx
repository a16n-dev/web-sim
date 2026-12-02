import * as Contacts from 'expo-contacts';
import * as LegacyContacts from 'expo-contacts/legacy';

import { Lab, LabButton } from './Lab';

export default function ContactsLab() {
  return (
    <Lab id="contacts" title="expo-contacts">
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
            <LabButton id="contacts" label="Permission" onPress={attempt(() => Contacts.requestPermissionsAsync())} />
            <LabButton
              id="contacts"
              label="List"
              onPress={attempt(async () => {
                const all = await Contacts.Contact.getAllDetails([Contacts.ContactField.FULL_NAME, Contacts.ContactField.PHONES], { limit: 4 });
                return all.map((contact) => `${contact.fullName}: ${contact.phones[0]?.number ?? ''}`);
              })}
            />
            <LabButton
              id="contacts"
              label="Create"
              onPress={attempt(async () => {
                const contact = await Contacts.Contact.create({ givenName: 'Noor', familyName: 'Haddad', phones: [{ label: 'mobile', number: '(415) 555-0100' }] });
                await contact.addEmail({ label: 'home', address: 'noor@example.com' });
                return { name: await contact.getFullName(), emails: await contact.getEmails(), count: await Contacts.Contact.getCount() };
              })}
            />
            <LabButton
              id="contacts"
              label="Pick"
              onPress={attempt(async () => {
                const contact = await Contacts.Contact.presentPicker();
                return contact ? await contact.getDetails([Contacts.ContactField.FULL_NAME, Contacts.ContactField.EMAILS]) : null;
              })}
            />
            <LabButton
              id="contacts"
              label="Legacy"
              onPress={attempt(async () => {
                const { data, total } = await LegacyContacts.getContactsAsync({ fields: [LegacyContacts.Fields.PhoneNumbers], pageSize: 2 });
                return { total, data: data.map((contact) => ({ name: contact.name, phone: contact.phoneNumbers?.[0]?.number })) };
              })}
            />
          </>
        );
      }}
    </Lab>
  );
}
