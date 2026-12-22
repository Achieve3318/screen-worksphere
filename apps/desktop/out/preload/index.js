"use strict";
const electron = require("electron");
const api = {
  getState: () => electron.ipcRenderer.invoke("state:get"),
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    electron.ipcRenderer.on("state:updated", listener);
    return () => electron.ipcRenderer.removeListener("state:updated", listener);
  },
  onSettings: (callback) => {
    const listener = () => callback();
    electron.ipcRenderer.on("settings:open", listener);
    return () => electron.ipcRenderer.removeListener("settings:open", listener);
  },
  onError: (callback) => {
    const listener = (_event, message) => callback(message);
    electron.ipcRenderer.on("state:error", listener);
    return () => electron.ipcRenderer.removeListener("state:error", listener);
  },
  join: (name) => electron.ipcRenderer.invoke("state:join", { name }),
  start: () => electron.ipcRenderer.invoke("state:start"),
  stop: () => electron.ipcRenderer.invoke("state:stop"),
  upload: () => electron.ipcRenderer.invoke("state:upload"),
  cancelUpload: () => electron.ipcRenderer.invoke("state:cancel-upload"),
  setWorkNote: (note) => electron.ipcRenderer.invoke("state:work-note", note),
  updateSettings: (patch) => electron.ipcRenderer.invoke("state:settings", patch),
  retryFailed: () => electron.ipcRenderer.invoke("state:retry"),
  refreshPolicy: () => electron.ipcRenderer.invoke("state:refresh-policy"),
  payments: (method, path, json) => electron.ipcRenderer.invoke("payments:call", { method, path, json }),
  chat: (method, path, json) => electron.ipcRenderer.invoke("chat:call", { method, path, json }),
  reportHistory: (path) => electron.ipcRenderer.invoke("reports:history", { path }),
  uploadReportImage: (input) => electron.ipcRenderer.invoke("reports:image-upload", input),
  readReportImage: (path) => electron.ipcRenderer.invoke("reports:image-read", { path }),
  submitReport: (kind, answers) => electron.ipcRenderer.invoke("state:submit-report", { kind, answers })
};
electron.contextBridge.exposeInMainWorld("screenvault", api);
