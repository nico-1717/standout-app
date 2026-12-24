import { File } from 'expo-file-system';

/**
 * A file of the phone as a part of a form. The app's `fetch` is Expo's: it does not take React Native's `{uri, name,
 * type}` (it threw «Unsupported FormDataPart implementation», and no photo or recording ever left the phone), but any
 * part with `bytes()`. `uri` stays for React Native's own fetch.
 */
export function formFile(uri: string, name: string, type: string): Blob {
  return { uri, name, type, bytes: () => new File(uri).bytes() } as unknown as Blob;
}
