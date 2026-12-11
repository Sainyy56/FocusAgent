const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getActivity: () => ipcRenderer.invoke('get-activity'),
  getProjects: () => ipcRenderer.invoke('get-projects'),
  saveProjects: (projects) => ipcRenderer.invoke('save-projects', projects),
  setActiveProject: (project) => ipcRenderer.invoke('set-active-project', project),
  getActiveProject: () => ipcRenderer.invoke('get-active-project'),
  getCategories: () => ipcRenderer.invoke('get-categories'),
  saveCategories: (categories) => ipcRenderer.invoke('save-categories', categories),
  onNudge: (callback) => ipcRenderer.on('nudge-alert', (event, value) => callback(value))
});
