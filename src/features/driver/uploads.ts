import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export const MAX_DRIVER_FILE_BYTES = 5 * 1024 * 1024;
export type LocalUpload = { uri: string; name: string; mimeType?: string | null; size?: number | null; file?: Blob | null };
export type PreparedUpload = { body: Uint8Array; contentType: 'image/jpeg' | 'application/pdf'; extension: 'jpg' | 'pdf'; size: number };

async function readFile(file: LocalUpload): Promise<Uint8Array> {
  if (file.file) return new Uint8Array(await file.file.arrayBuffer());
  const response = await fetch(file.uri);
  if (!response.ok) throw new Error('upload_read_error');
  return new Uint8Array(await response.arrayBuffer());
}

export async function prepareDriverUpload(file: LocalUpload): Promise<PreparedUpload> {
  if (file.size != null && file.size > MAX_DRIVER_FILE_BYTES) throw new Error('upload_size_error');
  const mime = (file.mimeType ?? '').toLowerCase();
  const ext = file.name.toLowerCase().split('.').pop();
  const isPdf = mime === 'application/pdf' || ext === 'pdf';
  const isImage = ['image/jpeg', 'image/jpg', 'image/png'].includes(mime) || ['jpg', 'jpeg', 'png'].includes(ext ?? '');
  if (!isPdf && !isImage) throw new Error('upload_type_error');
  const original = await readFile(file);
  if (original.byteLength > MAX_DRIVER_FILE_BYTES) throw new Error('upload_size_error');
  if (isPdf) return { body: original, contentType: 'application/pdf', extension: 'pdf', size: original.byteLength };
  const compressed = await ImageManipulator.manipulate(file.uri, { maxWidth: 1600, maxHeight: 1600 });
  const result = await compressed.renderAsync();
  const saved = await result.saveAsync({ format: SaveFormat.JPEG, compress: 0.78 });
  const body = await readFile({ uri: saved.uri, name: 'image.jpg', mimeType: 'image/jpeg' });
  return { body, contentType: 'image/jpeg', extension: 'jpg', size: body.byteLength };
}

export function errorMessageKey(error: unknown): string {
  if (error instanceof Error && ['upload_read_error','upload_type_error','upload_size_error'].includes(error.message)) return error.message;
  return 'upload_network_error';
}
