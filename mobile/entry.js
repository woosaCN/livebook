import { App } from '@capacitor/app';
import { handleBack } from './back.js';

App.addListener('backButton', () =>
  handleBack(document, window.__lb, () => App.minimizeApp())
);
