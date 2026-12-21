const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Expo inlines public environment variables. Keep preview bundles separate from regular builds.
const scheduleOnly = process.env.EXPO_PUBLIC_SCHEDULE_PREVIEW === '1';
config.cacheVersion = [config.cacheVersion, scheduleOnly ? 'schedule-preview' : 'regular'].join(':');
config.watchFolders = [...(config.watchFolders || []), path.resolve(__dirname, '../shared')];
module.exports = config;
