<template>
  <ion-page>
    <!-- Hauptseite: Header -->
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title color="primary">Fotos</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <!-- Ladeindikator -->
      <div v-if="isLoading" class="loading-container">
        <ion-spinner color="primary"></ion-spinner>
        <p class="loading-text">Fotos werden geladen...</p>
      </div>

      <!-- Leerer Zustand - noch keine Fotos -->
      <div v-else-if="photos.length === 0" class="empty-container">
        <ion-icon :icon="imagesOutline" class="empty-icon"></ion-icon>
        <h2 class="empty-title">Noch keine Fotos</h2>
      </div>

      <!-- Galerie: 3 Bilder pro Zeile -->
      <ion-grid v-else class="photo-grid">
        <ion-row>
          <ion-col
            v-for="photo in photos"
            :key="photo.filename"
            size="4"
            class="photo-col"
          >
            <img
              :src="photo.webPath"
              class="thumbnail"
              @click="openPhoto(photo)"
            />
          </ion-col>
        </ion-row>
      </ion-grid>

      <!-- FAB-Button: neues Foto aufnehmen -->
      <ion-fab vertical="bottom" horizontal="end" slot="fixed">
        <ion-fab-button color="primary" @click="addPhoto()">
          <ion-icon :icon="camera"></ion-icon>
        </ion-fab-button>
      </ion-fab>

      <!-- Vollbild-Ansicht (Modal) -->
      <ion-modal :is-open="selectedPhoto !== null" @didDismiss="selectedPhoto = null">
        <ion-header class="ion-no-border">
          <ion-toolbar>
            <ion-title color="primary">Foto</ion-title>
            <ion-buttons slot="end">
              <ion-button @click="selectedPhoto = null">
                <ion-icon slot="icon-only" :icon="close"></ion-icon>
              </ion-button>
            </ion-buttons>
          </ion-toolbar>
        </ion-header>

        <ion-content>
          <!-- Foto in voller Breite -->
          <img v-if="selectedPhoto" :src="selectedPhoto.webPath" class="full-photo" />

          <!-- Bearbeiten (nur Android) & Löschen -->
          <div class="action-buttons">
            <ion-button v-if="isAndroid" expand="block" class="action-btn" @click="editSelectedPhoto()">
              <ion-icon slot="start" :icon="create"></ion-icon>
              Bearbeiten
            </ion-button>
            <ion-button expand="block" color="danger" class="action-btn" @click="confirmDelete()">
              <ion-icon slot="start" :icon="trash"></ion-icon>
              Löschen
            </ion-button>
          </div>
        </ion-content>
      </ion-modal>
    </ion-content>
  </ion-page>
</template>

<script lang="ts">
// Ionic UI-Komponenten & Utilities
import {
  IonPage, IonHeader, IonToolbar, IonTitle, IonContent,
  IonGrid, IonRow, IonCol,
  IonFab, IonFabButton,
  IonModal, IonButtons, IonButton,
  IonIcon, IonSpinner,
  alertController,
} from '@ionic/vue';

// Icons
import { camera, trash, close, create, imagesOutline } from 'ionicons/icons';

// Vue & Capacitor
import { defineComponent } from 'vue';
import { Capacitor } from '@capacitor/core';

// Foto-Logik
import {
  loadPhotos, takePhoto, deletePhoto, editPhoto,
  ensureCameraPermission,
  type StoredPhoto,
} from '@/services/PhotoService';

