import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import { PhotoEditor } from '@capawesome/capacitor-photo-editor';
import { Exif } from '@capawesome/capacitor-exif';

// Unterordner im privaten App-Speicher
const PHOTO_DIR = 'photos';

// Struktur eines gespeicherten Fotos
export interface StoredPhoto {
  filename: string;   // z. B. "1718000000000.jpeg"
  path: string;       // file://-URI für den Photo-Editor
  webPath: string;    // URL für <img src>
  createdAt: number;  // Zeitstempel (ms) für die Sortierung
}

// Rückgabewert der Berechtigungsprüfung
export type CameraPermissionResult = 'granted' | 'denied';


// Kamera-Berechtigung prüfen und bei Bedarf anfordern
export async function ensureCameraPermission(): Promise<CameraPermissionResult> {
  const status = await Camera.checkPermissions();

  if (status.camera === 'granted' || status.camera === 'limited') {
    return 'granted';
  }

  const requested = await Camera.requestPermissions({ permissions: ['camera'] });

  return requested.camera === 'granted' || requested.camera === 'limited'
    ? 'granted'
    : 'denied';
}

// Foto aufnehmen, im App-Verzeichnis speichern und EXIF-Datum lesen
export async function takePhoto(): Promise<StoredPhoto> {
  const photo = await Camera.getPhoto({
    resultType: CameraResultType.Base64,
    source: CameraSource.Camera,
    quality: 90,
  });

  // Zeitstempel als Dateiname – Fallback falls EXIF-Datum fehlt
  const filename = `${Date.now()}.jpeg`;

  const result = await Filesystem.writeFile({
    path: `${PHOTO_DIR}/${filename}`,
    data: photo.base64String!,
    directory: Directory.Data,
    recursive: true,
  });

  // Echtes Aufnahmedatum aus EXIF lesen
  const createdAt = await readExifDate(result.uri);

  return toStoredPhoto(filename, result.uri, Date.now(), createdAt);
}

// Alle gespeicherten Fotos laden, neueste zuerst
export async function loadPhotos(): Promise<StoredPhoto[]> {
  let files;
  try {
    const result = await Filesystem.readdir({ path: PHOTO_DIR, directory: Directory.Data });
    files = result.files;
  } catch {
    // Ordner existiert noch nicht => keine Fotos vorhanden
    return [];
  }

  return files
    .filter((f) => f.type === 'file')
    .map((f) => toStoredPhoto(f.name, f.uri, f.mtime ?? Date.now()))
    .sort((a, b) => b.createdAt - a.createdAt);
}

// Foto anhand des Dateinamens löschen
export async function deletePhoto(filename: string): Promise<void> {
  await Filesystem.deleteFile({
    path: `${PHOTO_DIR}/${filename}`,
    directory: Directory.Data,
  });
}

// Foto zur Bearbeitung an eine externe App übergeben (nur Android)
export async function editPhoto(photo: StoredPhoto): Promise<void> {
  await PhotoEditor.editPhoto({ path: photo.path });
}

// Aufnahmedatum aus EXIF-Metadaten lesen (Format: "YYYY:MM:DD HH:MM:SS")
async function readExifDate(path: string): Promise<number> {
  try {
    const { tags } = await Exif.readExif({ path });
    if (tags.dateTimeOriginal) {
      // EXIF-Format in JS-Date umwandeln: "2026:08:15 10:30:00" => "2026-08-15T10:30:00"
      const normalized = tags.dateTimeOriginal
        .replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
      const date = new Date(normalized);
      if (!isNaN(date.getTime())) return date.getTime();
    }
  } catch {
    // Keine EXIF-Daten vorhanden => Fallback auf aktuelle Zeit
  }
  return Date.now();
}

// Hilfsfunktion: Dateiname + URI => StoredPhoto
// cacheBuster (mtime) sorgt dafür, dass die WebView bearbeitete Bilder neu lädt
function toStoredPhoto(
  filename: string,
  uri: string,
  cacheBuster: number,
  createdAt?: number,
): StoredPhoto {
  // Fallback: Zeitstempel aus Dateiname (für bereits gespeicherte Fotos)
  const fallback = parseInt(filename.split('.')[0], 10);

  return {
    filename,
    path: uri,                                                    // ohne Query – für den Photo-Editor
    webPath: `${Capacitor.convertFileSrc(uri)}?t=${cacheBuster}`, // mit Query – für <img src>
    createdAt: createdAt ?? (isNaN(fallback) ? Date.now() : fallback),
  };
}