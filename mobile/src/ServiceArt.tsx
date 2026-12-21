import { useEffect, useState } from 'react';
import { Animated, Platform, Text, View, type ImageSourcePropType } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { artwork } from './artwork';
import { type Service } from './api';
import { useLanguage } from './language';
import { Tick, lift, row, useSize } from './Journey';
import { Tap, green, ink, line } from './ui';

const services = [
  { name: 'bag', asset: artwork.bag, height: 58, scale: 1.12 },
  { name: 'pet', asset: artwork.pet, height: 55, scale: 1 },
  { name: 'parcel', asset: artwork.parcel, height: 54, scale: 1.05 },
  { name: 'car', asset: artwork.car, height: 56, scale: 1 },
] as const;

function ServiceCard({
  name,
  asset,
  height,
  scale,
  on,
  toggle,
}: {
  name: (typeof services)[number]['name'];
  asset: ImageSourcePropType;
  height: number;
  scale: number;
  on: boolean;
  toggle: () => void;
}) {
  const { lang, label } = useLanguage();
  const { u, small } = useSize();
  const reduce = useReducedMotion();
  const [anim] = useState(() => new Animated.Value(on ? 1 : 0));
  const car = name === 'car';

  useEffect(() => {
    if (reduce) {
      anim.setValue(on ? 1 : 0);
      return;
    }
    Animated.spring(anim, {
      toValue: on ? 1 : 0,
      speed: 24,
      bounciness: 10,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [on, anim, reduce]);

  const artScale = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] });
  const artTilt = anim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-3deg'] });
  const checkScale = anim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });

  return (
    <Tap
      accessibilityLabel={label(name)}
      accessibilityState={{ selected: on }}
      onPress={toggle}
      style={[
        lift,
        row,
        {
          width: '48.8%',
          borderRadius: 18 * u,
          height: Math.max(66, 74 * u),
          borderWidth: on ? 1.6 : 1,
          backgroundColor: on ? '#ecf9e4' : '#ffffff',
          borderColor: on ? green : line,
          boxShadow: on
            ? '0px 8px 18px -6px rgba(10, 99, 52, 0.20)'
            : '0px 6px 16px -6px rgba(6, 58, 34, 0.08), 0px 1px 4px rgba(6, 58, 34, 0.03)',
          paddingRight: 4 * u,
        },
      ]}
    >
      <Animated.Image
        source={asset}
        resizeMode="contain"
        style={{
          width: (car ? 74 : 64) * u,
          height: height * u,
          marginLeft: (car ? 6 : 8) * u,
          transform: [{ scaleX: scale }, { scale: artScale }, { rotate: artTilt }],
        }}
      />
      <Text
        numberOfLines={car ? 2 : 1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.1}
        style={{
          flex: 1,
          fontFamily: lang === 'ka' ? 'BPG' : 'InterBold',
          fontSize: Math.max(11.5, (lang === 'ka' ? 13 : lang === 'ru' ? 13.5 : 14.2) * u),
          letterSpacing: -0.2,
          lineHeight: Math.max(15, 17 * u),
          includeFontPadding: false,
          marginLeft: (car ? 5 : small ? 3 : 5) * u,
          marginRight: (car ? 22 : 10) * u,
          color: on ? '#064725' : ink,
        }}
      >
        {car ? label(name).replace(' ', '\n') : label(name)}
      </Text>
      <View style={{ position: 'absolute', right: 8 * u, top: 8 * u }}>
        {on ? (
          <Animated.View style={{ transform: [{ scale: checkScale }], opacity: anim }}>
            <Tick u={u} size={19} />
          </Animated.View>
        ) : (
          <View
            style={{
              width: 17 * u,
              height: 17 * u,
              borderRadius: 5.5 * u,
              borderWidth: 1.4,
              borderColor: '#c3d0c4',
              backgroundColor: '#f7faf7',
            }}
          />
        )}
      </View>
    </Tap>
  );
}

/** Keeps ALL 4 rich 3D illustrations with spring lift & checkmark pop animations */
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
  const active = { bag: luggage, pet: dog, parcel: kind === 'parcel', car: kind === 'whole_car' };

  return (
    <View style={[row, { flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }]}>
      {services.map(({ name, asset, height, scale }) => {
        const on = active[name];
        const car = name === 'car';
        return (
          <ServiceCard
            key={name}
            name={name}
            asset={asset}
            height={height}
            scale={scale}
            on={on}
            toggle={() => {
              if (name === 'bag') bag(!luggage);
              else if (name === 'pet') pet(!dog);
              else type(on ? 'passenger' : car ? 'whole_car' : 'parcel');
            }}
          />
        );
      })}
    </View>
  );
}
