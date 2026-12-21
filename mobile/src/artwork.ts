import { Platform, type ImageSourcePropType } from 'react-native';

// Local test packages can carry the art and typefaces in Android's assets folder.
// Regular Expo builds resolve the same art through Metro on every platform.
export const embeddedAndroid = Platform.OS === 'android' && process.env.EXPO_PUBLIC_APK_ASSETS === '1';

export const artwork: Record<
  'cover' | 'logo' | 'bag' | 'car' | 'pet' | 'parcel' | 'taxi' | 'day' | 'night',
  ImageSourcePropType
> = {
  cover: embeddedAndroid ? { uri: 'asset:///journey/cover.png' } : require('../assets/journey/cover.png'),
  logo: embeddedAndroid ? { uri: 'asset:///journey/logo.png' } : require('../assets/journey/logo.png'),
  bag: embeddedAndroid ? { uri: 'asset:///journey/bag.png' } : require('../assets/journey/bag.png'),
  car: embeddedAndroid ? { uri: 'asset:///journey/car.png' } : require('../assets/journey/car.png'),
  pet: embeddedAndroid ? { uri: 'asset:///journey/pet.png' } : require('../assets/journey/pet.png'),
  parcel: embeddedAndroid ? { uri: 'asset:///journey/parcel.png' } : require('../assets/journey/parcel.png'),
  taxi: embeddedAndroid ? { uri: 'asset:///journey/taxi.png' } : require('../assets/journey/taxi.png'),
  day: embeddedAndroid ? { uri: 'asset:///journey/day.png' } : require('../assets/journey/day.png'),
  night: embeddedAndroid ? { uri: 'asset:///journey/night.png' } : require('../assets/journey/night.png'),
};
