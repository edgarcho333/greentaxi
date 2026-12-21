import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  Animated,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Check } from 'lucide-react-native';
import { languages, useLanguage, type Language } from './language';
import { Tap } from './ui';
import { artwork } from './artwork';
import order from '../assets/journey/order.json';

export const paper = '#faf6f2';
export const center: ViewStyle = { alignItems: 'center', justifyContent: 'center' };
export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export const lift: ViewStyle = {
  backgroundColor: '#fcf9f8',
  boxShadow: '0px 4px 8px -2px rgba(59,38,28,0.15), 0px 1px 3px rgba(45,18,7,0.04)',
  borderColor: '#ffffffaa',
  borderWidth: 0.7,
  borderRadius: 100,
};
export function useSize() {
  const { width, height } = useWindowDimensions();
  const { left, right, top } = useSafeAreaInsets();
  const w = Math.min(width - left - right, 440);
  const small = w <= 365;
  const short = height < 740;
  return { w, small, short, top, u: w / 426 };
}

const fills = {
  leaf: ['#88cb24', '#309616', '#0a651b', '#00421e'],
  hour: ['#74cb10', '#39a500', '#128103', '#075110'],
  pale: ['#faffef', '#f1fbdc', '#e7f8cc'],
  road: ['#339354', '#19773d', '#034e24', '#00431f'],
};
export function Gradient({ tone, radius = 99 }: { tone: keyof typeof fills; radius?: number }) {
  const id = 'leaf' + useId().replace(/[^a-z0-9]/gi, '');
  const colors = fills[tone];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0%" y1="0%" x2="28%" y2="100%">
            {colors.map((color, i) => (
              <Stop key={color} offset={i / (colors.length - 1)} stopColor={color} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function Flag({ code, width }: { code: Language; width: number }) {
  return (
    <View
      style={{
        width,
        height: (width * 2) / 3,
        borderRadius: width * 0.13,
        overflow: 'hidden',
        backgroundColor: 'white',
      }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 60 40">
        {code === 'ka' ? (
          <G fill="#e30613">
            <Path d="M26 0h8v16h26v8H34v16h-8V24H0v-8h26Z" />
            {[
              [13, 8],
              [47, 8],
              [13, 32],
              [47, 32],
            ].map(([x, y]) => (
              <Path
                key={x + '-' + y}
                transform={`translate(${x} ${y}) scale(2)`}
                d="M-2.1-.8Q0-.4 2.1-.8V.8Q0 .4 -2.1.8ZM-.8-2.1Q-.4 0 -.8 2.1H.8Q.4 0 .8-2.1Z"
              />
            ))}
          </G>
        ) : code === 'en' ? (
          <G>
            <Rect width="60" height="40" fill="#063278" />
            <Path d="M0 0 60 40M60 0 0 40" stroke="white" strokeWidth="8" />
            <Path
              fill="#c8102e"
              d="M0 0 30 20H25.2L0 3.2ZM60 0 30 20V16.8L55.2 0ZM60 40 30 20H34.8L60 36.8ZM0 40 30 20V23.2L4.8 40Z"
            />
            <Path d="M30 0v40M0 20h60" stroke="white" strokeWidth="13" />
            <Path d="M30 0v40M0 20h60" stroke="#c8102e" strokeWidth="8" />
          </G>
        ) : (
          <G>
            <Rect width="60" height="14" y="13" fill="#1244ac" />
            <Rect width="60" height="14" y="26" fill="#da2926" />
          </G>
        )}
      </Svg>
    </View>
  );
}

export function Cover() {
  const { u, short, small, top } = useSize();
  const { lang, change } = useLanguage();
  const logo = (short ? 176 : small ? 180 : 185.6) * u;
  return (
    <View style={{ height: (short ? 164 : 184) * u + top, backgroundColor: '#91d6fd' }}>
      <Image
        source={artwork.cover}
        resizeMode="cover"
        blurRadius={6}
        style={{ position: 'absolute', width: '100%', height: 230 * u, bottom: -34 * u }}
      />
      <Image
        source={artwork.cover}
        resizeMode="cover"
        style={{ position: 'absolute', width: '100%', height: 200 * u, bottom: -6 * u }}
      />

      <View
        style={{
          width: logo,
          height: (logo * 397) / 1578,
          overflow: 'hidden',
          mixBlendMode: 'multiply',
          top: (short ? 8 : 18) * u + top,
          left: 18 * u,
          position: 'absolute',
        }}
      >
        <Image
          source={artwork.logo}
          accessibilityLabel="Green Taxi"
          style={{ width: logo * 1.1242, height: logo * 0.5621, left: -logo * 0.0621, top: -logo * 0.1553 }}
        />
      </View>
      <View
        style={[
          row,
          lift,
          {
            position: 'absolute',
            right: 18 * u,
            top: (short ? 11 : 20) * u + top,
            backgroundColor: '#f8fcff',
            borderRadius: 16 * u,
            paddingHorizontal: 4 * u,
          },
        ]}
      >
        {languages.map((code, i) => (
          <Tap
            key={code}
            accessibilityLabel={['ქართული', 'English', 'Русский'][i]}
            accessibilityState={{ selected: lang === code }}
            onPress={() => change(code)}
            hitSlop={{ top: 5, bottom: 5 }}
            style={[center, { width: (small ? 47 : 44) * u, height: (small ? 42 : 39) * u }]}
          >
            <View
              style={{
                borderColor: lang === code ? '#16802d' : 'transparent',
                borderWidth: 1.7,
                padding: 2,
                borderRadius: 8 * u,
              }}
            >
              <Flag code={code} width={(small ? 28 : 26.72) * u} />
            </View>
          </Tap>
        ))}
      </View>
    </View>
  );
}

export function Tick({ u, white = false, size = 20 }: { u: number; white?: boolean; size?: number }) {
  return (
    <View
      style={[
        center,
        { width: size * u, height: size * u, borderRadius: 20, backgroundColor: white ? 'white' : '#35a307' },
      ]}
    >
      <Check color={white ? '#118112' : 'white'} size={size * 0.69 * u} strokeWidth={3} />
    </View>
  );
}

function Pin({ x, y }: { x: number; y: number }) {
  return (
    <Path
      transform={`translate(${x} ${y})`}
      fill="#abeb50"
      fillRule="evenodd"
      d="M12 1a8.4 8.4 0 0 1 8.4 8.5c0 4.7-5.8 11.4-7.5 13.1a1.2 1.2 0 0 1-1.8 0C9.4 20.9 3.6 14.2 3.6 9.5A8.4 8.4 0 0 1 12 1Zm0 4.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"
    />
  );
}

export function BookButton({
  disabled,
  send,
  busy,
  title,
}: {
  disabled: boolean;
  send: () => void;
  busy: boolean;
  title?: string;
}) {
  const { lang, label, t } = useLanguage();
  const { u } = useSize();
  const ka = lang === 'ka' && !title;
  const [drive] = useState(() => new Animated.Value(0));
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!busy || reduce) {
      drive.setValue(0);
      return;
    }
    const run = Animated.timing(drive, { toValue: 1, duration: 750, useNativeDriver: Platform.OS !== 'web' });
    run.start();
    return () => run.stop();
  }, [busy, drive, reduce]);
  return (
    <Tap
      accessibilityLabel={title || label('book')}
      disabled={disabled}
      disabledOpacity={title ? 0.88 : 0.55}
      onPress={send}
      style={[
        lift,
        center,
        {
          height: Math.max(52, 69 * u),
          backgroundColor: '#034e24',
          borderWidth: 1,
          borderColor: '#fffef6',
          overflow: 'hidden',
        },
      ]}
    >
      <Gradient tone="road" />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg viewBox="0 0 400 78" width="100%" height="100%" preserveAspectRatio="none">
          <Path d="M0 32Q64 8 116 0H0Z" fill="#85d895" opacity={0.32} />
          <Path d="M11 64Q108 39 178 78H0Z" fill="#50ad49" opacity={0.22} />
          <Path d="M0 8Q122 63 256 0H0Z" fill="#beeea1" opacity={0.08} />
          <Path d="M240 78Q333 26 400 55Q348 43 300 78Z" fill="#85d895" opacity={0.22} />
          <Path
            d={
              ka
                ? 'M46 53 C85 57 103 39 136 39 M264 39 C292 39 330 24 360 39'
                : 'M46 53C98 43 149 66 228 59S331 25 360 39'
            }
            fill="none"
            stroke="white"
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeDasharray="6 7"
          />
          <Pin x={25} y={29} />
          <Pin x={359} y={20} />
        </Svg>
      </View>
      {ka && !busy ? (
        <View style={[StyleSheet.absoluteFill, center]}>
          <Svg viewBox={order.viewBox} width="25.5%" height="48%" preserveAspectRatio="xMidYMid meet">
            {order.paths.map((d, i) => (
              <Path key={i} d={d} fill="white" stroke="white" strokeWidth={34} />
            ))}
          </Svg>
        </View>
      ) : (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.1}
          style={{
            fontFamily: lang === 'ka' ? 'BPG' : 'InterBold',
            color: 'white',
            fontSize: Math.max(13, (title ? 16 : lang === 'ru' ? 18 : 20) * u),
            textAlign: 'center',
            position: 'absolute',
            top: '21%',
            left: '13%',
            width: '55%',
          }}
        >
          {busy ? t('იგზავნება…', 'Sending…', 'Отправка…') : title || label('book')}
        </Text>
      )}
      <Animated.Image
        source={artwork.taxi}
        resizeMode="contain"
        style={{
          position: 'absolute',
          width: '17.6%',
          height: '66%',
          left: '69.4%',
          top: '19%',
          transform: [
            { translateX: drive.interpolate({ inputRange: [0, 1], outputRange: [0, 150 * u] }) },
            { rotate: '-15deg' },
          ],
        }}
      />
    </Tap>
  );
}

export function Choice({
  active,
  children,
  accessibilityLabel,
  onPress,
  style,
  tone = 'leaf',
  disabled = false,
}: {
  active: boolean;
  children: ReactNode;
  accessibilityLabel: string;
  onPress: () => void;
  style: ViewStyle;
  tone?: 'leaf' | 'hour' | 'pale';
  disabled?: boolean;
}) {
  return (
    <Tap
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}
      disabled={disabled}
      onPress={onPress}
      style={[row, center, lift, style]}
    >
      {active && <Gradient tone={tone} />}
      {children}
    </Tap>
  );
}