export default defineComponent({

  // Registrierung aller verwendeten Ionic-Komponenten
  components: {
    IonPage, IonHeader, IonToolbar, IonTitle, IonContent,
    IonGrid, IonRow, IonCol,
    IonFab, IonFabButton,
    IonModal, IonButtons, IonButton,
    IonIcon, IonSpinner,
  },

  // Reaktiver Zustand der Komponente
  data() {
    return {
      photos: [] as StoredPhoto[],         // alle geladenen Fotos
      isLoading: false,                    // Ladeindikator
      selectedPhoto: null as StoredPhoto | null, // aktuell geöffnetes Foto
      isAndroid: Capacitor.getPlatform() === 'android', // Bearbeiten nur Android
      camera, trash, close, create, imagesOutline,      // Icons fürs Template
    };
  },

  // Fotos laden sobald die Seite betreten wird (auch nach Zurücknavigieren)
  async ionViewWillEnter() {
    await this.refreshPhotos();
  },

  methods: {

    // Alle gespeicherten Fotos laden und Galerie aktualisieren
    async refreshPhotos() {
      this.isLoading = true;
      try {
        this.photos = await loadPhotos();
      } finally {
        this.isLoading = false;
      }
    },

    // Kamera-Berechtigung prüfen, Foto aufnehmen, Galerie aktualisieren
    async addPhoto() {
      const permission = await ensureCameraPermission();
      if (permission !== 'granted') {
        await this.showPermissionDeniedAlert();
        return;
      }
      try {
        await takePhoto();
        await this.refreshPhotos();
      } catch (error) {
        // Kamera abgebrochen oder fehlgeschlagen => ignorieren
        console.log('Foto aufnehmen fehlgeschlagen', error);
      }
    },

    // Hinweis wenn Kamera-Berechtigung fehlt (leitet Nutzer zu Einstellungen)
    async showPermissionDeniedAlert() {
      const alert = await alertController.create({
        header: 'Kamera-Berechtigung benötigt',
        message: 'Um Fotos aufnehmen zu können, benötigt die App Zugriff auf die Kamera. Bitte erlaube den Zugriff in den App-Einstellungen.',
        buttons: ['OK'],
      });
      await alert.present();
    },

    // Foto in Vollbild-Ansicht öffnen
    openPhoto(photo: StoredPhoto) {
      this.selectedPhoto = photo;
    },

    // Sicherheitsabfrage vor dem Löschen
    async confirmDelete() {
      const alert = await alertController.create({
        header: 'Foto löschen?',
        message: 'Möchtest du dieses Foto wirklich löschen? Dieser Vorgang kann nicht rückgängig gemacht werden.',
        buttons: [
          { text: 'Abbrechen', role: 'cancel' },
          { text: 'Löschen', role: 'destructive', handler: () => this.removePhoto() },
        ],
      });
      await alert.present();
    },

    // Foto löschen, Modal schließen, Galerie aktualisieren
    async removePhoto() {
      if (!this.selectedPhoto) return;
      await deletePhoto(this.selectedPhoto.filename);
      this.selectedPhoto = null;
      await this.refreshPhotos();
    },

    // Foto zur Bearbeitung öffnen, danach Galerie & Modal aktualisieren
    async editSelectedPhoto() {
      if (!this.selectedPhoto) return;
      const filename = this.selectedPhoto.filename;
      try {
        await editPhoto(this.selectedPhoto);
        await this.refreshPhotos();
        this.selectedPhoto = this.photos.find((p) => p.filename === filename) ?? null;
      } catch (error) {
        console.log('Bearbeiten fehlgeschlagen', error);
      }
    },

  },
});
</script>

<style scoped>
/* Toolbar & Header
   -------------------------------- */

ion-toolbar {
  --background: var(--ion-background-color);
  --border-width: 0;
  --box-shadow: none;
}

ion-title {
  font-size: 30px;
  font-weight: 600;
}


/* Galerie-Grid
   -------------------------------- */

.photo-grid {
  padding: 2px;
}

.photo-col {
  padding: 2px;
}

.thumbnail {
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  display: block;
}


/* Vollbild-Ansicht (Modal)
   -------------------------------- */

.full-photo {
  width: 100%;
  height: auto;
  display: block;
}

.action-buttons {
  display: flex;
  gap: 12px;
  padding: 16px;
  padding-bottom: 32px;
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
}

.action-btn {
  flex: 1;
  --border-radius: 12px;
}


/* Leerer Zustand (noch keine Fotos)
   -------------------------------- */

.empty-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 70vh;
  text-align: center;
  padding: 2rem;
}

.empty-icon {
  font-size: 80px;
  color: var(--ion-color-primary);
  margin-bottom: 1rem;
}

.empty-title {
  font-size: 20px;
  font-weight: 600;
  color: var(--ion-text-color);
  margin: 0;
}


/* Ladeindikator
   -------------------------------- */

.loading-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 70vh;
  gap: 1rem;
}

.loading-text {
  font-size: 14px;
  color: var(--ion-color-medium);
  margin: 0;
}


/* FAB-Button (Kamera)
   -------------------------------- */

ion-fab {
  margin-bottom: 16px;
  margin-right: 8px;
}
</style>