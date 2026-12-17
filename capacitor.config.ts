const config = {
  appId: 'ru.zabota.medassistant',
  appName: 'Забота о здоровье',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      style: 'LIGHT',
      hidden: false,
    },
    LocalNotifications: {
      iconColor: '#4E7A65',
    },
  },
};

export default config;
