import { artwork } from './artwork';
import { Image, Text, View } from 'react-native';
import { type Service } from './api';
import { useLanguage } from './language';
import { Tick, lift, row, useSize } from './Journey';
import { Tap } from './ui';

const services = [
  { name: 'bag', asset: artwork.bag, height: 61, scale: 1.15 },
  { name: 'pet', asset: artwork.pet, height: 57, scale: 1 },
  { name: 'parcel', asset: artwork.parcel, height: 56, scale: 1.06 },
  { name: 'car', asset: artwork.car, height: 58, scale: 1 },
] as const;
export function Services({
  luggage,
  dog,
  kind,
  bag,
  pet,
  type,
}: {
  luggage: boolean;
  dog: boolean;
  kind: Service;
  bag: (v: boolean) => void;
  pet: (v: boolean) => void;
  type: (v: Service) => void;
}) {
  const { lang, label } = useLanguage();
  const { u, small } = useSize();
  const active = { bag: luggage, pet: dog, parcel: kind === 'parcel', car: kind === 'whole_car' };
  return (
    <View style={[row, { flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 }]}>
      {services.map(({ name, asset, height, scale }) => {
        const on = active[name];
        const car = name === 'car';
        function toggle() {
          if (name === 'bag') bag(!luggage);
          else if (name === 'pet') pet(!dog);
          else type(on ? 'passenger' : car ? 'whole_car' : 'parcel');
        }
        return (
          <Tap
            key={name}
            accessibilityLabel={label(name)}
            accessibilityState={{ selected: on }}
            onPress={toggle}
            style={[
              lift,
              row,
              {
                width: '49%',
                borderRadius: 15 * u,
                height: Math.max(58, 69 * u),
                borderWidth: 1.1,
                backgroundColor: on ? '#f1ffde' : '#fcf9f8',
                borderColor: on ? '#259809' : '#fff8',
              },
            ]}
          >
            <Image
              source={asset}
              resizeMode="contain"
              style={{
                width: (car ? 76 : 68) * u,
                height: height * u,
                marginLeft: (car ? 5 : 6) * u,
                transform: [{ scaleX: scale }],
              }}
            />
            <Text
              numberOfLines={car ? 2 : 1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.1}
              style={{
                flex: 1,
                fontFamily: lang === 'ka' ? 'BPG' : 'InterBold',
                fontSize: Math.max(11.5, (lang === 'ka' ? 13.2 : lang === 'ru' ? 13.7 : 14.6) * u),
                letterSpacing: -0.24,
                lineHeight: Math.max(15, 17 * u),
                includeFontPadding: false,
                marginLeft: (car ? 5 : small ? 2 : 4) * u,
                marginRight: (car ? 21 : 8) * u,
                color: '#0b0b0b',
              }}
            >
              {car ? label(name).replace(' ', '\n') : label(name)}
            </Text>
            <View style={{ position: 'absolute', right: 7 * u, top: 7 * u }}>
              {on ? (
                <Tick u={u} size={19} />
              ) : (
                <View
                  style={{
                    width: 16 * u,
                    height: 16 * u,
                    borderRadius: 4 * u,
                    borderWidth: 1.3,
                    borderColor: '#bcb9ba',
                  }}
                />
              )}
            </View>
          </Tap>
        );
      })}
    </View>
  );
}
