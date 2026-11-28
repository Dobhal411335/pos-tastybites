const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronPOS', {
  isDesktop: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
  printRaw: (payload) => ipcRenderer.invoke('pos:print-raw', payload),
  printUsb: (payload) => ipcRenderer.invoke('pos:print-usb', payload),
  probePrinter: (payload) => ipcRenderer.invoke('pos:probe-printer', payload),
  scanSubnet: (payload) => ipcRenderer.invoke('pos:scan-subnet', payload),
  getLocalSubnets: () => ipcRenderer.invoke('pos:get-local-subnets'),
  listUsbPrinters: () => ipcRenderer.invoke('pos:list-usb-printers'),
  scanBluetooth: () => ipcRenderer.invoke('pos:scan-bluetooth'),
});
