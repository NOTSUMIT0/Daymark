import { isCapacitorNative } from './detectPlatform';

export interface DownloadResult {
  success: boolean;
  method: 'capacitor-share' | 'capacitor-documents' | 'save-picker' | 'web-share' | 'blob-anchor' | 'data-uri' | 'canceled' | 'failed';
  savedPath?: string;
  error?: string;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function payloadToBlobAndBase64(
  contentOrDataUrl: string,
  mimeType: string
): { blob: Blob; base64: string; cleanMime: string } {
  const cleanMime = mimeType || 'application/octet-stream';

  if (contentOrDataUrl && contentOrDataUrl.startsWith('data:')) {
    const commaIdx = contentOrDataUrl.indexOf(',');
    const header = commaIdx !== -1 ? contentOrDataUrl.slice(0, commaIdx) : '';
    const dataPart = commaIdx !== -1 ? contentOrDataUrl.slice(commaIdx + 1) : '';
    const mimeMatch = header.match(/^data:([^;]+)/i);
    const realMime = mimeMatch?.[1] || cleanMime;
    const isBase64 = /;base64/i.test(header);

    if (isBase64) {
      const binary = atob(dataPart);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return {
        blob: new Blob([bytes], { type: realMime }),
        base64: dataPart,
        cleanMime: realMime
      };
    }

    const decoded = decodeURIComponent(dataPart);
    const encodedBytes = new TextEncoder().encode(decoded);
    return {
      blob: new Blob([encodedBytes], { type: realMime }),
      base64: uint8ArrayToBase64(encodedBytes),
      cleanMime: realMime
    };
  }

  const textBytes = new TextEncoder().encode(contentOrDataUrl || '');
  return {
    blob: new Blob([textBytes], { type: cleanMime }),
    base64: uint8ArrayToBase64(textBytes),
    cleanMime
  };
}

function sanitizeFilename(filename: string): string {
  return (filename || 'daymark_export.txt').replace(/[\\/:*?"<>|]+/g, '_');
}

/**
 * Cross-platform file download & export bridge:
 * - Android (Capacitor): writes file via @capacitor/filesystem & triggers native Share / Save Sheet via @capacitor/share (plus optional Documents copy)
 * - Windows Desktop / Browser: uses showSaveFilePicker or Blob URL anchor download
 */
export async function platformDownloadFile(
  filename: string,
  contentOrDataUrl: string,
  mimeType: string
): Promise<DownloadResult> {
  const safeName = sanitizeFilename(filename);
  const { blob, base64, cleanMime } = payloadToBlobAndBase64(contentOrDataUrl, mimeType);

  // 1. Native Android (Capacitor Filesystem + Share Sheet)
  if (isCapacitorNative()) {
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');

      // Also save a copy inside public Documents/Daymark folder so user can view in Files / Photos
      let documentsUri: string | undefined;
      let documentsDisplayPath: string | undefined;
      try {
        const perm = await Filesystem.checkPermissions().catch(() => null);
        if (perm && perm.publicStorage !== 'granted') {
          await Filesystem.requestPermissions().catch(() => {});
        }

        await Filesystem.mkdir({
          path: 'Daymark',
          directory: Directory.Documents,
          recursive: true
        }).catch(() => {});

        try {
          const docWrite = await Filesystem.writeFile({
            path: `Daymark/${safeName}`,
            data: base64,
            directory: Directory.Documents,
            recursive: true
          });
          documentsUri = docWrite.uri;
          documentsDisplayPath = `Documents/Daymark/${safeName}`;
        } catch {
          // Scoped storage / existing MediaStore entry fallback: write with unique timestamp suffix
          const dotIdx = safeName.lastIndexOf('.');
          const stem = dotIdx > 0 ? safeName.slice(0, dotIdx) : safeName;
          const ext = dotIdx > 0 ? safeName.slice(dotIdx) : '';
          const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
          const uniqueName = `${stem}_${stamp}${ext}`;
          const docRetry = await Filesystem.writeFile({
            path: `Daymark/${uniqueName}`,
            data: base64,
            directory: Directory.Documents,
            recursive: true
          });
          documentsUri = docRetry.uri;
          documentsDisplayPath = `Documents/Daymark/${uniqueName}`;
        }
      } catch (docErr) {
        console.warn('Documents write skipped, using Cache + Share Sheet:', docErr);
      }

      // Write to Cache for guaranteed FileProvider URI access by Android Share Sheet
      const cacheResult = await Filesystem.writeFile({
        path: safeName,
        data: base64,
        directory: Directory.Cache,
        recursive: true
      });

      try {
        await Share.share({
          title: safeName,
          text: documentsDisplayPath ? `Saved to ${documentsDisplayPath}` : `Save or share ${safeName}`,
          url: cacheResult.uri,
          dialogTitle: `Save / Export ${safeName}`
        });

        return {
          success: true,
          method: 'capacitor-share',
          savedPath: documentsDisplayPath || documentsUri || cacheResult.uri
        };
      } catch (shareErr: any) {
        const msg = String(shareErr?.message || shareErr || '');
        if (/cancel/i.test(msg) || shareErr?.name === 'AbortError') {
          if (documentsUri) {
            return {
              success: true,
              method: 'capacitor-documents',
              savedPath: documentsDisplayPath || documentsUri
            };
          }
          return { success: false, method: 'canceled' };
        }
        if (documentsUri) {
          return {
            success: true,
            method: 'capacitor-documents',
            savedPath: documentsDisplayPath || documentsUri
          };
        }
        throw shareErr;
      }
    } catch (err: any) {
      console.error('Android Capacitor file export failed:', err);
      return {
        success: false,
        method: 'failed',
        error: String(err?.message || err)
      };
    }
  }

  // 2. Desktop Chromium / Tauri WebView2 Save Picker
  if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
    try {
      const ext = safeName.includes('.') ? safeName.split('.').pop() || 'txt' : 'txt';
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: safeName,
        types: [
          {
            description: 'Export File',
            accept: {
              [cleanMime.split(';')[0] || 'application/octet-stream']: [`.${ext}`]
            }
          }
        ]
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { success: true, method: 'save-picker' };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { success: false, method: 'canceled' };
      }
      console.warn('showSaveFilePicker fallback to Blob download:', err);
    }
  }

  // 3. Standard Web / Desktop Blob URL Download
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return { success: true, method: 'blob-anchor' };
  } catch (err: any) {
    console.error('Blob download failed:', err);
    return { success: false, method: 'failed', error: String(err?.message || err) };
  }
}
