import { Capacitor } from '@capacitor/core';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (!Capacitor.isNativePlatform() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      registerSW({ immediate: true });
    })
    .catch(() => {});
}

if (typeof document !== 'undefined') {
  const preventPinchGesture = (event: Event) => {
    event.preventDefault();
  };
  document.addEventListener('gesturestart', preventPinchGesture, { passive: false });
  document.addEventListener('gesturechange', preventPinchGesture, { passive: false });
  document.addEventListener('gestureend', preventPinchGesture, { passive: false });
  document.addEventListener(
    'touchmove',
    (event: TouchEvent) => {
      if (event.touches.length > 1) {
        event.preventDefault();
      }
    },
    { passive: false }
  );
}

createRoot(document.getElementById('root')!).render(<App />);

