import { User } from '../types';

/**
 * Compresses and center-crops an uploaded image File into a crisp 200x200 JPEG data URL
 * (~10-25 KB) so it stores safely inside Firestore user documents well below the 1MB limit.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Por favor selecciona un archivo de imagen válido (JPG, PNG, WEBP).');
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error('La imagen supera el límite máximo de 15 MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen no compatible.'));
      img.onload = () => {
        try {
          const targetSize = 200;
          const canvas = document.createElement('canvas');
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('No se pudo procesar la imagen en este navegador.'));
            return;
          }

          // White background for transparent PNGs
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetSize, targetSize);

          // Center-crop square from source image
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;

          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

          let quality = 0.84;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          while (dataUrl.length > 45000 && quality > 0.45) {
            quality -= 0.1;
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }

          resolve(dataUrl);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Error al comprimir la foto de perfil.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function getUserAvatarUrl(user?: Partial<User> | null): string {
  if (user?.avatarUrl && user.avatarUrl.trim()) {
    return user.avatarUrl.trim();
  }
  const seed = encodeURIComponent((user?.email || user?.username || user?.name || 'user').trim().toLowerCase());
  return `https://i.pravatar.cc/150?u=${seed}`;
}
