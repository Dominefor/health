const config = {
  appId: 'ru.zabota.medassistant',
  appName: 'Забота о здоровье',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#4E7A65',
      sound: 'beep.wav',
    },
  },
};

export default config;
