/** 폰 사진을 긴 변 1000px JPEG로 줄인다. 저장 용량과 가족 링크 속도를 위해서다. */
export async function shrinkPhoto(file: Blob, maxSide = 1000): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('photo encode failed'))), 'image/jpeg', 0.8),
  );
}

export function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** 사진을 못 읽었을 때 부르는 곳. 화면 쪽(main.tsx)에서 알림을 띄우도록 연결한다. */
export const photoErrors = { onFail: (): void => {} };

/** 파일 하나를 줄여서 화면에 쓸 주소로. 깨졌거나 못 읽는 파일이면 알리고 빈 문자열을 돌려준다. */
export const pickPhoto = async (file: File): Promise<string> => {
  try {
    return await toDataUrl(await shrinkPhoto(file));
  } catch {
    photoErrors.onFail();
    return '';
  }
};
