import { useEffect } from 'react';
import { Pressable, Text, View, type ImageSourcePropType } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { artwork } from './artwork';
import { type Service } from './api';
import { hapticImpact } from './haptics';
import { useLanguage } from './language';
import { Tick, lift, row, useSize } from './Journey';
import { green, ink, line } from './ui';

const services = [
  { name: 'bag', asset: artwork.bag, height: 58, scale: 1.12 },
  { name: 'pet', asset: artwork.pet, height: 55, scale: 1 },
  { name: 'parcel', asset: artwork.parcel, height: 54, scale: 1.05 },
  { name: 'car', asset: artwork.car, height: 56, scale: 1 },
] as const;

const SPRING = { damping: 15, stiffness: 240 } as const;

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
  const anim = useSharedValue(on ? 1 : 0);
  const press = useSharedValue(1);
  const car = name === 'car';

  useEffect(() => {
    if (reduce) anim.set(on ? 1 : 0);
    else anim.set(withSpring(on ? 1 : 0, SPRING));
  }, [on, anim, reduce]);

  const cardStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.get() }] }));
  const artStyle = useAnimatedStyle(() => ({
    transform: [
      { scaleX: scale },
      { scale: interpolate(anim.get(), [0, 1], [1, 1.09]) },
      { rotate: interpolate(anim.get(), [0, 1], [0, -3]) + 'deg' },
    ],
  }));
  const checkStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, anim.get())),
    transform: [{ scale: interpolate(anim.get(), [0, 1], [0.4, 1]) }],
  }));

  return (
    <Animated.View
      style={[
        lift,
        {
          width: '48.8%',
          borderRadius: 18 * u,
          height: Math.max(68, 74 * u),
          borderWidth: on ? 1.8 : 1,
          backgroundColor: on ? '#f1faf2' : '#ffffff',
          borderColor: on ? green : line,
          boxShadow: on
            ? '0px 6px 16px -6px rgba(10, 99, 52, 0.20)'
            : '0px 4px 12px -4px rgba(6, 58, 34, 0.07), 0px 1px 3px rgba(6, 58, 34, 0.03)',
        },
        cardStyle,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label(name)}
        accessibilityState={{ selected: on }}
        unstable_pressDelay={50}
        onPressIn={() => {
          if (!reduce) press.set(withSpring(0.97, SPRING));
        }}
        onPressOut={() => press.set(withSpring(1, SPRING))}
        onPress={() => {
          hapticImpact();
          toggle();
        }}
        style={[row, { flex: 1, paddingRight: 4 * u, borderRadius: 18 * u }]}
      >
        <Animated.Image
          source={asset}
          resizeMode="contain"
          style={[
            {
              width: (car ? 74 : 64) * u,
              height: height * u,
              marginLeft: (car ? 6 : 8) * u,
            },
            artStyle,
          ]}
        />
        <Text
          numberOfLines={car ? 2 : 1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.1}
          style={{
            flex: 1,
            fontFamily: lang === 'ka' ? 'BPG' : 'InterBold',
            fontSize: Math.max(11.5, (lang === 'ka' ? 12.8 : lang === 'ru' ? 13.5 : 14) * u),
            letterSpacing: lang === 'ka' ? 0.1 : -0.2,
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
            <Animated.View style={checkStyle}>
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
      </Pressable>
    </Animated.View>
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
