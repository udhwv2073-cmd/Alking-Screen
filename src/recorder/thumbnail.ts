/**
 * Generates a real JPEG thumbnail frame from a recorded video Blob using an
 * offscreen <video> + <canvas>. Returns undefined safely if the browser cannot
 * decode or seek the blob (never produces fake/placeholder images).
 */
export async function generateVideoThumbnail(
  blob: Blob,
  maxEdge = 360,
): Promise<string | undefined> {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return undefined;
  }

  const objectUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(new Error('Thumbnail metadata timeout'));
      }, 3000);

      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Unable to decode video metadata'));
      };
    });

    const targetTime =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.min(0.4, video.duration * 0.25)
        : 0;

    if (targetTime > 0) {
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 2000);
        video.onseeked = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        video.currentTime = targetTime;
      });
    }

    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    if (!srcW || !srcH) return undefined;

    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.74);
  } catch {
    return undefined;
  } finally {
    video.src = '';
    URL.revokeObjectURL(objectUrl);
  }
}
