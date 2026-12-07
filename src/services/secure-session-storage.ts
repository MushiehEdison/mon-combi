import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import aesjs from 'aes-js';
import 'react-native-get-random-values';

// Large Secure Store adapter following Supabase's encrypted storage approach:
// tokens live in AsyncStorage only as AES-CTR ciphertext; the encryption key stays in SecureStore.
const KEY_ID = 'mon-combi-session-key';
export const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const [encrypted, rawKey] = await Promise.all([AsyncStorage.getItem(key), SecureStore.getItemAsync(KEY_ID)]);
    if (!encrypted || !rawKey) return null;
    try {
      const bytes = Uint8Array.from(atob(encrypted), (char) => char.charCodeAt(0));
      const counter = bytes.slice(0, 16);
      const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(rawKey), new aesjs.Counter(counter));
      return aesjs.utils.utf8.fromBytes(cipher.decrypt(bytes.slice(16)));
    } catch { return null; }
  },
  async setItem(key: string, value: string): Promise<void> {
    let rawKey = await SecureStore.getItemAsync(KEY_ID);
    if (!rawKey) {
      const keyBytes = new Uint8Array(32);
      crypto.getRandomValues(keyBytes);
      rawKey = aesjs.utils.hex.fromBytes(Array.from(keyBytes));
      await SecureStore.setItemAsync(KEY_ID, rawKey);
    }
    const counter = new Uint8Array(16);
    crypto.getRandomValues(counter);
    const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(rawKey), new aesjs.Counter(counter));
    const encrypted = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
    const combined = new Uint8Array(counter.length + encrypted.length);
    combined.set(counter); combined.set(encrypted, counter.length);
    let binary = '';
    combined.forEach((byte) => { binary += String.fromCharCode(byte); });
    await AsyncStorage.setItem(key, btoa(binary));
  },
  async removeItem(key: string): Promise<void> {
    await Promise.all([AsyncStorage.removeItem(key), SecureStore.deleteItemAsync(KEY_ID)]);
  },
};
