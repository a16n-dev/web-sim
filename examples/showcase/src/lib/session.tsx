import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';

/** What a signed-in traveller keeps on the device: a session in the keychain, and their settings. */
export type Session = { name: string; email: string; token: string };
export type Settings = { haptics: boolean; biometricLock: boolean; tripReminders: boolean };

const SESSION_KEY = 'wayfarer.session';
const SETTINGS_KEY = 'wayfarer.settings';
const defaultSettings: Settings = { haptics: true, biometricLock: false, tripReminders: true };

type Value = {
  ready: boolean;
  session: Session | null;
  /** True while a biometric lock is on and the app hasn't been unlocked since launch. */
  locked: boolean;
  settings: Settings;
  signIn(email: string, password: string, remember: boolean): Promise<void>;
  signOut(): Promise<void>;
  unlock(): Promise<boolean>;
  update(patch: Partial<Settings>): void;
};

const SessionContext = createContext<Value | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    (async () => {
      const [storedSession, storedSettings] = await Promise.all([
        SecureStore.getItemAsync(SESSION_KEY),
        SecureStore.getItemAsync(SETTINGS_KEY),
      ]);
      const nextSettings = storedSettings ? { ...defaultSettings, ...JSON.parse(storedSettings) } : defaultSettings;
      setSettings(nextSettings);
      if (storedSession) {
        setSession(JSON.parse(storedSession));
        setLocked(nextSettings.biometricLock);
      }
      setReady(true);
    })();
  }, []);

  const value: Value = {
    ready,
    session,
    locked,
    settings,
    async signIn(email, password, remember) {
      // A pretend API: a short wait, and any password of 6 or more characters.
      await new Promise((resolve) => setTimeout(resolve, 900));
      if (password.length < 6) throw new Error('That password doesn’t look right. Passwords are at least 6 characters.');
      const name = email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
      const next = { name, email, token: Math.random().toString(36).slice(2) };
      if (remember) await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(next));
      setSession(next);
    },
    async signOut() {
      await SecureStore.deleteItemAsync(SESSION_KEY);
      setSession(null);
      setLocked(false);
    },
    async unlock() {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Wayfarer', fallbackLabel: 'Use passcode' });
      if (result.success) setLocked(false);
      return result.success;
    },
    update(patch) {
      setSettings((current) => {
        const next = { ...current, ...patch };
        SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(next));
        return next;
      });
    },
  };

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}
