export const storageChangedEvent = 'worksphere-storage-changed'

export function notifyStorageChanged(): void {
  window.dispatchEvent(new Event(storageChangedEvent))
}
